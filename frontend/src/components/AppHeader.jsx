import { LogOut } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '../hooks/useAuth.js';
import { Logo } from './Logo.jsx';

export function AppHeader() {
  const { user, logout } = useAuth();
  const initial = user?.displayName?.charAt(0).toUpperCase() || 'U';

  return (
    <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-6 sm:px-8">
      <Logo />
      <div className="flex items-center gap-3">
        <div className="hidden text-right sm:block">
          <p className="text-sm font-medium text-white">{user.displayName}</p>
          <p className="text-xs text-white/40">{user.email}</p>
        </div>
        <div className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-sm font-semibold">
          {initial}
        </div>
        <motion.button
          type="button"
          onClick={logout}
          className="focus-ring grid h-10 w-10 place-items-center rounded-full text-white/45 transition-colors hover:bg-white/[0.06] hover:text-white"
          aria-label="Sign out"
          title="Sign out"
          whileTap={{ scale: 0.92 }}
        >
          <LogOut size={17} />
        </motion.button>
      </div>
    </header>
  );
}
