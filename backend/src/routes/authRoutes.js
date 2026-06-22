import { Router } from 'express';
import {
  login,
  logout,
  logoutAll,
  refresh,
  signup,
} from '../controllers/authController.js';
import { authenticate } from '../middleware/authenticate.js';
import {
  csrfProtection,
  issueCsrfToken,
} from '../middleware/csrfProtection.js';
import { authLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  emptySchema,
  loginSchema,
  signupSchema,
} from '../validation/authSchemas.js';

export const authRouter = Router();

authRouter.get('/csrf', issueCsrfToken);
authRouter.use(authLimiter);
authRouter.post('/signup', csrfProtection, validate(signupSchema), asyncHandler(signup));
authRouter.post('/login', csrfProtection, validate(loginSchema), asyncHandler(login));
authRouter.post('/refresh', csrfProtection, validate(emptySchema), asyncHandler(refresh));
authRouter.post(
  '/logout',
  csrfProtection,
  validate(emptySchema),
  asyncHandler(logout),
);
authRouter.post(
  '/logout-all',
  csrfProtection,
  authenticate,
  validate(emptySchema),
  asyncHandler(logoutAll),
);

