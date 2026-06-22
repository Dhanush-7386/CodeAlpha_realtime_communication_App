import { rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/AppError.js';

function buildLimiter({ windowMs, limit }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    handler(_request, _response, next) {
      next(
        new AppError(
          429,
          'RATE_LIMITED',
          'Too many requests; please try again later',
        ),
      );
    },
  });
}

export const apiLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 500,
});

export const authLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
});
