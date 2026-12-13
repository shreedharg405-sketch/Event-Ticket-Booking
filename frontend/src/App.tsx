import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { AuthForm } from './components/AuthForm';
import { Navbar, type ActiveTab } from './components/Navbar';
import { ToastContainer } from './components/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminBookingsPage } from './pages/AdminBookingsPage';
import { EventsDashboard } from './pages/EventsDashboard';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { MyTicketsPage } from './pages/MyTicketsPage';
import { ValidatorPage } from './pages/ValidatorPage';
import type { ToastMessage } from './types';
import { CinematicIntro } from './components/CinematicIntro';
import { useBackNavigation } from './hooks/useBackNavigation';

const AppShell: React.FC = () => {
  const { token, user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    user?.role === 'validator' ? 'validator' : 'events'
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    if (user?.role === 'validator') {
      setActiveTab('validator');
    } else if (user && activeTab === 'validator' && user.role !== 'admin') {
      setActiveTab('events');
    }
  }, [user, activeTab]);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showFullScreenValidator =
    Boolean(token) && (user?.role === 'validator' || activeTab === 'validator');

  useBackNavigation(
    Boolean(token) && user?.role !== 'validator' && activeTab !== 'events',
    () => setActiveTab('events')
  );

  return (
    <>
      {!token ? (
        <AuthForm onNotify={notify} />
      ) : showFullScreenValidator ? (
        <ValidatorPage
          onNotify={notify}
          onExit={
            user?.role === 'validator'
              ? logout
              : () => setActiveTab('events')
          }
        />
      ) : (
        <div className="min-h-screen overflow-x-hidden bg-white text-stone-900">
          <Navbar activeTab={activeTab} onChangeTab={setActiveTab} />
          <main className="mx-auto max-w-7xl px-3.5 py-5 sm:px-6 sm:py-8 lg:px-8">
            {activeTab === 'events' && (
              <EventsDashboard
                onNotify={notify}
                onNavigateTickets={() => setActiveTab('tickets')}
              />
            )}
            {activeTab === 'bookings' && <MyBookingsPage onNotify={notify} />}
            {activeTab === 'tickets' && <MyTicketsPage onNotify={notify} />}
            {activeTab === 'admin' && (
              <AdminBookingsPage
                onNotify={notify}
                onOpenValidator={() => setActiveTab('validator')}
              />
            )}
          </main>
        </div>
      )}
      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
};

export function App() {
  const [showIntro, setShowIntro] = useState(true);

  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
  }, []);

  return (
    <AuthProvider>
      <AppShell />
      <AnimatePresence>
        {showIntro && <CinematicIntro onComplete={handleIntroComplete} />}
      </AnimatePresence>
    </AuthProvider>
  );
}

export default App;
