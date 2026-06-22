import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  Clock3,
  Keyboard,
  Plus,
  ShieldCheck,
  Video,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader.jsx';
import { useAuth } from '../hooks/useAuth.js';

const cardMotion = {
  hidden: { opacity: 0, y: 18 },
  visible: (delay = 0) => ({
    opacity: 1,
    y: 0,
    transition: { delay, duration: 0.45, ease: [0.22, 1, 0.36, 1] },
  }),
};

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [roomCode, setRoomCode] = useState('');
  const [error, setError] = useState('');

  const joinRoom = (event) => {
    event.preventDefault();
    const normalized = roomCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{8}$/.test(normalized)) {
      setError('Enter the 8-character room code');
      return;
    }
    navigate(`/room/${normalized}`);
  };

  return (
    <main className="min-h-screen">
      <AppHeader />
      <div className="mx-auto w-full max-w-7xl px-5 pb-16 pt-10 sm:px-8 sm:pt-16">
        <motion.div
          variants={cardMotion}
          initial="hidden"
          animate="visible"
          className="mb-12 flex flex-col justify-between gap-6 md:flex-row md:items-end"
        >
          <div>
            <p className="mb-3 text-xs font-medium uppercase tracking-[0.22em] text-violet-400">
              Your workspace
            </p>
            <h1 className="max-w-2xl text-4xl font-semibold tracking-[-0.045em] text-white sm:text-6xl">
              Good to see you, {user.displayName.split(' ')[0]}.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-7 text-white/40">
              Start a focused room or join your team with a code. Your camera
              stays off until the room asks for permission.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/35">
            <span className="h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_12px_rgba(101,230,223,0.7)]" />
            Signaling service ready
          </div>
        </motion.div>

        <div className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
          <motion.button
            type="button"
            variants={cardMotion}
            custom={0.08}
            initial="hidden"
            animate="visible"
            onClick={() => navigate('/room/new')}
            className="focus-ring group relative min-h-[330px] overflow-hidden rounded-[28px] border border-white/10 bg-gradient-to-br from-violet-500 to-[#5f4ed8] p-7 text-left shadow-[0_30px_90px_rgba(68,52,181,0.2)] sm:p-10"
            whileHover={{ y: -4 }}
            whileTap={{ scale: 0.992 }}
          >
            <div className="relative z-10 flex h-full flex-col justify-between">
              <div className="flex items-start justify-between">
                <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/15 text-white backdrop-blur">
                  <Video size={25} />
                </div>
                <ArrowUpRight
                  className="text-white/60 transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1"
                  size={24}
                />
              </div>
              <div className="mt-24">
                <p className="mb-2 text-sm font-medium text-white/65">Instant room</p>
                <h2 className="text-3xl font-semibold tracking-[-0.035em] text-white">
                  Start a new meeting
                </h2>
                <p className="mt-3 max-w-md text-sm leading-6 text-white/65">
                  Create a secure room and share the generated code with up to
                  three teammates.
                </p>
              </div>
            </div>
            <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full border-[50px] border-white/[0.06]" />
            <div className="absolute -bottom-32 right-20 h-72 w-72 rounded-full bg-cyan-400/15 blur-3xl" />
          </motion.button>

          <motion.section
            variants={cardMotion}
            custom={0.14}
            initial="hidden"
            animate="visible"
            className="glass flex min-h-[330px] flex-col rounded-[28px] p-7 sm:p-9"
          >
            <div className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.05] text-cyan-400">
              <Keyboard size={21} />
            </div>
            <div className="mt-auto">
              <p className="mb-2 text-sm font-medium text-white/45">Have a code?</p>
              <h2 className="text-2xl font-semibold tracking-[-0.03em]">
                Join a room
              </h2>
              <form onSubmit={joinRoom} className="mt-6">
                <div className="flex gap-2">
                  <input
                    value={roomCode}
                    onChange={(event) => {
                      setRoomCode(event.target.value.toUpperCase());
                      setError('');
                    }}
                    className="focus-ring h-12 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-4 font-mono text-sm uppercase tracking-[0.12em] text-white placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-white/25 focus:border-violet-400/60 focus:outline-none"
                    maxLength={8}
                    placeholder="Room code"
                    aria-label="Room code"
                  />
                  <motion.button
                    type="submit"
                    className="focus-ring grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white text-ink-950"
                    whileTap={{ scale: 0.92 }}
                    aria-label="Join room"
                  >
                    <ArrowUpRight size={19} />
                  </motion.button>
                </div>
                <p className={`mt-2 min-h-5 text-xs ${error ? 'text-red-300' : 'text-white/25'}`}>
                  {error || 'Codes are case-insensitive'}
                </p>
              </form>
            </div>
          </motion.section>
        </div>

        <motion.div
          variants={cardMotion}
          custom={0.2}
          initial="hidden"
          animate="visible"
          className="mt-5 grid gap-4 sm:grid-cols-3"
        >
          {[
            [ShieldCheck, 'Private by design', 'Media travels directly between peers.'],
            [Plus, 'Room for four', 'A focused mesh for small team sessions.'],
            [Clock3, 'Fast setup', 'Move from dashboard to conversation quickly.'],
          ].map(([Icon, title, text]) => (
            <div key={title} className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-5">
              <Icon size={17} className="mb-4 text-white/45" />
              <p className="text-sm font-medium text-white/80">{title}</p>
              <p className="mt-1 text-xs leading-5 text-white/30">{text}</p>
            </div>
          ))}
        </motion.div>
      </div>
    </main>
  );
}
