import http from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import {
  connectDatabase,
  disconnectDatabase,
} from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { RoomService } from './services/roomService.js';
import { socketAuth } from './sockets/socketAuth.js';
import { registerSocketHandlers } from './sockets/socketHandler.js';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import { createMediasoupWorker } from './mediasoup/worker.js';

export async function createServer() {
  await createMediasoupWorker();
  const app = createApp();
  const httpServer = http.createServer(app);
  let io;
  const roomService = new RoomService({
    onParticipantExpired({ roomId, participant }) {
      io?.to(`room:${roomId}`).emit('peer-left', { participant });
    },
  });

  io = new Server(httpServer, {
    cors: {
      credentials: true,
      origin: env.clientOrigins,
      methods: ['GET', 'POST'],
    },
    maxHttpBufferSize: 256_000,
    connectionStateRecovery: {
      maxDisconnectionDuration: 30_000,
      skipMiddlewares: false,
    },
  });

  try {
    const pubClient = createClient({ url: process.env.REDIS_URL || 'redis://localhost:6379' });
    const subClient = pubClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));
    logger.info('Connected to Redis for Socket.io scaling');
  } catch (err) {
    logger.warn('Failed to connect to Redis, falling back to in-memory Socket.io adapter');
  }

  io.use(socketAuth);
  registerSocketHandlers(io, roomService);

  return { app, httpServer, io, roomService };
}

async function start() {
  await connectDatabase();
  const { httpServer, io, roomService } = await createServer();

  await new Promise((resolve) => {
    httpServer.listen(env.PORT, env.HOST, resolve);
  });
  logger.info({ host: env.HOST, port: env.PORT }, 'Server listening');

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Graceful shutdown started');

    const forceTimer = setTimeout(() => {
      logger.fatal('Graceful shutdown timed out');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    roomService.clear();
    await new Promise((resolve) => io.close(resolve));
    await new Promise((resolve) => httpServer.close(resolve));
    await disconnectDatabase();
    clearTimeout(forceTimer);
    logger.info('Graceful shutdown completed');
  };

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  start().catch((error) => {
    logger.fatal({ err: error }, 'Server startup failed');
    process.exit(1);
  });
}

