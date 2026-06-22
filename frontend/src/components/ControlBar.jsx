import { AnimatePresence, motion } from 'framer-motion';
import {
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Video,
  VideoOff,
} from 'lucide-react';
import { clsx } from 'clsx';

function ControlButton({ label, active = true, danger = false, onClick, children }) {
  return (
    <div className="group relative">
      <motion.button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-pressed={!danger ? active : undefined}
        className={clsx(
          'focus-ring grid h-12 w-12 place-items-center rounded-full border transition-colors sm:h-13 sm:w-13',
          danger
            ? 'border-red-400/20 bg-red-500 text-white hover:bg-red-400'
            : active
              ? 'border-white/10 bg-white/[0.08] text-white hover:bg-white/[0.13]'
              : 'border-red-400/20 bg-red-400/12 text-red-300 hover:bg-red-400/20',
        )}
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.9 }}
      >
        {children}
      </motion.button>
      <span className="pointer-events-none absolute -top-10 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/10 bg-ink-800 px-2.5 py-1.5 text-[11px] text-white/75 opacity-0 shadow-xl transition-opacity group-hover:opacity-100 sm:block">
        {label}
      </span>
    </div>
  );
}

export function ControlBar({
  cameraEnabled,
  microphoneEnabled,
  screenSharing,
  onToggleCamera,
  onToggleMicrophone,
  onToggleScreenShare,
  onLeave,
}) {
  return (
    <motion.div
      className="glass flex items-center gap-2 rounded-full p-2 shadow-[0_16px_60px_rgba(0,0,0,0.4)] sm:gap-3"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2, duration: 0.4 }}
    >
      <ControlButton
        label={microphoneEnabled ? 'Mute microphone' : 'Unmute microphone'}
        active={microphoneEnabled}
        onClick={onToggleMicrophone}
      >
        {microphoneEnabled ? <Mic size={19} /> : <MicOff size={19} />}
      </ControlButton>
      <ControlButton
        label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
        active={cameraEnabled}
        onClick={onToggleCamera}
      >
        {cameraEnabled ? <Video size={19} /> : <VideoOff size={19} />}
      </ControlButton>
      <ControlButton
        label={screenSharing ? 'Stop presenting' : 'Present your screen'}
        active={screenSharing}
        onClick={onToggleScreenShare}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={screenSharing ? 'active' : 'idle'}
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.7, opacity: 0 }}
          >
            <MonitorUp size={19} />
          </motion.span>
        </AnimatePresence>
      </ControlButton>
      <div className="mx-1 h-7 w-px bg-white/10" />
      <ControlButton label="Leave meeting" danger onClick={onLeave}>
        <PhoneOff size={19} />
      </ControlButton>
    </motion.div>
  );
}

