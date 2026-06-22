import { User } from '../models/User.js';
import { cookieNames, verifyAccessToken } from '../services/tokenService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const authenticate = asyncHandler(async (request, _response, next) => {
  const token = request.cookies[cookieNames.access];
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

  request.user = user;
  next();
});

