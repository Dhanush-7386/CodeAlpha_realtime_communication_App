import { Router } from 'express';
import { isDatabaseReady } from '../config/database.js';

export const healthRouter = Router();

healthRouter.get('/live', (_request, response) => {
  response.status(200).json({ status: 'ok' });
});

healthRouter.get('/ready', (_request, response) => {
  if (!isDatabaseReady()) {
    return response.status(503).json({ status: 'not_ready' });
  }
  response.status(200).json({ status: 'ready' });
});

