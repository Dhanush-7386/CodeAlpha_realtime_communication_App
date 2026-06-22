import * as mediasoup from 'mediasoup';
import os from 'os';
import { mediasoupConfig } from './config.js';
import { logger } from '../config/logger.js';

const workers = [];
let nextWorkerIndex = 0;

export async function createMediasoupWorker() {
  const numWorkers = os.cpus().length;
  for (let i = 0; i < numWorkers; i++) {
    const worker = await mediasoup.createWorker(mediasoupConfig.worker);
    
    worker.on('died', () => {
      logger.fatal({ pid: worker.pid }, 'mediasoup worker died, exiting in 2 seconds...');
      setTimeout(() => process.exit(1), 2000);
    });

    const router = await worker.createRouter({ mediaCodecs: mediasoupConfig.router.mediaCodecs });
    workers.push({ worker, router });
  }
  logger.info({ count: workers.length }, 'Initialized Mediasoup worker pool');
}

export function getRouter(roomId) {
  if (!workers.length) throw new Error('Mediasoup workers not initialized');
  if (!roomId) return workers[0].router;
  const hash = Array.from(roomId).reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return workers[hash % workers.length].router;
}

export function getWorker(roomId) {
  if (!workers.length) throw new Error('Mediasoup workers not initialized');
  if (!roomId) return workers[0].worker;
  const hash = Array.from(roomId).reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return workers[hash % workers.length].worker;
}
