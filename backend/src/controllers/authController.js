import bcrypt from 'bcrypt';
import { User } from '../models/User.js';
import { recordAudit, hashRequestIp } from '../services/auditService.js';
import {
  clearSessionCookies,
  cookieNames,
  issueSession,
  revokeAllUserTokens,
  revokeRefreshToken,
  rotateSession,
} from '../services/tokenService.js';
import { AppError } from '../utils/AppError.js';

const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const GENERIC_LOGIN_ERROR = 'Email or password is incorrect';

function requestUserAgent(request) {
  return request.get('user-agent') || null;
}

export async function signup(request, response) {
  const { email, password, displayName } = request.validated.body;
  const existing = await User.exists({ email });
  if (existing) {
    throw new AppError(409, 'ACCOUNT_EXISTS', 'An account with this email already exists');
  }

  const user = await User.create({
    email,
    displayName,
    passwordHash: await User.hashPassword(password),
  });

  await Promise.all([
    issueSession({
      response,
      user,
      ipHash: hashRequestIp(request),
      userAgent: requestUserAgent(request),
    }),
    recordAudit({ event: 'auth.signup', userId: user.id, request }),
  ]);

  response.status(201).json({ user: user.toJSON() });
}

export async function login(request, response) {
  const { email, password } = request.validated.body;
  const user = await User.findOne({ email }).select(
    '+passwordHash +failedLoginAttempts +lockUntil +tokenVersion',
  );

  if (!user) {
    await Promise.all([
      bcrypt.hash(password, 12),
      recordAudit({
        event: 'auth.login_failed',
        request,
        metadata: { reason: 'invalid_credentials' },
      }),
    ]);
    throw new AppError(401, 'INVALID_CREDENTIALS', GENERIC_LOGIN_ERROR);
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    await recordAudit({
      event: 'auth.login_failed',
      userId: user.id,
      request,
      metadata: { reason: 'account_locked' },
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', GENERIC_LOGIN_ERROR);
  }

  const passwordMatches = await user.verifyPassword(password);
  if (!passwordMatches || !user.isActive) {
    user.failedLoginAttempts += 1;
    if (user.failedLoginAttempts >= MAX_LOGIN_ATTEMPTS) {
      user.lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
      user.failedLoginAttempts = 0;
      await Promise.all([
        user.save(),
        recordAudit({ event: 'auth.account_locked', userId: user.id, request }),
      ]);
    } else {
      await user.save();
    }
    await recordAudit({
      event: 'auth.login_failed',
      userId: user.id,
      request,
      metadata: { reason: 'invalid_credentials' },
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', GENERIC_LOGIN_ERROR);
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  await Promise.all([
    issueSession({
      response,
      user,
      ipHash: hashRequestIp(request),
      userAgent: requestUserAgent(request),
    }),
    recordAudit({ event: 'auth.login_succeeded', userId: user.id, request }),
  ]);

  response.status(200).json({ user: user.toJSON() });
}

export async function refresh(request, response) {
  const refreshToken = request.cookies[cookieNames.refresh];
  if (!refreshToken) {
    throw new AppError(401, 'INVALID_SESSION', 'Session is invalid or expired');
  }

  try {
    const user = await rotateSession({
      response,
      refreshToken,
      ipHash: hashRequestIp(request),
      userAgent: requestUserAgent(request),
    });
    await recordAudit({
      event: 'auth.token_refreshed',
      userId: user.id,
      request,
    });
    response.status(200).json({ user: user.toJSON() });
  } catch (error) {
    clearSessionCookies(response);
    if (error.code === 'TOKEN_REUSE') {
      await recordAudit({ event: 'auth.token_reuse', request });
    }
    throw error;
  }
}

export async function logout(request, response) {
  await revokeRefreshToken(request.cookies[cookieNames.refresh]);
  clearSessionCookies(response);
  await recordAudit({
    event: 'auth.logout',
    userId: request.user?.id || null,
    request,
  });
  response.status(204).end();
}

export async function logoutAll(request, response) {
  request.user.tokenVersion += 1;
  await Promise.all([
    request.user.save(),
    revokeAllUserTokens(request.user.id),
    recordAudit({
      event: 'auth.logout_all',
      userId: request.user.id,
      request,
    }),
  ]);
  clearSessionCookies(response);
  response.status(204).end();
}

