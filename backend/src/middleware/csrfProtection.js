import { env } from '../config/env.js';
import { cookieNames } from '../services/tokenService.js';
import { AppError } from '../utils/AppError.js';
import { hmacSha256, randomToken, safeEqual } from '../utils/security.js';

const csrfCookieOptions = {
  httpOnly: false,
  secure: env.COOKIE_SECURE,
  sameSite: 'strict',
  path: '/',
  maxAge: 2 * 60 * 60 * 1000,
};

function signToken(rawToken) {
  return `${rawToken}.${hmacSha256(rawToken, env.CSRF_SECRET)}`;
}

function isValidToken(token) {
  if (typeof token !== 'string') return false;
  const separator = token.lastIndexOf('.');
  if (separator < 1) return false;
  const rawToken = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  return safeEqual(signature, hmacSha256(rawToken, env.CSRF_SECRET));
}

export function issueCsrfToken(_request, response) {
  const token = signToken(randomToken());
  response.cookie(cookieNames.csrf, token, csrfCookieOptions);
  response.status(200).json({ csrfToken: token });
}

export function csrfProtection(request, _response, next) {
  const origin = request.get('origin');
  if (!origin || !env.clientOrigins.includes(origin)) {
    return next(new AppError(403, 'INVALID_ORIGIN', 'Request origin is not allowed'));
  }

  const cookieToken = request.cookies[cookieNames.csrf];
  const headerToken = request.get('x-csrf-token');
  if (
    !cookieToken ||
    !headerToken ||
    !safeEqual(cookieToken, headerToken) ||
    !isValidToken(cookieToken)
  ) {
    return next(new AppError(403, 'CSRF_REJECTED', 'CSRF validation failed'));
  }

  next();
}

