import { motion } from 'framer-motion';
import { MicOff, MonitorUp, Signal, VideoOff } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { clsx } from 'clsx';

function initials(name = 'Guest') {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

export function VideoTile({
  stream,
  participant,
  muted = false,
  isLocal = false,
  cameraEnabled = true,
  microphoneEnabled = true,
  screenSharing = false,
  connectionState = 'connected',
}) {
  const videoRef = useRef(null);
  const hasVideo = Boolean(stream?.getVideoTracks().some((track) => track.readyState === 'live'));
  const name = participant?.displayName || (isLocal ? 'You' : 'Guest');

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    video.play().catch(() => {});
    return () => {
      video.srcObject = null;
    };
  }, [stream]);

  return (
    <motion.article
      layout
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      className={clsx(
        'group relative min-h-0 overflow-hidden rounded-[22px] border bg-ink-850 shadow-2xl',
        screenSharing ? 'border-cyan-400/45' : 'border-white/[0.08]',
      )}
    >
      {hasVideo && (cameraEnabled || screenSharing) ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted}
          className={clsx(
            'h-full min-h-[220px] w-full bg-black transition-opacity duration-300',
            screenSharing ? 'object-contain' : 'object-cover',
            isLocal && !screenSharing && '-scale-x-100',
            connectionState === 'disconnected' && 'opacity-30',
          )}
        />
      ) : (
        <div className="grid h-full min-h-[220px] place-items-center bg-[radial-gradient(circle_at_50%_30%,rgba(128,109,255,0.13),transparent_55%)]">
          <div className="grid h-20 w-20 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-xl font-semibold text-white/80">
            {initials(name)}
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/75 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium text-white">
            {name}
            {isLocal && <span className="text-xs font-normal text-white/45">(You)</span>}
          </p>
          {screenSharing && (
            <p className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-cyan-400">
              <MonitorUp size={12} />
              Presenting
            </p>
          )}
          {connectionState === 'disconnected' && (
            <p className="mt-1 text-[11px] text-amber-300">Reconnecting...</p>
          )}
        </div>
        <div className="flex gap-1.5">
          {!microphoneEnabled && (
            <span className="grid h-7 w-7 place-items-center rounded-full bg-red-500/85 text-white">
              <MicOff size={13} />
            </span>
          )}
          {!cameraEnabled && !screenSharing && (
            <span className="grid h-7 w-7 place-items-center rounded-full bg-black/55 text-white/75 backdrop-blur">
              <VideoOff size={13} />
            </span>
          )}
          {!isLocal && connectionState === 'connected' && (
            <span className="grid h-7 w-7 place-items-center rounded-full bg-black/45 text-cyan-400 backdrop-blur">
              <Signal size={13} />
            </span>
          )}
        </div>
      </div>
    </motion.article>
  );
}
