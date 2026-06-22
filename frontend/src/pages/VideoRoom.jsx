import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Copy,
  LoaderCircle,
  Lock,
  RotateCcw,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ControlBar } from '../components/ControlBar.jsx';
import { Logo } from '../components/Logo.jsx';
import { VideoTile } from '../components/VideoTile.jsx';
import { VideoGrid } from '../components/VideoGrid.jsx';
import { ParticipantSelector } from '../components/ParticipantSelector.jsx';
import { useWebRTC as useWebRTCBackup } from '../hooks/useWebRTC.js';
import { useMediasoup as useWebRTC } from '../hooks/useMediasoup.js';
import { useAuth } from '../hooks/useAuth.js';
import { Chat } from '../components/Chat.jsx';
import { Whiteboard } from '../components/Whiteboard.jsx';
import { getCryptoKey } from '../lib/e2eeData.js';

export function VideoRoom() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [copied, setCopied] = useState(false);
  const [cryptoKey, setCryptoKey] = useState(null);
  const [showTools, setShowTools] = useState(false);
  const [targetType, setTargetType] = useState('all');
  const [targetUserIds, setTargetUserIds] = useState([]);

  const onRoomCreated = useCallback(
    (createdRoomId) => {
      navigate(`/room/${createdRoomId}`, { replace: true });
    },
    [navigate],
  );
  const onSessionExpired = useCallback(async () => {
    await logout();
    navigate('/login', { replace: true });
  }, [logout, navigate]);

  const meeting = useWebRTC({
    requestedRoomId: roomId,
    onRoomCreated,
    onSessionExpired,
  });

  useEffect(() => {
    const leaveOnClose = () => {
      // Socket.io closes immediately; the server's disconnect grace handles cleanup.
    };
    window.addEventListener('beforeunload', leaveOnClose);
    return () => window.removeEventListener('beforeunload', leaveOnClose);
  }, []);

  useEffect(() => {
    if (meeting.e2eKeyBase64) {
      getCryptoKey(meeting.e2eKeyBase64).then(setCryptoKey);
    }
  }, [meeting.e2eKeyBase64]);

  const leave = async () => {
    await meeting.leaveRoom();
    navigate('/', { replace: true });
  };

  const copyCode = async () => {
    if (!meeting.activeRoomId) return;
    await navigator.clipboard.writeText(meeting.activeRoomId);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1_500);
  };

  const localParticipant = useMemo(
    () => meeting.self || { displayName: user.displayName, userId: user._id },
    [meeting.self, user],
  );
  
  const localPeerId = meeting.self?.peerId;
  const isSyncHost = localPeerId && meeting.remotePeers.every(p => p.peerId > localPeerId);
  const tileCount = Math.min(4, 1 + meeting.remotePeers.length);

  return (
    <main className="flex h-[100dvh] min-h-[620px] flex-col overflow-hidden bg-ink-950">
      <header className="relative z-20 flex h-18 shrink-0 items-center justify-between border-b border-white/[0.06] px-4 sm:px-6">
        <Logo compact />
        <button
          type="button"
          onClick={copyCode}
          disabled={!meeting.activeRoomId}
          className="focus-ring flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.035] px-3 py-2 text-xs text-white/55 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-40"
        >
          <Lock size={12} className="text-cyan-400" />
          <span className="hidden sm:inline">Room</span>
          <span className="font-mono tracking-[0.1em] text-white/80">
            {meeting.activeRoomId || 'CREATING'}
          </span>
          {copied ? <Check size={13} className="text-cyan-400" /> : <Copy size={13} />}
        </button>
        <div className="flex items-center gap-2 text-xs text-white/40">
          <Users size={14} />
          <span>{tileCount} / 4</span>
        </div>
      </header>

      <section className="relative min-h-0 flex-1 p-3 pb-24 sm:p-5 sm:pb-28">
        <AnimatePresence>
          {meeting.connectionStatus !== 'connected' && (
            <motion.div
              className="pointer-events-none absolute left-1/2 top-5 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-ink-800/90 px-4 py-2 text-xs text-white/65 shadow-xl backdrop-blur"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
            >
              <LoaderCircle size={13} className="animate-spin text-violet-400" />
              {meeting.connectionStatus === 'reconnecting'
                ? 'Restoring connection'
                : meeting.connectionStatus === 'error'
                  ? 'Connection needs attention'
                  : 'Preparing your meeting'}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex h-full gap-4 max-w-[1800px] mx-auto">
          <VideoGrid
            localStream={meeting.localStream}
            localParticipant={localParticipant}
            meeting={meeting}
            showTools={showTools}
          />
          
          <AnimatePresence>
            {showTools && (
              <motion.div 
                initial={{ opacity: 0, x: 50, width: 0 }}
                animate={{ opacity: 1, x: 0, width: '50%' }}
                exit={{ opacity: 0, x: 50, width: 0 }}
                className="flex gap-4 h-[calc(100%-80px)] flex-col sm:flex-row"
              >
                <div className="flex-1 flex flex-col gap-4">
                  <ParticipantSelector 
                    participants={meeting.remotePeers}
                    targetType={targetType}
                    setTargetType={setTargetType}
                    targetUserIds={targetUserIds}
                    setTargetUserIds={setTargetUserIds}
                  />
                  <Chat roomId={meeting.activeRoomId} cryptoKey={cryptoKey} peerId={localParticipant.userId} socket={meeting.socket} targetType={targetType} targetUserIds={targetUserIds} isSyncHost={isSyncHost} />
                </div>
                <div className="flex-[2]">
                  <Whiteboard roomId={meeting.activeRoomId} cryptoKey={cryptoKey} socket={meeting.socket} targetType={targetType} targetUserIds={targetUserIds} isSyncHost={isSyncHost} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {(meeting.mediaError || meeting.error) && (
            <motion.div
              className="absolute bottom-28 left-1/2 z-30 flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-amber-300/15 bg-amber-300/[0.08] px-4 py-3 text-xs text-amber-100 shadow-2xl backdrop-blur sm:bottom-30"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
            >
              <span>{meeting.mediaError || meeting.error}</span>
              {meeting.mediaError && (
                <button
                  type="button"
                  onClick={meeting.retryMedia}
                  className="focus-ring flex shrink-0 items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 font-medium text-white hover:bg-white/15"
                >
                  <RotateCcw size={12} />
                  Retry
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-40 flex justify-center px-3">
        <div className="pointer-events-auto">
          <ControlBar
            cameraEnabled={meeting.isCameraEnabled}
            microphoneEnabled={meeting.isMicrophoneEnabled}
            screenSharing={meeting.isScreenSharing}
            onToggleCamera={meeting.toggleCamera}
            onToggleMicrophone={meeting.toggleMicrophone}
            onToggleScreenShare={meeting.toggleScreenShare}
            onLeave={leave}
          />
          <button
            onClick={() => setShowTools(!showTools)}
            className="absolute -top-12 right-0 bg-gray-800 text-white px-4 py-2 rounded-lg text-sm border border-gray-700 shadow-xl hover:bg-gray-700 transition"
          >
            {showTools ? 'Hide Tools' : 'Show E2E Tools'}
          </button>
        </div>
      </div>
    </main>
  );
}
