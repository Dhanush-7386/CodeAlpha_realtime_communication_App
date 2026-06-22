import { useCallback, useEffect, useRef, useState } from 'react';
import { Device } from 'mediasoup-client';
import { io } from 'socket.io-client';
import { authApi } from '../lib/api.js';

export function useMediasoup({ requestedRoomId, onRoomCreated, onSessionExpired }) {
  const [localStream, setLocalStream] = useState(null);
  const [remotePeers, setRemotePeers] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState('preparing');
  const [mediaError, setMediaError] = useState('');
  const [error, setError] = useState('');
  
  const [isCameraEnabled, setIsCameraEnabled] = useState(true);
  const [isMicrophoneEnabled, setIsMicrophoneEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [e2eKeyBase64, setE2eKeyBase64] = useState(null);
  
  const [activeRoomId, setActiveRoomId] = useState(
    requestedRoomId === 'new' ? null : requestedRoomId,
  );
  const [self, setSelf] = useState(null);

  const socketRef = useRef(null);
  const deviceRef = useRef(null);
  const sendTransportRef = useRef(null);
  const recvTransportRef = useRef(null);
  const producersRef = useRef(new Map());
  const consumersRef = useRef(new Map());
  
  const localMediaRef = useRef(new MediaStream());
  const cameraTrackRef = useRef(null);
  const screenTrackRef = useRef(null);
  const currentRoomRef = useRef(requestedRoomId === 'new' ? null : requestedRoomId);
  const hasJoinedRef = useRef(false);
  const leavingRef = useRef(false);
  const mountedRef = useRef(true);
  const e2eWorkerRef = useRef(null);

  // Helper to emit events and wrap as Promise
  const emitWithAck = useCallback((event, payload = {}) => {
    const socket = socketRef.current;
    return new Promise((resolve, reject) => {
      if (!socket?.connected) return reject(new Error('Signaling disconnected'));
      socket.timeout(10000).emit(event, payload, (err, response) => {
        if (err) return reject(new Error('Signaling timeout'));
        if (response?.ok) resolve(response);
        else reject(new Error(response?.error || 'Signaling failed'));
      });
    });
  }, []);

  const acquireMedia = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }

      localMediaRef.current.getTracks().forEach((t) => t.stop());
      localMediaRef.current = stream;
      cameraTrackRef.current = stream.getVideoTracks()[0] || null;
      
      setIsCameraEnabled(Boolean(cameraTrackRef.current?.enabled));
      setIsMicrophoneEnabled(Boolean(stream.getAudioTracks()[0]?.enabled));
      setLocalStream(stream);
      setMediaError('');
      return stream;
    } catch (captureError) {
      setMediaError(captureError.message);
      setIsCameraEnabled(false);
      setIsMicrophoneEnabled(false);
      localMediaRef.current = new MediaStream();
      setLocalStream(localMediaRef.current);
      return null;
    }
  }, []);

  const produce = useCallback(async (track, appData = {}) => {
    if (!sendTransportRef.current || !track) return null;
    try {
      const isVideo = track.kind === 'video';
      const encodings = isVideo ? [
        { maxBitrate: 100000, scaleResolutionDownBy: 4 },
        { maxBitrate: 300000, scaleResolutionDownBy: 2 },
        { maxBitrate: 900000, scaleResolutionDownBy: 1 }
      ] : undefined;
      const codecOptions = isVideo ? { videoGoogleStartBitrate: 1000 } : undefined;

      const producer = await sendTransportRef.current.produce({ track, appData, encodings, codecOptions });
      if (e2eWorkerRef.current && window.RTCRtpScriptTransform) {
        producer.rtpSender.transform = new RTCRtpScriptTransform(e2eWorkerRef.current, { operation: 'encode' });
      }
      producersRef.current.set(producer.id, producer);
      return producer;
    } catch (e) {
      console.error('Error producing track:', e);
      return null;
    }
  }, []);

  const initMediasoup = useCallback(async () => {
    try {
      if (!e2eWorkerRef.current) {
        e2eWorkerRef.current = new Worker('/e2ee-worker.js');
      }
      const { key } = await emitWithAck('getE2eKey');
      if (key) {
        setE2eKeyBase64(key);
        e2eWorkerRef.current.postMessage({ type: 'setKey', key });
      }

      const { rtpCapabilities } = await emitWithAck('getRouterRtpCapabilities');
      const device = new Device();
      await device.load({ routerRtpCapabilities: rtpCapabilities });
      deviceRef.current = device;

      // Send Transport
      const { params: sendParams } = await emitWithAck('createWebRtcTransport', { direction: 'send' });
      const sendTransport = device.createSendTransport({
        ...sendParams,
        additionalSettings: { encodedInsertableStreams: true }
      });
      
      sendTransport.on('connect', async ({ dtlsParameters }, callback, errback) => {
        try {
          await emitWithAck('connectWebRtcTransport', { transportId: sendTransport.id, dtlsParameters });
          callback();
        } catch (e) {
          errback(e);
        }
      });

      sendTransport.on('produce', async ({ kind, rtpParameters, appData }, callback, errback) => {
        try {
          const { id } = await emitWithAck('produce', { transportId: sendTransport.id, kind, rtpParameters, appData });
          callback({ id });
        } catch (e) {
          errback(e);
        }
      });
      sendTransportRef.current = sendTransport;

      // Recv Transport
      const { params: recvParams } = await emitWithAck('createWebRtcTransport', { direction: 'recv' });
      const recvTransport = device.createRecvTransport({
        ...recvParams,
        additionalSettings: { encodedInsertableStreams: true }
      });

      recvTransport.on('connect', async ({ dtlsParameters }, callback, errback) => {
        try {
          await emitWithAck('connectWebRtcTransport', { transportId: recvTransport.id, dtlsParameters });
          callback();
        } catch (e) {
          errback(e);
        }
      });
      recvTransportRef.current = recvTransport;

    } catch (e) {
      setError(e.message || 'Failed to initialize Mediasoup');
    }
  }, [emitWithAck]);

  const consume = useCallback(async (producerId, peerId, kind) => {
    if (!deviceRef.current || !recvTransportRef.current) return;
    try {
      const { params } = await emitWithAck('consume', {
        producerId,
        transportId: recvTransportRef.current.id,
        rtpCapabilities: deviceRef.current.rtpCapabilities
      });
      const consumer = await recvTransportRef.current.consume({
        id: params.id,
        producerId: params.producerId,
        kind: params.kind,
        rtpParameters: params.rtpParameters,
      });

      if (e2eWorkerRef.current && window.RTCRtpScriptTransform) {
        consumer.rtpReceiver.transform = new RTCRtpScriptTransform(e2eWorkerRef.current, { operation: 'decode' });
      }

      consumersRef.current.set(consumer.id, { consumer, peerId, kind });
      
      setRemotePeers(prev => {
        const existing = prev.find(p => p.peerId === peerId);
        const stream = existing?.stream || new MediaStream();
        stream.addTrack(consumer.track);
        
        if (existing) {
          return prev.map(p => p.peerId === peerId ? { ...p, stream } : p);
        } else {
          return [...prev, { peerId, stream, participant: null, connectionState: 'connected' }];
        }
      });

      await emitWithAck('resumeConsumer', { consumerId: consumer.id });
    } catch (e) {
      console.error('Failed to consume:', e);
    }
  }, [emitWithAck]);

  useEffect(() => {
    mountedRef.current = true;
    leavingRef.current = false;
    let cancelled = false;

    const initialize = async () => {
      await acquireMedia();
      if (cancelled) return;

      setConnectionStatus('connecting');
      const socket = io(import.meta.env.VITE_SERVER_URL || window.location.origin, {
        withCredentials: true,
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      socket.on('connect', async () => {
        try {
          let result;
          if (!currentRoomRef.current) {
            result = await emitWithAck('create-room');
            currentRoomRef.current = result.roomId;
            setActiveRoomId(result.roomId);
            onRoomCreated(result.roomId);
          } else {
            result = await emitWithAck('join-room', { roomId: currentRoomRef.current });
          }
          if (result) {
            setSelf(result.participant);
          }
          hasJoinedRef.current = true;
          setConnectionStatus('connected');
          setError('');

          // Initialize SFU
          await initMediasoup();

          // Get existing producers
          const { producers: existingProducers } = await emitWithAck('getProducers');
          for (const p of existingProducers || []) {
            await consume(p.producerId, p.peerId, p.kind);
          }
          
          // Start producing
          if (cameraTrackRef.current) await produce(cameraTrackRef.current, { source: 'camera' });
          const audioTrack = localMediaRef.current.getAudioTracks()[0];
          if (audioTrack) await produce(audioTrack, { source: 'mic' });

        } catch (e) {
          setConnectionStatus('error');
          setError(e.message);
        }
      });

      socket.on('new-producer', ({ producerId, peerId, kind }) => {
        consume(producerId, peerId, kind);
      });

      socket.on('peer-left', ({ participant }) => {
        setRemotePeers(prev => prev.filter(p => p.peerId !== participant.peerId));
      });

      socket.on('session-expired', async () => {
        setConnectionStatus('reconnecting');
        try {
          await authApi.me();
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
      leavingRef.current = true;
      socketRef.current?.disconnect();
      localMediaRef.current.getTracks().forEach(t => t.stop());
      screenTrackRef.current?.stop();
      sendTransportRef.current?.close();
      recvTransportRef.current?.close();
    };
  }, [acquireMedia, initMediasoup, consume, produce, emitWithAck, onRoomCreated, onSessionExpired]);

  const toggleCamera = useCallback(() => {
    const track = cameraTrackRef.current;
    if (track) {
      track.enabled = !track.enabled;
      setIsCameraEnabled(track.enabled);
    }
  }, []);

  const toggleMicrophone = useCallback(() => {
    const track = localMediaRef.current.getAudioTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setIsMicrophoneEnabled(track.enabled);
    }
  }, []);

  const stopScreenShare = useCallback(() => {
    screenTrackRef.current?.stop();
    screenTrackRef.current = null;
    setIsScreenSharing(false);
    
    // Cleanup screen sharing producer
    for (const [id, producer] of producersRef.current.entries()) {
      if (producer.appData.source === 'screen') {
        producer.close();
        producersRef.current.delete(id);
      }
    }
  }, []);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      stopScreenShare();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = stream.getVideoTracks()[0];
      screenTrackRef.current = track;
      setIsScreenSharing(true);
      
      track.onended = () => stopScreenShare();
      
      await produce(track, { source: 'screen' });
    } catch (e) {
      if (e.name !== 'NotAllowedError') setError(e.message);
    }
  }, [isScreenSharing, produce, stopScreenShare]);

  const leaveRoom = useCallback(async () => {
    if (socketRef.current?.connected && hasJoinedRef.current) {
      await emitWithAck('leave-room');
    }
    socketRef.current?.disconnect();
  }, [emitWithAck]);

  const retryMedia = useCallback(async () => {
    // Basic retry logic
    const stream = await acquireMedia();
    if (stream) {
      const videoTrack = stream.getVideoTracks()[0];
      const audioTrack = stream.getAudioTracks()[0];
      if (videoTrack) produce(videoTrack, { source: 'camera' });
      if (audioTrack) produce(audioTrack, { source: 'mic' });
    }
  }, [acquireMedia, produce]);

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
    e2eKeyBase64,
    socket: socketRef.current,
  };
}
