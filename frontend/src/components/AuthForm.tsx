import React, { useState } from 'react';
import { Lock, Mail, Sparkles, Ticket, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

interface AuthFormProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const AuthForm: React.FC<AuthFormProps> = ({ onNotify }) => {
  const { setSession } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({ name, email, password });

      setSession(result.token, result.user);
      onNotify(
        'success',
        mode === 'login'
          ? `Welcome back, ${result.user.name}!`
          : `Account created! Welcome, ${result.user.name}!`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (role: 'user' | 'admin' | 'validator') => {
    setMode('login');
    setError(null);
    if (role === 'admin') {
      setEmail('admin@eventtb.com');
      setPassword('Admin@123');
    } else if (role === 'validator') {
      setEmail('validator@eventtb.com');
      setPassword('Validator@123');
    } else {
      setEmail('user@eventtb.com');
      setPassword('User@123');
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-white px-4 py-12">
      <div className="pointer-events-none absolute -left-36 -top-36 h-96 w-96 rounded-full bg-[#D4AF37]/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-36 -right-36 h-96 w-96 rounded-full bg-[#7B1E2B]/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#D4AF37]/50 bg-white p-8 shadow-2xl shadow-stone-200/80">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-[#D4AF37]/75 bg-gradient-to-br from-[#7B1E2B] to-[#521019] shadow-lg shadow-[#7B1E2B]/25">
            <Ticket className="h-7 w-7 text-[#F3D88C]" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#4A0E17]">
            EventPulse
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            Book concerts, conferences, sports &amp; theatre in seconds
          </p>
        </div>

        <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-[#D4AF37]/40 bg-stone-50 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'login'
                ? 'bg-[#7B1E2B] text-white shadow'
                : 'text-stone-600 hover:text-[#7B1E2B]'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'register'
                ? 'bg-[#7B1E2B] text-white shadow'
                : 'text-stone-600 hover:text-[#7B1E2B]'
            }`}
          >
            Register
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-[#7B1E2B]/30 bg-[#7B1E2B]/10 px-4 py-3 text-sm font-medium text-[#7B1E2B]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-stone-500">
                Full Name
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#B8860B]" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Morgan"
                  className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-10 pr-4 text-sm text-stone-900 placeholder-stone-400 focus:border-[#7B1E2B] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/30"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-stone-500">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#B8860B]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-10 pr-4 text-sm text-stone-900 placeholder-stone-400 focus:border-[#7B1E2B] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/30"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-stone-500">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#B8860B]" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-10 pr-4 text-sm text-stone-900 placeholder-stone-400 focus:border-[#7B1E2B] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/30"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl border border-[#D4AF37]/60 bg-gradient-to-r from-[#7B1E2B] to-[#5C131E] py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#7B1E2B]/20 transition hover:from-[#8F2433] hover:to-[#6E1724] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign In'
              : 'Create Account'}
          </button>
        </form>

        <div className="mt-6 border-t border-[#D4AF37]/30 pt-5">
          <p className="mb-2.5 flex items-center justify-center gap-1.5 text-xs font-medium text-stone-500">
            <Sparkles className="h-3.5 w-3.5 text-[#B8860B]" />
            Quick Demo Fill
          </p>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => fillDemo('user')}
              className="rounded-xl border border-stone-300 bg-stone-50 px-2.5 py-2 text-xs font-semibold text-stone-700 transition hover:border-[#7B1E2B] hover:text-[#7B1E2B]"
            >
              Demo User
            </button>
            <button
              type="button"
              onClick={() => fillDemo('admin')}
              className="rounded-xl border border-[#D4AF37]/60 bg-[#D4AF37]/10 px-2.5 py-2 text-xs font-semibold text-[#8A610C] transition hover:bg-[#D4AF37]/20"
            >
              Demo Admin
            </button>
            <button
              type="button"
              onClick={() => fillDemo('validator')}
              className="rounded-xl border border-[#7B1E2B]/30 bg-[#7B1E2B]/5 px-2.5 py-2 text-xs font-semibold text-[#7B1E2B] transition hover:bg-[#7B1E2B]/15"
            >
              Validator
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
