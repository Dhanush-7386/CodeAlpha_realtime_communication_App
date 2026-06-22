import request from 'supertest';
import { beforeAll, describe, expect, it } from '@jest/globals';

const ORIGIN = 'http://localhost:5173';
let app;
let User;
let AuditLog;

beforeAll(async () => {
  ({ createApp: app } = await import('../src/app.js'));
  app = app();
  ({ User } = await import('../src/models/User.js'));
  ({ AuditLog } = await import('../src/models/AuditLog.js'));
});

function cookieValue(response, name) {
  const cookies = response.headers['set-cookie'] || [];
  const cookie = cookies.find((value) => value.startsWith(`${name}=`));
  return cookie?.split(';')[0];
}

async function csrf(agent = request.agent(app)) {
  const response = await agent.get('/api/auth/csrf').expect(200);
  return { agent, token: response.body.csrfToken, response };
}

async function signup(overrides = {}) {
  const session = await csrf();
  const response = await session.agent
    .post('/api/auth/signup')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.token)
    .send({
      email: 'person@example.com',
      password: 'StrongPassword123',
      displayName: 'Test Person',
      ...overrides,
    });
  return { ...session, response };
}

describe('authentication and user management', () => {
  it('signs up with hashed credentials and hardened cookies', async () => {
    const { response } = await signup();
    expect(response.status).toBe(201);
    expect(response.body.user.email).toBe('person@example.com');
    expect(response.body.user).not.toHaveProperty('passwordHash');

    const stored = await User.findOne({ email: 'person@example.com' }).select(
      '+passwordHash',
    );
    expect(stored.passwordHash).not.toBe('StrongPassword123');
    expect(await stored.verifyPassword('StrongPassword123')).toBe(true);

    const cookies = response.headers['set-cookie'].join(' ');
    expect(cookies).toContain('HttpOnly');
    expect(cookies).toContain('SameSite=Strict');
    expect(await AuditLog.countDocuments({ event: 'auth.signup' })).toBe(1);
  });

  it('rejects duplicate accounts, unknown fields, and missing CSRF', async () => {
    await signup();
    const duplicate = await signup();
    expect(duplicate.response.status).toBe(409);

    const session = await csrf();
    const malformed = await session.agent
      .post('/api/auth/signup')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', session.token)
      .send({
        email: 'new@example.com',
        password: 'StrongPassword123',
        displayName: 'New Person',
        role: 'admin',
      });
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
    expect(malformed.body.error.requestId).toBeTruthy();

    const noCsrf = await request(app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: 'person@example.com', password: 'StrongPassword123' });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe('CSRF_REJECTED');
  });

  it('logs in without exposing whether an account exists and applies lockout', async () => {
    await signup();

    const unknownSession = await csrf();
    const unknown = await unknownSession.agent
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', unknownSession.token)
      .send({ email: 'missing@example.com', password: 'WrongPassword123' });

    let known;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const knownSession = await csrf();
      known = await knownSession.agent
        .post('/api/auth/login')
        .set('Origin', ORIGIN)
        .set('X-CSRF-Token', knownSession.token)
        .send({ email: 'person@example.com', password: 'WrongPassword123' });
    }

    expect(unknown.status).toBe(401);
    expect(known.status).toBe(401);
    expect(unknown.body.error.message).toBe(known.body.error.message);

    const user = await User.findOne({ email: 'person@example.com' }).select('+lockUntil');
    expect(user.lockUntil.getTime()).toBeGreaterThan(Date.now());
    expect(await AuditLog.countDocuments({ event: 'auth.account_locked' })).toBe(1);
  });

  it('rotates refresh tokens and detects reuse of a revoked token family', async () => {
    const { agent, response: signupResponse } = await signup();
    const oldRefresh = cookieValue(signupResponse, 'vc_refresh');
    const csrfResponse = await agent.get('/api/auth/csrf').expect(200);
    const csrfCookie = cookieValue(csrfResponse, 'vc_csrf');
    const refreshCsrfToken = csrfResponse.body.csrfToken;

    const refreshResponse = await agent
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', refreshCsrfToken)
      .send({});
    expect(refreshResponse.status).toBe(200);
    expect(cookieValue(refreshResponse, 'vc_refresh')).not.toBe(oldRefresh);

    const replay = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', refreshCsrfToken)
      .set('Cookie', [oldRefresh, csrfCookie])
      .send({});
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('TOKEN_REUSE');
    expect(await AuditLog.countDocuments({ event: 'auth.token_reuse' })).toBe(1);
  });

  it('reads and updates only allowed profile fields, then invalidates all sessions', async () => {
    const { agent, token } = await signup();

    const me = await agent.get('/api/users/me').expect(200);
    expect(me.body.user.displayName).toBe('Test Person');

    const updated = await agent
      .patch('/api/users/me')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', token)
      .send({
        displayName: 'Updated Person',
        avatarUrl: 'https://example.com/avatar.png',
      })
      .expect(200);
    expect(updated.body.user.displayName).toBe('Updated Person');

    await agent
      .post('/api/auth/logout-all')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', token)
      .send({})
      .expect(204);
    await agent.get('/api/users/me').expect(401);
  });
});
