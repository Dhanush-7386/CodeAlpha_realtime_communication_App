import request from 'supertest';
import { io as createClient } from 'socket.io-client';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
} from '@jest/globals';

const ORIGIN = 'http://localhost:5173';
let server;
let baseUrl;
const clients = [];

beforeAll(async () => {
  const { createServer } = await import('../src/server.js');
  server = await createServer();
  await new Promise((resolve) => server.httpServer.listen(0, '127.0.0.1', resolve));
  const address = server.httpServer.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(() => {
  for (const client of clients.splice(0)) client.disconnect();
  server.roomService.clear();
});

afterAll(async () => {
  server.roomService.clear();
  await new Promise((resolve) => server.io.close(resolve));
  if (server.httpServer.listening) {
    await new Promise((resolve) => server.httpServer.close(resolve));
  }
});

function authCookie(response) {
  return (response.headers['set-cookie'] || [])
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

async function createAccount(index) {
  const agent = request.agent(server.app);
  const csrf = await agent.get('/api/auth/csrf').expect(200);
  const signup = await agent
    .post('/api/auth/signup')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', csrf.body.csrfToken)
    .send({
      email: `user${index}@example.com`,
      password: 'StrongPassword123',
      displayName: `User ${index}`,
    })
    .expect(201);
  return { cookie: authCookie(signup), user: signup.body.user };
}

function connect(cookie, options = {}) {
  return new Promise((resolve, reject) => {
    const client = createClient(baseUrl, {
      transports: ['websocket'],
      extraHeaders: {
        Cookie: cookie,
        Origin: ORIGIN,
      },
      reconnection: false,
      ...options,
    });
    clients.push(client);
    client.once('connect', () => resolve(client));
    client.once('connect_error', reject);
  });
}

function emitAck(client, event, payload = {}) {
  return new Promise((resolve) => client.emit(event, payload, resolve));
}

describe('authenticated signaling', () => {
  it('rejects unauthenticated socket connections', async () => {
    await expect(connect('')).rejects.toMatchObject({
      message: 'Authentication required',
    });
  });

  it('creates rooms, enforces capacity, and rejects duplicate accounts', async () => {
    const accounts = await Promise.all(
      [1, 2, 3, 4, 5].map((index) => createAccount(index)),
    );
    const host = await connect(accounts[0].cookie);
    const created = await emitAck(host, 'create-room');
    expect(created.ok).toBe(true);

    for (let index = 1; index < 4; index += 1) {
      const participant = await connect(accounts[index].cookie);
      const joined = await emitAck(participant, 'join-room', {
        roomId: created.roomId,
      });
      expect(joined.ok).toBe(true);
    }

    const fifth = await connect(accounts[4].cookie);
    const full = await emitAck(fifth, 'join-room', { roomId: created.roomId });
    expect(full.error.code).toBe('ROOM_FULL');

    const duplicate = await connect(accounts[0].cookie);
    const duplicateJoin = await emitAck(duplicate, 'join-room', {
      roomId: created.roomId,
    });
    expect(duplicateJoin.error.code).toBe('ACCOUNT_ALREADY_JOINED');
  });

  it('relays signaling only to the intended peer with server-owned identity', async () => {
    const [firstAccount, secondAccount, thirdAccount] = await Promise.all([
      createAccount(1),
      createAccount(2),
      createAccount(3),
    ]);
    const first = await connect(firstAccount.cookie);
    const second = await connect(secondAccount.cookie);
    const third = await connect(thirdAccount.cookie);

    const room = await emitAck(first, 'create-room');
    const secondJoin = await emitAck(second, 'join-room', { roomId: room.roomId });
    const otherRoom = await emitAck(third, 'create-room');

    const received = new Promise((resolve) => second.once('video-offer', resolve));
    const offer = {
      targetPeerId: secondJoin.participant.peerId,
      description: { type: 'offer', sdp: 'v=0\r\n' },
    };
    const result = await emitAck(first, 'video-offer', offer);
    expect(result.ok).toBe(true);
    const relayed = await received;
    expect(relayed.from.userId).toBe(firstAccount.user._id);
    expect(relayed).not.toHaveProperty('roomId');

    const crossRoom = await emitAck(first, 'video-offer', {
      targetPeerId: otherRoom.participant.peerId,
      description: { type: 'offer', sdp: 'v=0\r\n' },
    });
    expect(crossRoom.error.code).toBe('PEER_NOT_FOUND');

    const spoof = await emitAck(first, 'video-offer', {
      ...offer,
      from: { userId: thirdAccount.user._id },
    });
    expect(spoof.error.code).toBe('VALIDATION_ERROR');
  });

  it('broadcasts validated camera, microphone, and presenting state', async () => {
    const [firstAccount, secondAccount] = await Promise.all([
      createAccount(1),
      createAccount(2),
    ]);
    const first = await connect(firstAccount.cookie);
    const second = await connect(secondAccount.cookie);
    const room = await emitAck(first, 'create-room');
    await emitAck(second, 'join-room', { roomId: room.roomId });

    const received = new Promise((resolve) =>
      first.once('peer-media-state', resolve),
    );
    const updated = await emitAck(second, 'media-state', {
      camera: false,
      microphone: true,
      screenSharing: true,
    });
    expect(updated.ok).toBe(true);
    const event = await received;
    expect(event.participant.mediaState).toEqual({
      camera: false,
      microphone: true,
      screenSharing: true,
    });

    const invalid = await emitAck(second, 'media-state', {
      camera: false,
      microphone: true,
      screenSharing: true,
      trusted: true,
    });
    expect(invalid.error.code).toBe('VALIDATION_ERROR');
  });

  it('reclaims peer identity when a disconnected account rejoins during grace', async () => {
    const [firstAccount, secondAccount] = await Promise.all([
      createAccount(1),
      createAccount(2),
    ]);
    const first = await connect(firstAccount.cookie);
    const second = await connect(secondAccount.cookie);
    const room = await emitAck(first, 'create-room');
    const joined = await emitAck(second, 'join-room', { roomId: room.roomId });
    const originalPeerId = joined.participant.peerId;

    second.disconnect();
    const replacement = await connect(secondAccount.cookie);
    const rejoined = await emitAck(replacement, 'join-room', {
      roomId: room.roomId,
    });
    expect(rejoined.ok).toBe(true);
    expect(rejoined.reconnected).toBe(true);
    expect(rejoined.participant.peerId).toBe(originalPeerId);
  });

  it('recovers Socket.io identity and room membership after transport loss', async () => {
    const account = await createAccount(1);
    const client = await connect(account.cookie, {
      reconnection: true,
      reconnectionDelay: 50,
      reconnectionDelayMax: 100,
    });
    const created = await emitAck(client, 'create-room');
    const originalSocketId = client.id;
    const reconnected = new Promise((resolve) => client.once('connect', resolve));

    client.io.engine.close();
    await reconnected;

    expect(client.recovered).toBe(true);
    expect(client.id).toBe(originalSocketId);
    expect(server.roomService.getMembership(client.id)?.roomId).toBe(created.roomId);
  });

  it('emits leave state and removes empty rooms', async () => {
    const account = await createAccount(1);
    const client = await connect(account.cookie);
    const created = await emitAck(client, 'create-room');
    expect(server.roomService.rooms.has(created.roomId)).toBe(true);

    const left = await emitAck(client, 'leave-room');
    expect(left.ok).toBe(true);
    expect(server.roomService.rooms.has(created.roomId)).toBe(false);
  });
});
