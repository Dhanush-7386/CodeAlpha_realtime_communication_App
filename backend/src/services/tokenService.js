import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { randomToken, sha256 } from '../utils/security.js';

const cookiePrefix = env.COOKIE_SECURE ? '__Host-' : '';

export const cookieNames = {
  access: `${cookiePrefix}vc_access`,
  refresh: `${cookiePrefix}vc_refresh`,
  csrf: `${cookiePrefix}vc_csrf`,
};

const baseCookieOptions = {
  secure: env.COOKIE_SECURE,
  sameSite: 'strict',
  path: '/',
};

function durationToMilliseconds(duration) {
  const units = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return Number.parseInt(duration, 10) * units[duration.at(-1)];
}

const accessCookieOptions = {
  ...baseCookieOptions,
  httpOnly: true,
  maxAge: durationToMilliseconds(env.ACCESS_TOKEN_TTL),
};

const refreshCookieOptions = {
  ...baseCookieOptions,
  httpOnly: true,
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
};

function signAccessToken(user) {
  return jwt.sign(
    {
      type: 'access',
      tokenVersion: user.tokenVersion,
    },
    env.ACCESS_TOKEN_SECRET,
    {
      algorithm: 'HS256',
      subject: user.id,
      issuer: 'video-collab',
      audience: 'video-collab-api',
      expiresIn: env.ACCESS_TOKEN_TTL,
      jwtid: randomUUID(),
    },
  );
}

function signRefreshToken(user, familyId) {
  return jwt.sign(
    {
      type: 'refresh',
      familyId,
      tokenVersion: user.tokenVersion,
      nonce: randomToken(16),
    },
    env.REFRESH_TOKEN_SECRET,
    {
      algorithm: 'HS256',
      subject: user.id,
      issuer: 'video-collab',
      audience: 'video-collab-refresh',
      expiresIn: `${env.REFRESH_TOKEN_TTL_DAYS}d`,
      jwtid: randomUUID(),
    },
  );
}

function verifyRefreshJwt(token) {
  try {
    const payload = jwt.verify(token, env.REFRESH_TOKEN_SECRET, {
      algorithms: ['HS256'],
      issuer: 'video-collab',
      audience: 'video-collab-refresh',
    });
    if (payload.type !== 'refresh' || !payload.familyId || !payload.sub) {
      throw new Error('Invalid refresh token claims');
    }
    return payload;
  } catch {
    throw new AppError(401, 'INVALID_SESSION', 'Session is invalid or expired');
  }
}

export async function issueSession({
  response,
  user,
  ipHash,
  userAgent,
  familyId = randomUUID(),
}) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user, familyId);
  const decoded = jwt.decode(refreshToken);

  await RefreshToken.create({
    userId: user.id,
    familyId,
    tokenHash: sha256(refreshToken),
    expiresAt: new Date(decoded.exp * 1000),
    createdByIpHash: ipHash,
    userAgent: userAgent?.slice(0, 512) || null,
  });

  response.cookie(cookieNames.access, accessToken, accessCookieOptions);
  response.cookie(cookieNames.refresh, refreshToken, refreshCookieOptions);
}

export async function rotateSession({
  response,
  refreshToken,
  ipHash,
  userAgent,
}) {
  const payload = verifyRefreshJwt(refreshToken);
  const tokenHash = sha256(refreshToken);
  const storedToken = await RefreshToken.findOne({ tokenHash });

  if (!storedToken) {
    throw new AppError(401, 'INVALID_SESSION', 'Session is invalid or expired');
  }

  if (storedToken.revokedAt) {
    await RefreshToken.updateMany(
      { familyId: storedToken.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    throw new AppError(401, 'TOKEN_REUSE', 'Session is invalid or expired');
  }

  if (storedToken.expiresAt <= new Date()) {
    storedToken.revokedAt = new Date();
    await storedToken.save();
    throw new AppError(401, 'INVALID_SESSION', 'Session is invalid or expired');
  }

  const user = await User.findById(payload.sub).select('+tokenVersion');
  if (
    !user ||
    !user.isActive ||
    payload.tokenVersion !== user.tokenVersion ||
    storedToken.userId.toString() !== user.id
  ) {
    throw new AppError(401, 'INVALID_SESSION', 'Session is invalid or expired');
  }

  const nextRefreshToken = signRefreshToken(user, storedToken.familyId);
  const decoded = jwt.decode(nextRefreshToken);
  const nextHash = sha256(nextRefreshToken);

  const claimedToken = await RefreshToken.findOneAndUpdate(
    { _id: storedToken.id, revokedAt: null },
    {
      $set: {
        revokedAt: new Date(),
        replacedByHash: nextHash,
      },
    },
  );
  if (!claimedToken) {
    await RefreshToken.updateMany(
      { familyId: storedToken.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    throw new AppError(401, 'TOKEN_REUSE', 'Session is invalid or expired');
  }

  await RefreshToken.create({
    userId: user.id,
    familyId: storedToken.familyId,
    tokenHash: nextHash,
    expiresAt: new Date(decoded.exp * 1000),
    createdByIpHash: ipHash,
    userAgent: userAgent?.slice(0, 512) || null,
  });

  response.cookie(cookieNames.access, signAccessToken(user), accessCookieOptions);
  response.cookie(cookieNames.refresh, nextRefreshToken, refreshCookieOptions);
  return user;
}

export function verifyAccessToken(token) {
  try {
    const payload = jwt.verify(token, env.ACCESS_TOKEN_SECRET, {
      algorithms: ['HS256'],
      issuer: 'video-collab',
      audience: 'video-collab-api',
    });
    if (payload.type !== 'access' || !payload.sub) {
      throw new Error('Invalid access token claims');
    }
    return payload;
  } catch {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
}

export async function revokeRefreshToken(refreshToken) {
  if (!refreshToken) return;
  await RefreshToken.updateOne(
    { tokenHash: sha256(refreshToken), revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}

export async function revokeAllUserTokens(userId) {
  await RefreshToken.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}

export function clearSessionCookies(response) {
  response.clearCookie(cookieNames.access, baseCookieOptions);
  response.clearCookie(cookieNames.refresh, baseCookieOptions);
}
