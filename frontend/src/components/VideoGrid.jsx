import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { VideoTile } from './VideoTile.jsx';

export function VideoGrid({ localStream, localParticipant, meeting, showTools }) {
  const [pinnedPeerId, setPinnedPeerId] = useState(null);
  const peers = meeting.remotePeers;
  const tileCount = 1 + peers.length;
  
  // Exceeding 6 peers triggers Active Speaker layout, OR if someone is pinned
  const isActiveSpeakerLayout = tileCount > 6 || pinnedPeerId !== null;

  const activePeer = useMemo(() => {
    if (pinnedPeerId) {
      if (pinnedPeerId === 'local') return { peerId: 'local', stream: localStream, participant: localParticipant, isLocal: true };
      return peers.find(p => p.peerId === pinnedPeerId) || peers[0];
    }
    return peers[0]; 
  }, [peers, pinnedPeerId, localStream, localParticipant]);

  const stripPeers = peers.filter(p => p.peerId !== activePeer?.peerId);
  const isLocalActive = activePeer?.isLocal;

  if (!isActiveSpeakerLayout) {
    return (
      <motion.div
        layout
        data-count={tileCount}
        className={`video-grid grid gap-3 sm:gap-4 transition-all duration-300 ${showTools ? 'w-1/2' : 'w-full'}`}
      >
        <div onClick={() => setPinnedPeerId('local')} className="cursor-pointer h-full w-full">
          <VideoTile
            key="local"
            stream={localStream}
            participant={localParticipant}
            muted
            isLocal
            cameraEnabled={meeting.isCameraEnabled}
            microphoneEnabled={meeting.isMicrophoneEnabled}
            screenSharing={meeting.isScreenSharing}
          />
        </div>
        <AnimatePresence mode="popLayout">
          {peers.map((peer) => (
            <div key={peer.peerId} onClick={() => setPinnedPeerId(peer.peerId)} className="cursor-pointer h-full w-full">
              <VideoTile
                stream={peer.stream}
                participant={peer.participant}
                connectionState={peer.connectionState}
                cameraEnabled={peer.participant?.mediaState?.camera ?? true}
                microphoneEnabled={peer.participant?.mediaState?.microphone ?? true}
                screenSharing={peer.participant?.mediaState?.screenSharing ?? false}
              />
            </div>
          ))}
        </AnimatePresence>
      </motion.div>
    );
  }

  // Active Speaker Layout
  return (
    <div className={`flex flex-col gap-3 transition-all duration-300 ${showTools ? 'w-1/2' : 'w-full'} h-full`}>
      <div className="flex-1 relative min-h-0 bg-ink-950/50 rounded-2xl overflow-hidden border border-white/[0.05]">
        {activePeer ? (
          <VideoTile
            key={activePeer.peerId || 'local'}
            stream={activePeer.stream}
            participant={activePeer.participant}
            connectionState={activePeer.connectionState}
            cameraEnabled={activePeer.isLocal ? meeting.isCameraEnabled : (activePeer.participant?.mediaState?.camera ?? true)}
            microphoneEnabled={activePeer.isLocal ? meeting.isMicrophoneEnabled : (activePeer.participant?.mediaState?.microphone ?? true)}
            screenSharing={activePeer.isLocal ? meeting.isScreenSharing : (activePeer.participant?.mediaState?.screenSharing ?? false)}
            muted={activePeer.isLocal}
            isLocal={activePeer.isLocal}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-white/30">Waiting for others...</div>
        )}
      </div>

      <div className="h-32 shrink-0 overflow-x-auto flex gap-3 pb-2" style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,0.2) transparent' }}>
        {!isLocalActive && (
          <div className="w-48 shrink-0 relative cursor-pointer" onClick={() => setPinnedPeerId('local')}>
            <VideoTile
              key="local"
              stream={localStream}
              participant={localParticipant}
              muted
              isLocal
              cameraEnabled={meeting.isCameraEnabled}
              microphoneEnabled={meeting.isMicrophoneEnabled}
              screenSharing={meeting.isScreenSharing}
            />
          </div>
        )}
        <AnimatePresence>
          {stripPeers.map((peer) => (
            <motion.div 
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: '12rem' }}
              exit={{ opacity: 0, width: 0 }}
              key={peer.peerId} 
              onClick={() => setPinnedPeerId(peer.peerId)} 
              className="shrink-0 relative cursor-pointer"
            >
              <VideoTile
                stream={peer.stream}
                participant={peer.participant}
                connectionState={peer.connectionState}
                cameraEnabled={peer.participant?.mediaState?.camera ?? true}
                microphoneEnabled={peer.participant?.mediaState?.microphone ?? true}
                screenSharing={peer.participant?.mediaState?.screenSharing ?? false}
              />
            </motion.div>
          ))}
        </AnimatePresence>
        
        {isActiveSpeakerLayout && pinnedPeerId && (
          <button 
            onClick={() => setPinnedPeerId(null)}
            className="w-12 h-full shrink-0 flex items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.02] text-white/50 hover:bg-white/[0.05] hover:text-white transition-colors"
          >
            Unpin
          </button>
        )}
      </div>
    </div>
  );
}
