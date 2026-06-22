import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { io } from 'socket.io-client';
import { useWebRTC } from '../hooks/useWebRTC.js';

vi.mock('socket.io-client', () => ({ io: vi.fn() }));

class FakeTrack {
  constructor(kind) {
    this.kind = kind;
    this.id = `${kind}-track`;
    this.enabled = true;
    this.readyState = 'live';
    this.stop = vi.fn(() => {
      this.readyState = 'ended';
    });
  }
}

class FakeMediaStream {
  constructor(tracks = []) {
    this.tracks = [...tracks];
  }

  getTracks() {
    return this.tracks;
  }

  getVideoTracks() {
    return this.tracks.filter((track) => track.kind === 'video');
  }

  getAudioTracks() {
    return this.tracks.filter((track) => track.kind === 'audio');
  }

  getTrackById(id) {
    return this.tracks.find((track) => track.id === id);
  }

  addTrack(track) {
    this.tracks.push(track);
  }
}

class FakePeerConnection {
  constructor() {
    this.connectionState = 'new';
    this.signalingState = 'stable';
  }
  addTrack() {}
  close() {}
  getSenders() {
    return [];
  }
}

function createSocket() {
  const listeners = new Map();
  const socket = {
    connected: true,
    recovered: false,
    id: 'socket-1',
    io: { on: vi.fn() },
    on: vi.fn((event, listener) => {
      listeners.set(event, listener);
      if (event === 'connect') queueMicrotask(listener);
      return socket;
    }),
    emit: vi.fn(),
    timeout: vi.fn(() => ({
      emit: vi.fn((event, _payload, callback) => {
        if (event === 'create-room') {
          callback(null, {
            ok: true,
            roomId: 'ROOM1234',
            participant: {
              peerId: '0f30eb9f-fd2d-48cb-a1bc-654274a87d08',
              userId: 'user-1',
              displayName: 'Dhanush',
            },
            participants: [],
          });
        } else {
          callback(null, { ok: true });
        }
      }),
    })),
    removeAllListeners: vi.fn(),
    disconnect: vi.fn(() => {
      socket.connected = false;
    }),
  };
  return socket;
}

describe('useWebRTC', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.MediaStream = FakeMediaStream;
    globalThis.RTCPeerConnection = FakePeerConnection;
    const stream = new FakeMediaStream([
      new FakeTrack('video'),
      new FakeTrack('audio'),
    ]);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue(stream),
        getDisplayMedia: vi.fn(),
      },
    });
    io.mockReturnValue(createSocket());
  });

  it('captures media, creates a room, and toggles local devices', async () => {
    const onRoomCreated = vi.fn();
    const onSessionExpired = vi.fn();
    const { result } = renderHook(() =>
      useWebRTC({
        requestedRoomId: 'new',
        onRoomCreated,
        onSessionExpired,
      }),
    );

    await waitFor(() => expect(result.current.connectionStatus).toBe('connected'));
    expect(onRoomCreated).toHaveBeenCalledWith('ROOM1234');
    expect(result.current.isCameraEnabled).toBe(true);
    expect(result.current.isMicrophoneEnabled).toBe(true);

    act(() => result.current.toggleCamera());
    act(() => result.current.toggleMicrophone());

    expect(result.current.isCameraEnabled).toBe(false);
    expect(result.current.isMicrophoneEnabled).toBe(false);
  });
});
