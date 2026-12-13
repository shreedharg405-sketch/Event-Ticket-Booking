import React, { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Calendar, CheckCircle2, Copy, MapPin, QrCode, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { TicketWithEventItem } from '../types';

interface MyTicketsPageProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const MyTicketsPage: React.FC<MyTicketsPageProps> = ({ onNotify }) => {
  const { token } = useAuth();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [tickets, setTickets] = useState<TicketWithEventItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadTickets = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const data = await api.getMyTickets(token);
      setTickets(data.tickets);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to load QR tickets'
      );
    } finally {
      setLoading(false);
    }
  }, [token, onNotify]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onNotify('success', `Copied ticket code ${code}`);
    } catch {
      onNotify('error', 'Unable to copy to clipboard');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#4A0E17] sm:text-3xl">
          My Digital QR Tickets
        </h1>
        <p className="mt-1 text-sm text-stone-500">
          Present your unique QR pass at the venue entrance for instant validation.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-2xl border border-stone-200 bg-stone-100"
            />
          ))}
        </div>
      ) : tickets.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D4AF37]/50 bg-stone-50 px-6 py-16 text-center">
          <QrCode className="mb-3 h-10 w-10 text-[#B8860B]" />
          <h3 className="text-lg font-semibold text-[#4A0E17]">
            No QR tickets issued yet
          </h3>
          <p className="mt-1 text-sm text-stone-500">
            Select seats and complete checkout on an upcoming event to receive QR tickets.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {tickets.map((ticket, idx) => {
            const isCheckedIn = Boolean(ticket.checkedInAt);
            const isCancelled = ticket.status === 'CANCELLED';
            const isGroupPass =
              ticket.passType === 'group' || (ticket.seatCount ?? 1) > 1;
            const seatCount =
              ticket.seatCount ?? ticket.seatLabel.split(',').length;

            return (
              <motion.div
                key={ticket.id}
                initial={
                  prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.97 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.28,
                  delay: prefersReducedMotion ? 0 : Math.min(idx * 0.06, 0.35)
                }}
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                className="flex flex-col items-center gap-4 rounded-2xl border border-[#D4AF37]/50 bg-white p-5 shadow-md sm:flex-row sm:items-stretch"
              >
                <div className="flex shrink-0 flex-col items-center justify-center rounded-xl border border-stone-200 bg-stone-50 p-3">
                  <img
                    src={ticket.qrCodeDataUrl}
                    alt={`QR Pass ${ticket.ticketCode}`}
                    className={`h-32 w-32 rounded-lg bg-white p-1 ${
                      isCancelled ? 'opacity-40 grayscale' : ''
                    }`}
                  />
                  <span className="mt-2 rounded-full bg-[#7B1E2B] px-3 py-0.5 text-center text-xs font-bold text-white">
                    {isGroupPass ? `Seats ${ticket.seatLabel}` : `Seat ${ticket.seatLabel}`}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between space-y-3 text-center sm:text-left">
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                      <span className="rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2 py-0.5 font-mono text-xs font-semibold text-[#8A610C]">
                        {ticket.event.eventCode}
                      </span>
                      {isGroupPass && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#7B1E2B]/10 px-2.5 py-0.5 text-xs font-bold text-[#7B1E2B]">
                          <Users className="h-3 w-3" />
                          GROUP PASS ({seatCount} SEATS)
                          {ticket.checkedInSeats &&
                            ` · ${ticket.checkedInSeats.length}/${seatCount} Entered`}
                        </span>
                      )}
                      {isCancelled ? (
                        <span className="rounded-full bg-[#7B1E2B]/10 px-2.5 py-0.5 text-xs font-bold text-[#7B1E2B]">
                          CANCELLED
                        </span>
                      ) : isCheckedIn ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          CHECKED IN
                        </span>
                      ) : (
                        <span className="rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-2.5 py-0.5 text-xs font-bold text-[#8A610C]">
                          VALID PASS
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg font-bold text-stone-900">
                      {ticket.event.name}
                    </h3>
                    <div className="mt-2 space-y-1 text-xs text-stone-600">
                      <p className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-[#B8860B]" />
                        {ticket.event.venue}
                      </p>
                      <p className="flex items-center justify-center gap-1.5 sm:justify-start">
                        <Calendar className="h-3.5 w-3.5 text-[#B8860B]" />
                        {new Date(ticket.event.dateTime).toLocaleString()}
                      </p>
                      {!isCancelled &&
                        !isCheckedIn &&
                        Date.now() < Date.parse(ticket.event.dateTime) - 2 * 60 * 60 * 1000 && (
                          <p className="text-[11px] font-medium text-[#8A610C]">
                            Gate check-in opens 2h before start (
                            {new Date(
                              Date.parse(ticket.event.dateTime) - 2 * 60 * 60 * 1000
                            ).toLocaleString()}
                            )
                          </p>
                        )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
                    <span className="truncate font-mono text-xs text-stone-700">
                      {ticket.ticketCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyCode(ticket.ticketCode)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs font-semibold text-stone-700 hover:border-[#7B1E2B] hover:text-[#7B1E2B]"
                    >
                      <Copy className="h-3 w-3" />
                      Copy
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};

