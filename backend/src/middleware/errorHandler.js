import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

export function notFound(request, _response, next) {
  next(new AppError(404, 'NOT_FOUND', `Route not found: ${request.method} ${request.path}`));
}

export function errorHandler(error, request, response, _next) {
  let normalized = error;

  if (error?.code === 11000) {
    normalized = new AppError(409, 'RESOURCE_CONFLICT', 'Resource already exists');
  } else if (error?.name === 'StrictModeError') {
    normalized = new AppError(400, 'VALIDATION_ERROR', 'Request contains unsupported fields');
  }

  const status = normalized.status || 500;
  const code = normalized.code || 'INTERNAL_ERROR';
  const message =
    status >= 500 ? 'An unexpected error occurred' : normalized.message;

  logger[status >= 500 ? 'error' : 'warn'](
    { err: error, requestId: request.id, status, code },
    'Request failed',
  );

  const payload = {
    error: {
      code,
      message,
      requestId: request.id,
    },
  };

  if (normalized.details) payload.error.details = normalized.details;
  if (env.NODE_ENV === 'development' && status >= 500) {
    payload.error.debug = normalized.message;
  }

  response.status(status).json(payload);
}

