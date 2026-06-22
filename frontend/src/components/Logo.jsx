import { motion } from 'framer-motion';

export function Logo({ compact = false, size = 'normal', glow = false }) {
  const isLarge = size === 'large';
  const boxClass = isLarge ? 'h-16 w-16 rounded-2xl' : 'h-9 w-9 rounded-xl';
  const dotClass = isLarge ? 'h-4 w-4' : 'h-2.5 w-2.5';
  
  const titleClass = isLarge ? 'text-[32px]' : 'text-[15px]';
  const subtitleClass = isLarge ? 'text-xs tracking-[0.25em]' : 'text-[10px] tracking-[0.2em]';

  return (
    <div className={`flex items-center ${isLarge ? 'gap-5' : 'gap-3'}`}>
      <motion.div
        className={`relative grid ${boxClass} place-items-center bg-white text-ink-950 ${
          glow ? 'shadow-[0_0_50px_rgba(255,255,255,0.3)]' : 'shadow-[0_0_30px_rgba(157,140,255,0.2)]'
        }`}
        whileHover={{ rotate: -5, scale: 1.06 }}
      >
        <span className={`absolute ${dotClass} ${isLarge ? '-translate-x-1.5' : '-translate-x-1'} rounded-full bg-violet-500`} />
        <span className={`absolute ${dotClass} ${isLarge ? 'translate-x-1.5' : 'translate-x-1'} rounded-full bg-cyan-400 mix-blend-multiply`} />
      </motion.div>
      {!compact && (
        <div>
          <p className={`${titleClass} font-semibold tracking-[-0.02em] text-white`}>
            Vela
          </p>
          <p className={`${subtitleClass} font-medium uppercase text-white/40`}>
            Work together
          </p>
        </div>
      )}
    </div>
  );
}

