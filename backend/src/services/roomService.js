import { randomBytes, randomUUID } from 'node:crypto';
import { AppError } from '../utils/AppError.js';

const MAX_PARTICIPANTS = 4;
const DISCONNECT_GRACE_MS = 30_000;

function generateRoomId() {
  return randomBytes(6).toString('base64url').toUpperCase();
}

function publicParticipant(participant) {
  return {
    peerId: participant.peerId,
    userId: participant.userId,
    displayName: participant.displayName,
    avatarUrl: participant.avatarUrl,
    connected: participant.connected,
    mediaState: participant.mediaState,
  };
}

export class RoomService {
  constructor({ onParticipantExpired } = {}) {
    this.rooms = new Map();
    this.socketMemberships = new Map();
    this.onParticipantExpired = onParticipantExpired;
  }

  createRoom({ user, socketId }) {
    if (this.socketMemberships.has(socketId)) {
      throw new AppError(409, 'ALREADY_IN_ROOM', 'Socket is already in a room');
    }

    let roomId;
    do {
      roomId = generateRoomId();
    } while (this.rooms.has(roomId));

    const room = { 
      id: roomId, 
      participants: new Map(),
      e2eKey: randomBytes(32).toString('base64'),
    };
    this.rooms.set(roomId, room);
    const participant = this.#addParticipant(room, user, socketId);
    return { roomId, participant, participants: [] };
  }

  joinRoom({ roomId, user, socketId }) {
    const normalizedRoomId = roomId.toUpperCase();
    const room = this.rooms.get(normalizedRoomId);
    if (!room) {
      throw new AppError(404, 'ROOM_NOT_FOUND', 'Room does not exist');
    }
    if (this.socketMemberships.has(socketId)) {
      throw new AppError(409, 'ALREADY_IN_ROOM', 'Socket is already in a room');
    }

    const existing = room.participants.get(user.id);
    if (existing) {
      if (existing.connected) {
        throw new AppError(
          409,
          'ACCOUNT_ALREADY_JOINED',
          'This account is already connected to the room',
        );
      }
      clearTimeout(existing.disconnectTimer);
      existing.disconnectTimer = null;
      existing.socketId = socketId;
      existing.connected = true;
      this.socketMemberships.set(socketId, {
        roomId: normalizedRoomId,
        userId: user.id,
      });
      return {
        roomId: normalizedRoomId,
        participant: publicParticipant(existing),
        participants: this.#otherParticipants(room, user.id),
        reconnected: true,
      };
    }

    if (room.participants.size >= MAX_PARTICIPANTS) {
      throw new AppError(409, 'ROOM_FULL', 'Room has reached its four-person limit');
    }

    const participant = this.#addParticipant(room, user, socketId);
    return {
      roomId: normalizedRoomId,
      participant,
      participants: this.#otherParticipants(room, user.id),
      reconnected: false,
    };
  }

  reconnectRecoveredSocket({ roomId, userId, socketId, peerId }) {
    const room = this.rooms.get(roomId);
    const participant = room?.participants.get(userId);
    if (!participant || participant.peerId !== peerId) return null;

    clearTimeout(participant.disconnectTimer);
    if (participant.socketId !== socketId) {
      this.socketMemberships.delete(participant.socketId);
    }
    participant.socketId = socketId;
    participant.connected = true;
    participant.disconnectTimer = null;
    this.socketMemberships.set(socketId, { roomId, userId });

    return {
      roomId,
      participant: publicParticipant(participant),
      participants: this.#otherParticipants(room, userId),
      reconnected: true,
    };
  }

  leaveBySocket(socketId) {
    const membership = this.socketMemberships.get(socketId);
    if (!membership) return null;

    const room = this.rooms.get(membership.roomId);
    const participant = room?.participants.get(membership.userId);
    this.socketMemberships.delete(socketId);
    if (!room || !participant) return null;

    clearTimeout(participant.disconnectTimer);
    room.participants.delete(membership.userId);
    if (room.participants.size === 0) this.rooms.delete(room.id);

    return {
      roomId: room.id,
      participant: publicParticipant(participant),
    };
  }

  markDisconnected(socketId) {
    const membership = this.socketMemberships.get(socketId);
    if (!membership) return null;
    const room = this.rooms.get(membership.roomId);
    const participant = room?.participants.get(membership.userId);
    if (!room || !participant || participant.socketId !== socketId) return null;

    participant.connected = false;
    participant.disconnectTimer = setTimeout(() => {
      const currentRoom = this.rooms.get(membership.roomId);
      const current = currentRoom?.participants.get(membership.userId);
      if (!current || current.connected || current.socketId !== socketId) return;

      currentRoom.participants.delete(membership.userId);
      this.socketMemberships.delete(socketId);
      if (currentRoom.participants.size === 0) this.rooms.delete(currentRoom.id);
      this.onParticipantExpired?.({
        roomId: currentRoom.id,
        participant: publicParticipant(current),
      });
    }, DISCONNECT_GRACE_MS);
    participant.disconnectTimer.unref?.();

    return {
      roomId: room.id,
      participant: publicParticipant(participant),
    };
  }

  getTarget({ roomId, senderUserId, targetPeerId }) {
    const room = this.rooms.get(roomId);
    const sender = room?.participants.get(senderUserId);
    if (!room || !sender || !sender.connected) {
      throw new AppError(403, 'NOT_IN_ROOM', 'Sender is not connected to this room');
    }

    const target = [...room.participants.values()].find(
      (participant) => participant.peerId === targetPeerId,
    );
    if (!target || !target.connected || target.userId === senderUserId) {
      throw new AppError(404, 'PEER_NOT_FOUND', 'Target peer is unavailable');
    }

    return {
      sender: publicParticipant(sender),
      targetSocketId: target.socketId,
    };
  }

  updateMediaState(socketId, mediaState) {
    const membership = this.socketMemberships.get(socketId);
    const room = membership && this.rooms.get(membership.roomId);
    const participant = room?.participants.get(membership?.userId);
    if (!participant || participant.socketId !== socketId) {
      throw new AppError(403, 'NOT_IN_ROOM', 'Socket is not in a room');
    }
    participant.mediaState = { ...mediaState };
    return {
      roomId: room.id,
      participant: publicParticipant(participant),
    };
  }

  getMembership(socketId) {
    return this.socketMemberships.get(socketId) || null;
  }

  getRoomKey(roomId) {
    const normalizedRoomId = roomId?.toUpperCase();
    const room = this.rooms.get(normalizedRoomId);
    if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room does not exist');
    return room.e2eKey;
  }

  clear() {
    for (const room of this.rooms.values()) {
      for (const participant of room.participants.values()) {
        clearTimeout(participant.disconnectTimer);
      }
    }
    this.rooms.clear();
    this.socketMemberships.clear();
  }

  #addParticipant(room, user, socketId) {
    const participant = {
      peerId: randomUUID(),
      userId: user.id,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      socketId,
      connected: true,
      mediaState: {
        camera: true,
        microphone: true,
        screenSharing: false,
      },
      disconnectTimer: null,
    };
    room.participants.set(user.id, participant);
    this.socketMemberships.set(socketId, { roomId: room.id, userId: user.id });
    return publicParticipant(participant);
  }

  #otherParticipants(room, userId) {
    return [...room.participants.values()]
      .filter((participant) => participant.userId !== userId)
      .map(publicParticipant);
  }
}
