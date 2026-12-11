import React, { useState } from 'react';
import { CheckCircle2, ScanLine, ShieldAlert, TicketCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { TicketWithEventItem } from '../types';

interface ValidatorPageProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const ValidatorPage: React.FC<ValidatorPageProps> = ({ onNotify }) => {
  const { token } = useAuth();
  const [ticketCode, setTicketCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [result, setResult] = useState<{
    valid: boolean;
    reason?: string;
    ticket: TicketWithEventItem;
  } | null>(null);

  const handleValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !ticketCode.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      const res = await api.validateTicket(token, ticketCode.trim());
      setResult(res);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Ticket lookup failed'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCheckIn = async () => {
    if (!token || !result) return;
    setCheckingIn(true);
    try {
      const updated = await api.checkInTicket(token, result.ticket.id);
      setResult({
        valid: false,
        reason: `Checked in just now (${new Date(updated.ticket.checkedInAt || '').toLocaleString()})`,
        ticket: updated.ticket
      });
      onNotify('success', `Checked in seat ${updated.ticket.seatLabel}!`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Check-in rejected'
      );
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#4A0E17] sm:text-3xl">
          Gate Ticket Validator
        </h1>
        <p className="mt-1 text-sm text-stone-500">
          Scan or paste a digital ticket code to verify authenticity and prevent duplicate entry.
        </p>
      </div>

      <form
        onSubmit={handleValidate}
        className="rounded-2xl border border-[#D4AF37]/50 bg-white p-5 shadow-sm"
      >
        <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-stone-500">
          Ticket Code or Scanned QR Payload
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            required
            value={ticketCode}
            onChange={(e) => setTicketCode(e.target.value)}
            placeholder="e.g. TKT-CON-2026-01-A1-9F2A11C0"
            className="w-full flex-1 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 font-mono text-sm text-stone-900 placeholder-stone-400 focus:border-[#7B1E2B] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/60 bg-[#7B1E2B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#611520] disabled:opacity-60"
          >
            <ScanLine className="h-4 w-4 text-[#F3D88C]" />
            {loading ? 'Checking...' : 'Validate Ticket'}
          </button>
        </div>
      </form>

      {result && (
        <div
          className={`rounded-2xl border p-6 shadow-md ${
            result.valid
              ? 'border-emerald-300 bg-emerald-50/70'
              : 'border-[#7B1E2B]/40 bg-[#7B1E2B]/5'
          }`}
        >
          <div className="flex items-start gap-3">
            {result.valid ? (
              <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-7 w-7 shrink-0 text-[#7B1E2B]" />
            )}
            <div className="flex-1 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  className={`text-lg font-extrabold ${
                    result.valid ? 'text-emerald-900' : 'text-[#7B1E2B]'
                  }`}
                >
                  {result.valid ? 'VALID TICKET — READY FOR ENTRY' : 'ENTRY REJECTED'}
                </h3>
                <span className="rounded-full bg-white px-3 py-0.5 text-xs font-bold text-[#4A0E17] border border-[#D4AF37]/50">
                  Seat {result.ticket.seatLabel}
                </span>
              </div>

              {result.reason && (
                <p className="text-sm font-semibold text-[#7B1E2B]">{result.reason}</p>
              )}

              <div className="rounded-xl border border-stone-200 bg-white p-3.5 text-sm text-stone-700">
                <p className="font-bold text-stone-900">{result.ticket.event.name}</p>
                <p className="text-xs text-stone-500">
                  {result.ticket.event.venue} &middot;{' '}
                  {new Date(result.ticket.event.dateTime).toLocaleString()}
                </p>
                <p className="mt-1 font-mono text-xs text-stone-500">
                  Code: {result.ticket.ticketCode}
                </p>
              </div>

              {result.valid && (
                <button
                  type="button"
                  disabled={checkingIn}
                  onClick={handleCheckIn}
                  className="mt-2 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow hover:bg-emerald-700 disabled:opacity-60"
                >
                  <TicketCheck className="h-4 w-4" />
                  {checkingIn ? 'Checking In...' : 'Mark Ticket Used (Check In)'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

