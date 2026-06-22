import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { authApi } from '../lib/api.js';

const DEFAULT_ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

function getIceServers() {
  if (!import.meta.env.VITE_ICE_SERVERS) return DEFAULT_ICE_SERVERS;
  try {
    return JSON.parse(import.meta.env.VITE_ICE_SERVERS);
  } catch {
    return DEFAULT_ICE_SERVERS;
  }
}

function mediaErrorMessage(error) {
  if (error?.name === 'NotAllowedError') {
    return 'Camera or microphone permission was denied. You can still join and retry.';
  }
  if (error?.name === 'NotFoundError') {
    return 'No camera or microphone was found on this device.';
  }
  if (error?.name === 'NotReadableError') {
    return 'Your camera or microphone is already in use by another application.';
  }
  return 'We could not start your camera and microphone.';
}

function signalError(result) {
  if (result?.ok) return result;
  throw new Error(result?.error?.message || 'The signaling request failed');
}

export function useWebRTC({ requestedRoomId, onRoomCreated, onSessionExpired }) {
  const [localStream, setLocalStream] = useState(null);
  const [remotePeers, setRemotePeers] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState('preparing');
  const [mediaError, setMediaError] = useState('');
  const [error, setError] = useState('');
  const [isCameraEnabled, setIsCameraEnabled] = useState(true);
  const [isMicrophoneEnabled, setIsMicrophoneEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [activeRoomId, setActiveRoomId] = useState(
    requestedRoomId === 'new' ? null : requestedRoomId,
  );
  const [self, setSelf] = useState(null);

  const socketRef = useRef(null);
  const peersRef = useRef(new Map());
  const participantRef = useRef(new Map());
  const localMediaRef = useRef(new MediaStream());
  const cameraTrackRef = useRef(null);
  const screenTrackRef = useRef(null);
  const currentRoomRef = useRef(
    requestedRoomId === 'new' ? null : requestedRoomId,
  );
  const hasJoinedRef = useRef(false);
  const leavingRef = useRef(false);
  const mountedRef = useRef(true);
  const mediaStateRef = useRef({
    camera: true,
    microphone: true,
    screenSharing: false,
  });

  const updateRemotePeer = useCallback((peerId, patch) => {
    setRemotePeers((current) => {
      const existing = current.find((peer) => peer.peerId === peerId);
      if (!existing) return [...current, { peerId, ...patch }];
      return current.map((peer) =>
        peer.peerId === peerId ? { ...peer, ...patch } : peer,
      );
    });
  }, []);

  const removePeer = useCallback((peerId) => {
    const entry = peersRef.current.get(peerId);
    entry?.pc.close();
    peersRef.current.delete(peerId);
    participantRef.current.delete(peerId);
    setRemotePeers((current) => current.filter((peer) => peer.peerId !== peerId));
  }, []);

  const emitWithAck = useCallback((event, payload = {}) => {
    const socket = socketRef.current;
    return new Promise((resolve, reject) => {
      if (!socket?.connected) {
        reject(new Error('The signaling service is reconnecting'));
        return;
      }
      socket.timeout(10_000).emit(event, payload, (timeoutError, response) => {
        if (timeoutError) {
          reject(new Error('The signaling service did not respond'));
          return;
        }
        try {
          resolve(signalError(response));
        } catch (responseError) {
          reject(responseError);
        }
      });
    });
  }, []);

  const publishMediaState = useCallback(() => {
    if (!hasJoinedRef.current || !socketRef.current?.connected) return;
    emitWithAck('media-state', mediaStateRef.current).catch(() => {});
  }, [emitWithAck]);

  const createPeerConnection = useCallback(
    (participant) => {
      const existing = peersRef.current.get(participant.peerId);
      if (existing) {
        participantRef.current.set(participant.peerId, participant);
        updateRemotePeer(participant.peerId, { participant });
        return existing.pc;
      }

      const pc = new RTCPeerConnection({ iceServers: getIceServers() });
      const entry = {
        pc,
        remoteStream: new MediaStream(),
        pendingCandidates: [],
      };
      peersRef.current.set(participant.peerId, entry);
      participantRef.current.set(participant.peerId, participant);
      updateRemotePeer(participant.peerId, {
        participant,
        stream: entry.remoteStream,
        connectionState: 'connecting',
      });

      for (const track of localMediaRef.current.getTracks()) {
        pc.addTrack(track, localMediaRef.current);
      }

      pc.onicecandidate = ({ candidate }) => {
        emitWithAck('new-ice-candidate', {
          targetPeerId: participant.peerId,
          candidate: candidate ? candidate.toJSON() : null,
        }).catch(() => {});
      };

      pc.ontrack = ({ track, streams }) => {
        const stream = streams[0];
        if (stream) {
          entry.remoteStream = stream;
        } else if (!entry.remoteStream.getTrackById(track.id)) {
          entry.remoteStream.addTrack(track);
        }
        updateRemotePeer(participant.peerId, {
          stream: entry.remoteStream,
          participant: participantRef.current.get(participant.peerId),
        });
      };

      pc.onconnectionstatechange = () => {
        updateRemotePeer(participant.peerId, {
          connectionState: pc.connectionState,
        });
        if (pc.connectionState === 'failed') {
          pc.restartIce();
        }
      };

      return pc;
    },
    [emitWithAck, updateRemotePeer],
  );

  const makeOffer = useCallback(
    async (participant) => {
      const pc = createPeerConnection(participant);
      if (pc.signalingState !== 'stable') return;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await emitWithAck('video-offer', {
        targetPeerId: participant.peerId,
        description: {
          type: pc.localDescription.type,
          sdp: pc.localDescription.sdp,
        },
      });
    },
    [createPeerConnection, emitWithAck],
  );

  const syncParticipants = useCallback(
    (participants) => {
      const activeIds = new Set(participants.map((participant) => participant.peerId));
      for (const participant of participants) {
        participantRef.current.set(participant.peerId, participant);
        updateRemotePeer(participant.peerId, { participant });
      }
      for (const peerId of peersRef.current.keys()) {
        if (!activeIds.has(peerId)) removePeer(peerId);
      }
    },
    [removePeer, updateRemotePeer],
  );

  const acquireMedia = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError('Media capture is unavailable in this browser or insecure context.');
      setIsCameraEnabled(false);
      setIsMicrophoneEnabled(false);
      return null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return null;
      }

      localMediaRef.current.getTracks().forEach((track) => track.stop());
      localMediaRef.current = stream;
      cameraTrackRef.current = stream.getVideoTracks()[0] || null;
      mediaStateRef.current.camera = Boolean(cameraTrackRef.current?.enabled);
      mediaStateRef.current.microphone = Boolean(stream.getAudioTracks()[0]?.enabled);
      setIsCameraEnabled(Boolean(cameraTrackRef.current?.enabled));
      setIsMicrophoneEnabled(Boolean(stream.getAudioTracks()[0]?.enabled));
      setLocalStream(stream);
      setMediaError('');
      publishMediaState();
      return stream;
    } catch (captureError) {
      setMediaError(mediaErrorMessage(captureError));
      setIsCameraEnabled(false);
      setIsMicrophoneEnabled(false);
      mediaStateRef.current.camera = false;
      mediaStateRef.current.microphone = false;
      localMediaRef.current = new MediaStream();
      setLocalStream(localMediaRef.current);
      publishMediaState();
      return null;
    }
  }, [publishMediaState]);

  const addRecoveredMediaToPeers = useCallback(async () => {
    for (const [peerId, { pc }] of peersRef.current.entries()) {
      for (const track of localMediaRef.current.getTracks()) {
        const sender = pc.getSenders().find((item) => item.track?.kind === track.kind);
        if (sender) {
          await sender.replaceTrack(track);
        } else {
          pc.addTrack(track, localMediaRef.current);
        }
      }
      const participant = participantRef.current.get(peerId);
      if (participant) await makeOffer(participant);
    }
  }, [makeOffer]);

  const retryMedia = useCallback(async () => {
    setConnectionStatus('preparing-media');
    const stream = await acquireMedia();
    if (stream) await addRecoveredMediaToPeers();
    setConnectionStatus('connected');
  }, [acquireMedia, addRecoveredMediaToPeers]);

  useEffect(() => {
    mountedRef.current = true;
    leavingRef.current = false;
    const peerConnections = peersRef.current;
    const participantsById = participantRef.current;
    let cancelled = false;

    const initialize = async () => {
      await acquireMedia();
      if (cancelled) return;

      setConnectionStatus('connecting');
      const socket = io(import.meta.env.VITE_SERVER_URL || window.location.origin, {
        withCredentials: true,
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 8,
        reconnectionDelay: 500,
        reconnectionDelayMax: 3_000,
      });
      socketRef.current = socket;

      const enterRoom = async () => {
        try {
          let result;
          if (!currentRoomRef.current) {
            result = await emitWithAck('create-room');
            currentRoomRef.current = result.roomId;
            setActiveRoomId(result.roomId);
            onRoomCreated(result.roomId);
          } else if (!socket.recovered || !hasJoinedRef.current) {
            result = await emitWithAck('join-room', {
              roomId: currentRoomRef.current,
            });
          }
          if (result) {
            setSelf(result.participant);
            syncParticipants(result.participants || []);
          }
          hasJoinedRef.current = true;
          publishMediaState();
          setConnectionStatus('connected');
          setError('');
        } catch (joinError) {
          setConnectionStatus('error');
          setError(joinError.message);
        }
      };

      socket.on('connect', enterRoom);
      socket.on('connect_error', (connectError) => {
        setConnectionStatus('error');
        setError(connectError.message || 'Could not connect to the meeting service');
      });
      socket.io.on('reconnect_attempt', () => setConnectionStatus('reconnecting'));

      socket.on('room-state', ({ roomId, self: currentSelf, participants }) => {
        currentRoomRef.current = roomId;
        setActiveRoomId(roomId);
        setSelf(currentSelf);
        syncParticipants(participants || []);
        setConnectionStatus('connected');
      });

      socket.on('peer-joined', ({ participant }) => {
        participantRef.current.set(participant.peerId, participant);
        updateRemotePeer(participant.peerId, { participant });
        makeOffer(participant).catch((offerError) => setError(offerError.message));
      });

      socket.on('peer-reconnected', ({ participant }) => {
        removePeer(participant.peerId);
        participantRef.current.set(participant.peerId, participant);
        makeOffer(participant).catch((offerError) => setError(offerError.message));
      });

      socket.on('peer-disconnected', ({ participant }) => {
        updateRemotePeer(participant.peerId, {
          participant: { ...participant, connected: false },
          connectionState: 'disconnected',
        });
      });

      socket.on('peer-left', ({ participant }) => removePeer(participant.peerId));
      socket.on('peer-media-state', ({ participant }) => {
        participantRef.current.set(participant.peerId, participant);
        updateRemotePeer(participant.peerId, { participant });
      });

      socket.on('video-offer', async ({ from, description }) => {
        try {
          const pc = createPeerConnection(from);
          if (pc.signalingState !== 'stable') {
            await pc.setLocalDescription({ type: 'rollback' });
          }
          await pc.setRemoteDescription(description);
          const entry = peersRef.current.get(from.peerId);
          for (const candidate of entry?.pendingCandidates.splice(0) || []) {
            await pc.addIceCandidate(candidate);
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await emitWithAck('video-answer', {
            targetPeerId: from.peerId,
            description: {
              type: pc.localDescription.type,
              sdp: pc.localDescription.sdp,
            },
          });
        } catch (offerError) {
          setError(offerError.message);
        }
      });

      socket.on('video-answer', async ({ from, description }) => {
        try {
          const pc = peersRef.current.get(from.peerId)?.pc;
          if (pc && pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(description);
            const entry = peersRef.current.get(from.peerId);
            for (const candidate of entry?.pendingCandidates.splice(0) || []) {
              await pc.addIceCandidate(candidate);
            }
          }
        } catch (answerError) {
          setError(answerError.message);
        }
      });

      socket.on('new-ice-candidate', async ({ from, candidate }) => {
        try {
          const pc = createPeerConnection(from);
          const entry = peersRef.current.get(from.peerId);
          if (pc.remoteDescription) {
            await pc.addIceCandidate(candidate);
          } else {
            entry.pendingCandidates.push(candidate);
          }
        } catch (candidateError) {
          setError(candidateError.message);
        }
      });

      socket.on('session-expired', async () => {
        setConnectionStatus('reconnecting');
        try {
          await authApi.me();
          hasJoinedRef.current = false;
          socket.connect();
        } catch {
          onSessionExpired();
        }
      });
    };

    initialize();
    return () => {
      cancelled = true;
      mountedRef.current = false;
      const socket = socketRef.current;
      if (!leavingRef.current && socket?.connected && hasJoinedRef.current) {
        socket.emit('leave-room', {});
      }
      socket?.removeAllListeners();
      socket?.disconnect();
      socketRef.current = null;
      for (const { pc } of peerConnections.values()) pc.close();
      peerConnections.clear();
      participantsById.clear();
      localMediaRef.current.getTracks().forEach((track) => track.stop());
      screenTrackRef.current?.stop();
    };
  }, [
    acquireMedia,
    createPeerConnection,
    emitWithAck,
    makeOffer,
    onRoomCreated,
    onSessionExpired,
    removePeer,
    syncParticipants,
    updateRemotePeer,
    publishMediaState,
  ]);

  const toggleCamera = useCallback(() => {
    const track = cameraTrackRef.current;
    if (!track) {
      retryMedia();
      return;
    }
    track.enabled = !track.enabled;
    mediaStateRef.current.camera = track.enabled;
    setIsCameraEnabled(track.enabled);
    publishMediaState();
  }, [publishMediaState, retryMedia]);

  const toggleMicrophone = useCallback(() => {
    const track = localMediaRef.current.getAudioTracks()[0];
    if (!track) {
      retryMedia();
      return;
    }
    track.enabled = !track.enabled;
    mediaStateRef.current.microphone = track.enabled;
    setIsMicrophoneEnabled(track.enabled);
    publishMediaState();
  }, [publishMediaState, retryMedia]);

  const stopScreenShare = useCallback(async () => {
    const cameraTrack = cameraTrackRef.current;
    for (const { pc } of peersRef.current.values()) {
      const sender = pc.getSenders().find((item) => item.track?.kind === 'video');
      if (sender) await sender.replaceTrack(cameraTrack);
    }
    screenTrackRef.current?.stop();
    screenTrackRef.current = null;
    mediaStateRef.current.screenSharing = false;
    setIsScreenSharing(false);
    setLocalStream(localMediaRef.current);
    publishMediaState();
  }, [publishMediaState]);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError('Screen sharing is unavailable in this browser');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 30 } },
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      screenTrackRef.current = screenTrack;
      const preview = new MediaStream([
        screenTrack,
        ...localMediaRef.current.getAudioTracks(),
      ]);
      const peersNeedingNegotiation = [];
      for (const { pc } of peersRef.current.values()) {
        const sender = pc.getSenders().find((item) => item.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, preview);
          peersNeedingNegotiation.push(pc);
        }
      }
      setLocalStream(preview);
      mediaStateRef.current.screenSharing = true;
      setIsScreenSharing(true);
      publishMediaState();
      screenTrack.onended = () => void stopScreenShare();
      for (const [peerId, { pc }] of peersRef.current.entries()) {
        if (!peersNeedingNegotiation.includes(pc)) continue;
        const participant = participantRef.current.get(peerId);
        if (participant) await makeOffer(participant);
      }
    } catch (shareError) {
      if (shareError.name !== 'NotAllowedError') setError(shareError.message);
    }
  }, [isScreenSharing, makeOffer, publishMediaState, stopScreenShare]);

  const leaveRoom = useCallback(async () => {
    leavingRef.current = true;
    try {
      if (socketRef.current?.connected && hasJoinedRef.current) {
        await emitWithAck('leave-room');
      }
    } catch {
      // Local cleanup must continue even if signaling has already dropped.
    }
    for (const { pc } of peersRef.current.values()) pc.close();
    peersRef.current.clear();
    localMediaRef.current.getTracks().forEach((track) => track.stop());
    screenTrackRef.current?.stop();
    socketRef.current?.disconnect();
  }, [emitWithAck]);

  return {
    activeRoomId,
    self,
    localStream,
    remotePeers,
    connectionStatus,
    mediaError,
    error,
    isCameraEnabled,
    isMicrophoneEnabled,
    isScreenSharing,
    toggleCamera,
    toggleMicrophone,
    toggleScreenShare,
    retryMedia,
    leaveRoom,
  };
}
