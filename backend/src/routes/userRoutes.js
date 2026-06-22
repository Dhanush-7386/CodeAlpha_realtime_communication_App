import { Router } from 'express';
import { getMe, updateMe } from '../controllers/userController.js';
import { authenticate } from '../middleware/authenticate.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { updateProfileSchema } from '../validation/userSchemas.js';

export const userRouter = Router();

userRouter.use(authenticate);
userRouter.get('/me', getMe);
userRouter.patch(
  '/me',
  csrfProtection,
  validate(updateProfileSchema),
  asyncHandler(updateMe),
);

