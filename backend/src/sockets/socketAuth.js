import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { cookieNames, verifyAccessToken } from '../services/tokenService.js';
import { AppError } from '../utils/AppError.js';

function parseCookies(header = '') {
  return Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const index = part.indexOf('=');
        const key = index >= 0 ? part.slice(0, index) : part;
        const value = index >= 0 ? part.slice(index + 1) : '';
        try {
          return [key, decodeURIComponent(value)];
        } catch {
          return [key, value];
        }
      }),
  );
}

export async function socketAuth(socket, next) {
  try {
    const origin = socket.handshake.headers.origin;
    if (!origin || !env.clientOrigins.includes(origin)) {
      throw new AppError(403, 'INVALID_ORIGIN', 'Socket origin is not allowed');
    }

    const cookies = parseCookies(socket.handshake.headers.cookie);
    const token = cookies[cookieNames.access];
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const payload = verifyAccessToken(token);
    const user = await User.findById(payload.sub).select('+tokenVersion');
    if (
      !user ||
      !user.isActive ||
      user.tokenVersion !== payload.tokenVersion
    ) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    socket.data.user = {
      id: user.id,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
    };
    socket.data.authExpiresAt = payload.exp * 1000;
    next();
  } catch (error) {
    const socketError = new Error(error.message || 'Authentication failed');
    socketError.data = {
      code: error.code || 'UNAUTHORIZED',
    };
    next(socketError);
  }
}

