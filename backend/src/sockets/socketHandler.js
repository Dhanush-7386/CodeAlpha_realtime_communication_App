import { AppError } from '../utils/AppError.js';
import { logger } from '../config/logger.js';
import {
  createRoomSchema,
  iceCandidateSchema,
  joinRoomSchema,
  leaveRoomSchema,
  mediaStateSchema,
  videoAnswerSchema,
  videoOfferSchema,
} from './socketSchemas.js';
import { registerSfuHandlers } from './sfuHandler.js';

const SIGNAL_LIMIT = 120;
const SIGNAL_WINDOW_MS = 10_000;

function roomChannel(roomId) {
  return `room:${roomId}`;
}

function respond(acknowledge, payload) {
  if (typeof acknowledge === 'function') acknowledge(payload);
}

function eventError(error) {
  return {
    ok: false,
    error: {
      code: error.code || 'INTERNAL_ERROR',
      message: error.status >= 500 ? 'An unexpected error occurred' : error.message,
    },
  };
}

function parse(schema, payload) {
  const result = schema.safeParse(payload ?? {});
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid event payload');
  }
  return result.data;
}

function consumeSignalQuota(socket) {
  const now = Date.now();
  const rate = socket.data.signalRate || { startedAt: now, count: 0 };
  if (now - rate.startedAt >= SIGNAL_WINDOW_MS) {
    rate.startedAt = now;
    rate.count = 0;
  }
  rate.count += 1;
  socket.data.signalRate = rate;
  if (rate.count > SIGNAL_LIMIT) {
    throw new AppError(429, 'RATE_LIMITED', 'Signaling rate limit exceeded');
  }
}

export function registerSocketHandlers(io, roomService) {
  io.on('connection', (socket) => {
    registerSfuHandlers(io, socket, roomService);
    const authTimer = setTimeout(() => {
      socket.emit('session-expired');
      socket.disconnect(true);
    }, Math.max(0, socket.data.authExpiresAt - Date.now()));
    authTimer.unref?.();

    if (
      socket.recovered &&
      socket.data.currentRoomId &&
      socket.data.peerId
    ) {
      const result = roomService.reconnectRecoveredSocket({
        roomId: socket.data.currentRoomId,
        userId: socket.data.user.id,
        socketId: socket.id,
        peerId: socket.data.peerId,
      });
      if (result) {
        socket.join(roomChannel(result.roomId));
        socket.to(roomChannel(result.roomId)).emit('peer-reconnected', {
          participant: result.participant,
        });
        socket.emit('room-state', {
          roomId: result.roomId,
          self: result.participant,
          participants: result.participants,
        });
      }
    }

    socket.on('create-room', async (payload, acknowledge) => {
      try {
        parse(createRoomSchema, payload);
        const result = roomService.createRoom({
          user: socket.data.user,
          socketId: socket.id,
        });
        socket.data.currentRoomId = result.roomId;
        socket.data.peerId = result.participant.peerId;
        await socket.join(roomChannel(result.roomId));
        respond(acknowledge, { ok: true, ...result });
        socket.emit('room-state', {
          roomId: result.roomId,
          self: result.participant,
          participants: [],
        });
      } catch (error) {
        respond(acknowledge, eventError(error));
      }
    });

    socket.on('join-room', async (payload, acknowledge) => {
      try {
        const { roomId } = parse(joinRoomSchema, payload);
        const result = roomService.joinRoom({
          roomId,
          user: socket.data.user,
          socketId: socket.id,
        });
        socket.data.currentRoomId = result.roomId;
        socket.data.peerId = result.participant.peerId;
        await socket.join(roomChannel(result.roomId));

        socket.to(roomChannel(result.roomId)).emit(
          result.reconnected ? 'peer-reconnected' : 'peer-joined',
          { participant: result.participant },
        );
        socket.emit('room-state', {
          roomId: result.roomId,
          self: result.participant,
          participants: result.participants,
        });
        respond(acknowledge, { ok: true, ...result });
      } catch (error) {
        respond(acknowledge, eventError(error));
      }
    });

    socket.on('leave-room', async (payload, acknowledge) => {
      try {
        parse(leaveRoomSchema, payload);
        const result = roomService.leaveBySocket(socket.id);
        if (!result) {
          throw new AppError(409, 'NOT_IN_ROOM', 'Socket is not in a room');
        }
        io.to(roomChannel(result.roomId)).except(socket.id).emit('peer-left', {
          participant: result.participant,
        });
        await socket.leave(roomChannel(result.roomId));
        socket.data.currentRoomId = null;
        socket.data.peerId = null;
        respond(acknowledge, { ok: true });
      } catch (error) {
        respond(acknowledge, eventError(error));
      }
    });

    socket.on('media-state', (payload, acknowledge) => {
      try {
        const mediaState = parse(mediaStateSchema, payload);
        const result = roomService.updateMediaState(socket.id, mediaState);
        io.to(roomChannel(result.roomId))
          .except(socket.id)
          .emit('peer-media-state', {
            participant: result.participant,
          });
        respond(acknowledge, { ok: true });
      } catch (error) {
        respond(acknowledge, eventError(error));
      }
    });

    const relay = (eventName, schema, payloadKey) => {
      socket.on(eventName, (payload, acknowledge) => {
        try {
          consumeSignalQuota(socket);
          const parsed = parse(schema, payload);
          const membership = roomService.getMembership(socket.id);
          if (!membership) {
            throw new AppError(403, 'NOT_IN_ROOM', 'Socket is not in a room');
          }
          const { sender, targetSocketId } = roomService.getTarget({
            roomId: membership.roomId,
            senderUserId: socket.data.user.id,
            targetPeerId: parsed.targetPeerId,
          });
          io.to(targetSocketId).emit(eventName, {
            from: sender,
            [payloadKey]: parsed[payloadKey],
          });
          respond(acknowledge, { ok: true });
        } catch (error) {
          respond(acknowledge, eventError(error));
        }
      });
    };

    relay('video-offer', videoOfferSchema, 'description');
    relay('video-answer', videoAnswerSchema, 'description');
    relay('new-ice-candidate', iceCandidateSchema, 'candidate');

    socket.on('disconnect', (reason) => {
      clearTimeout(authTimer);
      const result = roomService.markDisconnected(socket.id);
      if (result) {
        io.to(roomChannel(result.roomId))
          .except(socket.id)
          .emit('peer-disconnected', {
            participant: result.participant,
            reason,
          });
      }
    });

    socket.on('error', (error) => {
      logger.warn(
        { err: error, socketId: socket.id, userId: socket.data.user.id },
        'Socket error',
      );
    });
  });
}
