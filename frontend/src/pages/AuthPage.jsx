import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { ArrowRight, Check, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Logo } from '../components/Logo.jsx';
import { useAuth } from '../hooks/useAuth.js';

const inputClass =
  'focus-ring h-12 w-full rounded-xl border border-white/10 bg-white/[0.045] px-4 text-sm text-white placeholder:text-white/25 transition-all hover:border-white/20 hover:bg-white/[0.06] focus:border-violet-400/60 focus:bg-white/[0.08] focus:shadow-[0_0_15px_rgba(139,92,246,0.15)] focus:outline-none';

export function AuthPage({ mode }) {
  const isSignup = mode === 'signup';
  const { login, signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    displayName: '',
    email: '',
    password: '',
  });

  // Parallax Setup
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const springConfig = { damping: 25, stiffness: 150 };
  const smoothX = useSpring(mouseX, springConfig);
  const smoothY = useSpring(mouseY, springConfig);

  const parallaxX1 = useTransform(smoothX, [-1000, 1000], [-30, 30]);
  const parallaxY1 = useTransform(smoothY, [-1000, 1000], [-30, 30]);
  const parallaxX2 = useTransform(smoothX, [-1000, 1000], [40, -40]);
  const parallaxY2 = useTransform(smoothY, [-1000, 1000], [40, -40]);

  useEffect(() => {
    const handleMouseMove = (e) => {
      const { innerWidth, innerHeight } = window;
      mouseX.set(e.clientX - innerWidth / 2);
      mouseY.set(e.clientY - innerHeight / 2);
    };

    const handleDeviceOrientation = (e) => {
      // e.gamma is left-to-right tilt in degrees, where right is positive
      // e.beta is front-to-back tilt in degrees, where front is positive
      if (e.gamma !== null && e.beta !== null) {
        // limit range to avoid crazy fast movement
        const gamma = Math.min(Math.max(e.gamma, -45), 45);
        const beta = Math.min(Math.max(e.beta, -45), 45);
        // Map degrees to pixel-like values
        mouseX.set(gamma * 15);
        mouseY.set(beta * 15);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('deviceorientation', handleDeviceOrientation);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('deviceorientation', handleDeviceOrientation);
    };
  }, [mouseX, mouseY]);

  const update = (event) => {
    setForm((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      if (isSignup) {
        await signup(form);
      } else {
        await login({ email: form.email, password: form.password });
      }
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (requestError) {
      if (requestError.details && Array.isArray(requestError.details)) {
        setError(requestError.details.map((issue) => issue.message).join('. '));
      } else {
        setError(requestError.message || 'Unable to continue');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="relative grid min-h-screen overflow-hidden bg-ink-950 lg:grid-cols-[1.1fr_0.9fr]">
      {/* Background Interactive Elements */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        {/* Large blur orbs */}
        <motion.div
          style={{ x: parallaxX1, y: parallaxY1 }}
          className="absolute -left-[10%] top-[10%] h-[500px] w-[500px] rounded-full bg-violet-600/20 blur-[120px]"
        />
        <motion.div
          style={{ x: parallaxX2, y: parallaxY2 }}
          className="absolute -bottom-[20%] right-[30%] h-[600px] w-[600px] rounded-full bg-cyan-500/15 blur-[150px]"
        />
        {/* Particle / Shapes */}
        <motion.div
          style={{ x: parallaxX2, y: parallaxY1 }}
          className="absolute right-[45%] top-[25%] h-32 w-32 rounded-full border border-violet-400/10 bg-gradient-to-br from-violet-400/5 to-transparent blur-[2px]"
        />
        <motion.div
          style={{ x: parallaxX1, y: parallaxY2 }}
          className="absolute bottom-[20%] left-[20%] h-24 w-24 rotate-45 rounded-2xl border border-cyan-400/10 bg-gradient-to-br from-cyan-400/5 to-transparent blur-[1px]"
        />
      </div>

      <section className="relative z-10 hidden min-h-screen flex-col justify-between p-12 lg:flex lg:p-16 xl:p-24">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
        >
          <Logo size="large" glow={true} />
        </motion.div>

        <div className="relative max-w-xl">
          <motion.div
            className="mb-8 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/[0.08] px-4 py-2 text-sm font-medium text-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.15)]"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.2, duration: 0.5, ease: 'backOut' }}
          >
            <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
            Secure peer-to-peer meetings
          </motion.div>

          <motion.h1
            className="max-w-lg bg-gradient-to-br from-white via-white/95 to-white/60 bg-clip-text text-[3.5rem] font-bold leading-[1.05] tracking-[-0.04em] text-transparent xl:text-[4rem]"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.8, ease: 'easeOut' }}
          >
            A calmer place for your team to think out loud.
          </motion.h1>

          <motion.p
            className="mt-6 max-w-md text-lg leading-relaxed text-white/60"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.8, ease: 'easeOut' }}
          >
            Crisp video, focused controls, and collaboration tools that stay out
            of your way until you need them.
          </motion.p>
        </div>

        <motion.div
          className="flex gap-8 text-sm font-medium text-white/40"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.6, duration: 1 }}
        >
          {['Encrypted media', 'Up to 4 peers', 'No tracking'].map((item, index) => (
            <motion.span
              key={item}
              className="flex items-center gap-2.5"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.6 + index * 0.1 }}
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-500/10 text-violet-400">
                <Check size={12} strokeWidth={3} />
              </span>
              {item}
            </motion.span>
          ))}
        </motion.div>
      </section>

      <section className="relative z-10 flex min-h-screen items-center justify-center px-5 py-10 sm:px-10">
        <motion.div
          className="w-full max-w-[440px] rounded-3xl border border-white/[0.08] bg-white/[0.02] p-8 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-2xl ring-1 ring-white/[0.03] sm:p-10"
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="mb-10 flex justify-center lg:hidden">
            <Logo size="large" glow={true} />
          </div>
          <div className="mb-8">
            <motion.div
              className="mb-6 grid h-12 w-12 place-items-center rounded-2xl border border-violet-400/20 bg-violet-400/[0.08] text-violet-300 shadow-[0_0_15px_rgba(139,92,246,0.15)]"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.4, type: 'spring', stiffness: 200, damping: 15 }}
            >
              <LockKeyhole size={22} />
            </motion.div>
            <h2 className="text-3xl font-bold tracking-tight text-white">
              {isSignup ? 'Create workspace' : 'Welcome back'}
            </h2>
            <p className="mt-2.5 text-[15px] leading-relaxed text-white/50">
              {isSignup
                ? 'Set up your account and start a room in seconds.'
                : 'Sign in to start or rejoin a conversation.'}
            </p>
          </div>

          <form onSubmit={submit} className="space-y-5">
            {isSignup && (
              <motion.label
                className="block"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.5 }}
              >
                <span className="mb-2 block text-[13px] font-medium text-white/70">
                  Display name
                </span>
                <input
                  className={inputClass}
                  name="displayName"
                  value={form.displayName}
                  onChange={update}
                  minLength={2}
                  maxLength={60}
                  autoComplete="name"
                  placeholder="How others will see you"
                  required
                />
              </motion.label>
            )}
            <motion.label
              className="block"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.6 }}
            >
              <span className="mb-2 block text-[13px] font-medium text-white/70">
                Email address
              </span>
              <input
                className={inputClass}
                name="email"
                value={form.email}
                onChange={update}
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                required
              />
            </motion.label>
            <motion.label
              className="block"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.7 }}
            >
              <span className="mb-2 block text-[13px] font-medium text-white/70">
                Password
              </span>
              <div className="relative">
                <input
                  className={`${inputClass} pr-12`}
                  name="password"
                  value={form.password}
                  onChange={update}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  minLength={isSignup ? 12 : 1}
                  maxLength={128}
                  placeholder={isSignup ? '12+ characters' : 'Your password'}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="focus-ring absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-2 text-white/40 transition-colors hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {isSignup && (
                <p className="mt-2 text-[11px] leading-relaxed text-white/40">
                  Must be at least 12 characters, and contain at least one uppercase letter, one lowercase letter, and one number.
                </p>
              )}
            </motion.label>

            {error && (
              <motion.p
                role="alert"
                className="rounded-xl border border-red-400/20 bg-red-400/[0.08] px-4 py-3 text-[13px] font-medium text-red-300 backdrop-blur-md"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
              >
                {error}
              </motion.p>
            )}

            <motion.button
              type="submit"
              disabled={submitting}
              className="focus-ring mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-white text-[15px] font-semibold text-ink-950 shadow-[0_0_20px_rgba(255,255,255,0.15)] transition-all hover:bg-white/90 hover:shadow-[0_0_25px_rgba(255,255,255,0.25)] disabled:opacity-50"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.8 }}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
            >
              {submitting ? 'Securing session...' : isSignup ? 'Create account' : 'Sign in'}
              {!submitting && <ArrowRight size={18} strokeWidth={2.5} />}
            </motion.button>
          </form>

          <motion.p
            className="mt-8 text-center text-[13px] font-medium text-white/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.9 }}
          >
            {isSignup ? 'Already have an account?' : 'New to Vela?'}{' '}
            <Link
              className="focus-ring rounded px-1 py-0.5 text-white transition-colors hover:text-violet-300"
              to={isSignup ? '/login' : '/signup'}
            >
              {isSignup ? 'Sign in' : 'Create an account'}
            </Link>
          </motion.p>
        </motion.div>
      </section>
    </main>
  );
}
