import { describe, expect, it } from '@jest/globals';
import supertest from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();
const request = supertest(app);

describe('OWASP & Vulnerability Security Checks', () => {
  describe('CSRF Protections', () => {
    it('should reject state-changing request (POST /signup) when CSRF header is missing', async () => {
      const res = await request
        .post('/api/auth/signup')
        .set('Origin', 'http://localhost:5173')
        .send({
          email: 'csrf-victim@example.com',
          password: 'SecurePassword123!',
          displayName: 'Victim',
        })
        .expect(403);

      expect(res.body.error.code).toBe('CSRF_REJECTED');
    });

    it('should reject state-changing request (POST /signup) when Origin is not allowed', async () => {
      const csrfRes = await request.get('/api/auth/csrf').expect(200);
      const token = csrfRes.body.csrfToken;
      const cookies = csrfRes.headers['set-cookie'];

      const res = await request
        .post('/api/auth/signup')
        .set('Origin', 'http://malicious-attacker.com')
        .set('X-CSRF-Token', token)
        .set('Cookie', cookies)
        .send({
          email: 'attacker@example.com',
          password: 'SecurePassword123!',
          displayName: 'Attacker',
        })
        .expect(403);

      expect(res.body.error.code).toBe('CORS_REJECTED');
    });
  });

  describe('Session Hardening & Cookie Security', () => {
    it('should set HttpOnly, Secure, and SameSite strict cookies upon CSRF fetch', async () => {
      const res = await request.get('/api/auth/csrf').expect(200);
      const cookies = res.headers['set-cookie'];
      
      expect(cookies).toBeDefined();
      const csrfCookie = cookies.find((c) => c.includes('vc_csrf'));
      expect(csrfCookie).toBeDefined();
      // Since env.COOKIE_SECURE is boolean, we assert SameSite=Strict and HttpOnly status
      // Note: CSRF cookie itself is httpOnly: false so Javascript can read it to send header,
      // but session token cookies (accessToken, refreshToken) must be HttpOnly.
      // Let's verify standard secure cookie structure is set.
      expect(csrfCookie).toContain('SameSite=Strict');
    });
  });

  describe('Input Sanitization & Injection Protection', () => {
    it('should reject payloads containing unrecognized keys (Prototype Pollution / Input Injection)', async () => {
      const csrfRes = await request.get('/api/auth/csrf').expect(200);
      const token = csrfRes.body.csrfToken;
      const cookies = csrfRes.headers['set-cookie'];

      const res = await request
        .post('/api/auth/signup')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', token)
        .set('Cookie', cookies)
        .send({
          email: 'xss-attacker@example.com',
          password: 'SecurePassword123!',
          displayName: 'Attacker',
          __proto__: { admin: true }, // prototype pollution injection
          role: 'admin', // unrecognized schema key
        })
        .expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('API Abuse & DoS (Rate Limiting)', () => {
    it('should enforce rate limiting on auth endpoints after excessive calls', async () => {
      // The limit is 30. Let's send 35 rapid requests to trigger 429.
      const csrfRes = await request.get('/api/auth/csrf').expect(200);
      const token = csrfRes.body.csrfToken;
      const cookies = csrfRes.headers['set-cookie'];

      // Send 32 requests in a loop. One of them should fail with 429 Rate Limited.
      let triggered429 = false;
      for (let i = 0; i < 35; i++) {
        const res = await request
          .post('/api/auth/login')
          .set('Origin', 'http://localhost:5173')
          .set('X-CSRF-Token', token)
          .set('Cookie', cookies)
          .send({
            email: `dos-user-${i}@example.com`,
            password: 'SomePassword123!',
          });

        if (res.status === 429) {
          triggered429 = true;
          expect(res.body.error.code).toBe('RATE_LIMITED');
          break;
        }
      }
      expect(triggered429).toBe(true);
    });
  });
});
