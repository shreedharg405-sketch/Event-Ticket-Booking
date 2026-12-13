import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { User } from '../types';

interface ValidatorAccountsPanelProps {
  onNotify?: (type: 'success' | 'error', text: string) => void;
}

export const ValidatorAccountsPanel: React.FC<ValidatorAccountsPanelProps> = ({
  onNotify
}) => {
  const { token } = useAuth();
  const [validators, setValidators] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const loadValidators = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api.getValidators(token);
      setValidators(res.validators);
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Failed to load validator accounts'
      );
    } finally {
      setLoading(false);
    }
  }, [token, onNotify]);

  useEffect(() => {
    void loadValidators();
  }, [loadValidators]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSubmitting(true);
    try {
      const res = await api.createValidator(token, {
        name: name.trim(),
        email: email.trim(),
        password
      });
      setValidators((prev) => [res.validator, ...prev]);
      setName('');
      setEmail('');
      setPassword('');
      onNotify?.(
        'success',
        `Validator "${res.validator.name}" (${res.validator.email}) created.`
      );
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Could not create validator account'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (validator: User) => {
    if (!token) return;
    setDeletingId(validator.id);
    try {
      await api.deleteValidator(token, validator.id);
      setValidators((prev) => prev.filter((v) => v.id !== validator.id));
      onNotify?.('success', `Removed validator account ${validator.email}`);
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Could not remove validator account'
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      aria-label="Gate Validator Accounts"
      className="rounded-2xl border border-[#D4AF37]/50 bg-white p-5 shadow-sm"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#D4AF37]/60 bg-gradient-to-br from-[#7B1E2B] to-[#521019] text-[#F3D88C] shadow-sm">
            <UserPlus className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#4A0E17]">
              Gate Validator Accounts
            </h2>
            <p className="text-xs text-stone-500">
              Create login credentials for gate staff to scan QR tickets.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-2.5 py-0.5 text-xs font-bold text-[#8A610C]">
          {validators.length} {validators.length === 1 ? 'Validator' : 'Validators'}
        </span>
      </div>

      <form
        onSubmit={handleCreate}
        className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-[#FAF7F2] p-3.5 sm:grid-cols-4"
      >
        <div>
          <label
            htmlFor="validator-name"
            className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-600"
          >
            Staff Name
          </label>
          <input
            id="validator-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Gate Staff South"
            className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="validator-email"
            className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-600"
          >
            Login Email
          </label>
          <input
            id="validator-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="gate.south@eventtb.com"
            className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="validator-password"
            className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-600"
          >
            Password
          </label>
          <div className="relative">
            <input
              id="validator-password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 characters"
              className="w-full rounded-xl border border-stone-300 bg-white py-2 pl-3 pr-9 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-[#7B1E2B]"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37]/60 bg-gradient-to-r from-[#7B1E2B] to-[#5E141F] px-4 py-2 text-sm font-semibold text-white shadow-md shadow-[#7B1E2B]/20 transition hover:from-[#8F2433] hover:to-[#701926] disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#F3D88C]" />
            ) : (
              <UserPlus className="h-4 w-4 text-[#F3D88C]" />
            )}
            <span>{submitting ? 'Adding...' : 'Add Validator'}</span>
          </button>
        </div>
      </form>

      <div className="mt-4">
        {loading ? (
          <div className="h-20 animate-pulse rounded-xl border border-stone-200 bg-stone-100" />
        ) : validators.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50 py-5 text-center text-xs text-stone-500">
            No validator accounts yet. Add one above so gate staff can sign in.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {validators.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 shadow-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#B8860B]" />
                    <p className="truncate text-sm font-bold text-stone-900">
                      {v.name}
                    </p>
                    <span className="rounded-full bg-[#7B1E2B]/10 px-2 py-0.5 text-[10px] font-bold uppercase text-[#7B1E2B]">
                      Validator
                    </span>
                  </div>
                  <p className="truncate text-xs text-stone-500">{v.email}</p>
                </div>
                <button
                  type="button"
                  disabled={deletingId === v.id}
                  onClick={() => void handleDelete(v)}
                  aria-label={`Remove validator ${v.email}`}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200 text-stone-500 transition hover:border-[#7B1E2B]/40 hover:bg-[#7B1E2B]/10 hover:text-[#7B1E2B] disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

