import React, { useCallback, useState } from 'react';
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

const AppShell: React.FC = () => {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('events');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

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

  return (
    <>
      {!token ? (
        <AuthForm onNotify={notify} />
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
            {activeTab === 'validator' && <ValidatorPage onNotify={notify} />}
            {activeTab === 'admin' && <AdminBookingsPage onNotify={notify} />}
          </main>
        </div>
      )}
      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
};

export function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}

export default App;
