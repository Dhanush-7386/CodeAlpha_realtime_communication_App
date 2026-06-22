import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ProtectedRoute, PublicOnlyRoute } from './components/RouteGuards.jsx';
import { useAuth } from './hooks/useAuth.js';
import { AuthPage } from './pages/AuthPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { VideoRoom } from './pages/VideoRoom.jsx';

function PageTransition({ children }) {
  return (
    <motion.div
      className="min-h-screen"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export default function App() {
  const location = useLocation();
  const { status } = useAuth();

  if (status === 'loading') {
    return (
      <main className="app-background grid min-h-screen place-items-center">
        <div className="flex items-center gap-3 text-sm text-white/55">
          <span className="h-2 w-2 animate-pulse rounded-full bg-violet-400" />
          Preparing your workspace
        </div>
      </main>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-background relative min-h-screen overflow-hidden">
        <div className="noise-overlay fixed inset-0 z-50" />
        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname}>
            <Route
              path="/login"
              element={
                <PublicOnlyRoute>
                  <PageTransition>
                    <AuthPage mode="login" />
                  </PageTransition>
                </PublicOnlyRoute>
              }
            />
            <Route
              path="/signup"
              element={
                <PublicOnlyRoute>
                  <PageTransition>
                    <AuthPage mode="signup" />
                  </PageTransition>
                </PublicOnlyRoute>
              }
            />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <PageTransition>
                    <DashboardPage />
                  </PageTransition>
                </ProtectedRoute>
              }
            />
            <Route
              path="/room/:roomId"
              element={
                <ProtectedRoute>
                  <VideoRoom />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
