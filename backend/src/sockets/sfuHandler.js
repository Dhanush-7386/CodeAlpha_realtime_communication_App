import { getRouter } from '../mediasoup/worker.js';
import { mediasoupConfig } from '../mediasoup/config.js';
import { logger } from '../config/logger.js';

const transports = new Map();
const producers = new Map();
const consumers = new Map();

export function registerSfuHandlers(io, socket, roomService) {
  const getSocketRouter = () => getRouter(socket.data.currentRoomId);

  socket.on('getRouterRtpCapabilities', (payload, callback) => {
    try {
      if (typeof callback === 'function') {
        callback({ ok: true, rtpCapabilities: getSocketRouter().rtpCapabilities });
      }
    } catch (err) {
      if (typeof callback === 'function') callback({ ok: false, error: err.message });
    }
  });

  socket.on('createWebRtcTransport', async ({ direction }, callback) => {
    try {
      const router = getSocketRouter();
      const transport = await router.createWebRtcTransport(mediasoupConfig.webRtcTransport);
      
      transport.on('dtlsstatechange', dtlsState => {
        if (dtlsState === 'closed') {
          transport.close();
        }
      });

      transport.on('routerclose', () => {
        transport.close();
      });

      transports.set(transport.id, transport);
      
      if (!socket.data.transports) socket.data.transports = [];
      socket.data.transports.push(transport.id);
      
      if (typeof callback === 'function') {
        callback({
          ok: true,
          params: {
            id: transport.id,
            iceParameters: transport.iceParameters,
            iceCandidates: transport.iceCandidates,
            dtlsParameters: transport.dtlsParameters,
          }
        });
      }
    } catch (err) {
      logger.error({ err }, 'Failed to create WebRtcTransport');
      if (typeof callback === 'function') callback({ ok: false, error: err.message });
    }
  });

  socket.on('connectWebRtcTransport', async ({ transportId, dtlsParameters }, callback) => {
    try {
      const transport = transports.get(transportId);
      if (!transport) throw new Error(`Transport with id "${transportId}" not found`);

      await transport.connect({ dtlsParameters });
      if (typeof callback === 'function') callback({ ok: true });
    } catch (err) {
      if (typeof callback === 'function') callback({ ok: false, error: err.message });
    }
  });

  socket.on('produce', async ({ transportId, kind, rtpParameters, appData }, callback) => {
    try {
      const transport = transports.get(transportId);
      if (!transport) throw new Error(`Transport with id "${transportId}" not found`);

      const producer = await transport.produce({ kind, rtpParameters, appData });
      
      producer.on('transportclose', () => {
        producer.close();
      });

      producers.set(producer.id, producer);

      if (!socket.data.producers) socket.data.producers = [];
      socket.data.producers.push(producer.id);
      
      const roomId = socket.data.currentRoomId;
      if (roomId) {
        socket.to(`room:${roomId}`).emit('new-producer', { 
          producerId: producer.id, 
          peerId: socket.data.peerId, 
          kind,
          appData
        });
      }

      if (typeof callback === 'function') callback({ ok: true, id: producer.id });
    } catch (err) {
      if (typeof callback === 'function') callback({ ok: false, error: err.message });
    }
  });

  socket.on('consume', async ({ rtpCapabilities, producerId, transportId }, callback) => {
    try {
      const router = getSocketRouter();
      if (!router.canConsume({ producerId, rtpCapabilities })) {
        throw new Error('Cannot consume');
      }
      
      const transport = transports.get(transportId);
      if (!transport) throw new Error(`Transport with id "${transportId}" not found`);

      const consumer = await transport.consume({
        producerId,
        rtpCapabilities,
        paused: true,
      });

      consumer.on('transportclose', () => {
        consumer.close();
      });
      
      consumer.on('producerclose', () => {
        socket.emit('producer-closed', { producerId });
        consumer.close();
      });

      consumers.set(consumer.id, consumer);

      if (!socket.data.consumers) socket.data.consumers = [];
      socket.data.consumers.push(consumer.id);

      if (typeof callback === 'function') {
        callback({
          ok: true,
          params: {
            id: consumer.id,
            producerId: producerId,
            kind: consumer.kind,
            rtpParameters: consumer.rtpParameters,
          }
        });
      }
    } catch (err) {
      if (typeof callback === 'function') callback({ ok: false, error: err.message });
    }
  });

  socket.on('resumeConsumer', async ({ consumerId }, callback) => {
    try {
      const consumer = consumers.get(consumerId);
      if (!consumer) throw new Error('Consumer not found');
      await consumer.resume();
      if (typeof callback === 'function') callback({ ok: true });
    } catch (err) {
      if (typeof callback === 'function') callback({ ok: false, error: err.message });
    }
  });

  socket.on('getE2eKey', (payload, callback) => {
    try {
      const roomId = socket.data.currentRoomId;
      if (!roomId) throw new Error('Not in a room');
      const key = roomService.getRoomKey(roomId);
      if (typeof callback === 'function') callback({ ok: true, key });
    } catch (err) {
      if (typeof callback === 'function') callback({ ok: false, error: err.message });
    }
  });

  socket.on('room-message', ({ roomId, targetType, targetUserIds, encryptedPayload }) => {
    if (socket.data.currentRoomId === roomId) {
      const payload = {
        from: socket.data.user.displayName,
        encryptedPayload,
        isPrivate: targetType === 'private',
      };
      
      if (targetType === 'private' && Array.isArray(targetUserIds)) {
        targetUserIds.forEach(targetSocketId => {
          socket.to(targetSocketId).emit('room-message', payload);
        });
      } else {
        socket.to(`room:${roomId}`).emit('room-message', payload);
      }
    }
  });

  socket.on('room-draw', ({ roomId, targetType, targetUserIds, encryptedPayload }) => {
    if (socket.data.currentRoomId === roomId) {
      const payload = {
        from: socket.data.user.displayName,
        encryptedPayload,
        isPrivate: targetType === 'private',
      };

      if (targetType === 'private' && Array.isArray(targetUserIds)) {
        targetUserIds.forEach(targetSocketId => {
          socket.to(targetSocketId).emit('room-draw', payload);
        });
      } else {
        socket.to(`room:${roomId}`).emit('room-draw', payload);
      }
    }
  });

  socket.on('getProducers', async (payload, callback) => {
    try {
      const roomId = socket.data.currentRoomId;
      if (!roomId) throw new Error('Not in a room');
      const roomSockets = await io.in(`room:${roomId}`).fetchSockets();
      const existingProducers = [];
      for (const otherSocket of roomSockets) {
        if (otherSocket.id === socket.id) continue;
        const otherProducers = otherSocket.data.producers || [];
        for (const producerId of otherProducers) {
          const producer = producers.get(producerId);
          if (producer) {
            existingProducers.push({
              producerId: producer.id,
              peerId: otherSocket.data.peerId,
              kind: producer.kind,
              appData: producer.appData,
            });
          }
        }
      }
      if (typeof callback === 'function') {
        callback({ ok: true, producers: existingProducers });
      }
    } catch (err) {
      if (typeof callback === 'function') {
        callback({ ok: false, error: err.message });
      }
    }
  });

  socket.on('disconnect', () => {
    if (socket.data.consumers) {
      socket.data.consumers.forEach(id => {
        const consumer = consumers.get(id);
        if (consumer) {
          consumer.close();
          consumers.delete(id);
        }
      });
    }
    if (socket.data.producers) {
      socket.data.producers.forEach(id => {
        const producer = producers.get(id);
        if (producer) {
          producer.close();
          producers.delete(id);
        }
      });
    }
    if (socket.data.transports) {
      socket.data.transports.forEach(id => {
        const transport = transports.get(id);
        if (transport) {
          transport.close();
          transports.delete(id);
        }
      });
    }
  });
}
