import 'dotenv/config.js';
import { z } from 'zod';

const booleanFromString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: z.string().min(1),
    CLIENT_ORIGINS: z.string().min(1),
    TRUST_PROXY: z.coerce.number().int().min(0).max(2).default(0),
    COOKIE_SECURE: booleanFromString.default('false'),
    ACCESS_TOKEN_SECRET: z.string().min(32),
    REFRESH_TOKEN_SECRET: z.string().min(32),
    CSRF_SECRET: z.string().min(32),
    AUDIT_IP_SECRET: z.string().min(32),
    ACCESS_TOKEN_TTL: z.string().regex(/^\d+[smhd]$/).default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
  })
  .superRefine((value, context) => {
    const origins = value.CLIENT_ORIGINS.split(',').map((origin) => origin.trim());

    if (origins.includes('*')) {
      context.addIssue({
        code: 'custom',
        path: ['CLIENT_ORIGINS'],
        message: 'Wildcard origins are not allowed with credentialed requests',
      });
    }

    for (const origin of origins) {
      try {
        const url = new URL(origin);
        if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
          throw new Error('Invalid origin');
        }
      } catch {
        context.addIssue({
          code: 'custom',
          path: ['CLIENT_ORIGINS'],
          message: `Invalid origin: ${origin}`,
        });
      }
    }

    if (value.NODE_ENV === 'production' && !value.COOKIE_SECURE) {
      context.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'Secure cookies are required in production',
      });
    }

    if (
      value.NODE_ENV === 'production' &&
      origins.some((origin) => !origin.startsWith('https://'))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['CLIENT_ORIGINS'],
        message: 'Production origins must use HTTPS',
      });
    }

    const secrets = [
      value.ACCESS_TOKEN_SECRET,
      value.REFRESH_TOKEN_SECRET,
      value.CSRF_SECRET,
      value.AUDIT_IP_SECRET,
    ];
    if (new Set(secrets).size !== secrets.length) {
      context.addIssue({
        code: 'custom',
        path: ['ACCESS_TOKEN_SECRET'],
        message: 'Security secrets must be distinct',
      });
    }

    if (
      value.NODE_ENV === 'production' &&
      secrets.some(
        (secret) =>
          secret.toLowerCase().includes('replace-with') ||
          new Set(secret).size < 16,
      )
    ) {
      context.addIssue({
        code: 'custom',
        path: ['ACCESS_TOKEN_SECRET'],
        message: 'Production secrets must be randomly generated',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const message = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration:\n${message}`);
}

export const env = {
  ...parsed.data,
  clientOrigins: parsed.data.CLIENT_ORIGINS.split(',').map((origin) => origin.trim()),
};
