import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, DollarSign, ScanLine, Ticket, Users } from 'lucide-react';
import { ValidatorAccountsPanel } from '../components/ValidatorAccountsPanel';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { AdminBookingsSummary, BookingItem } from '../types';

interface AdminBookingsPageProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
  onOpenValidator?: () => void;
}

export const AdminBookingsPage: React.FC<AdminBookingsPageProps> = ({
  onNotify,
  onOpenValidator
}) => {
  const { token } = useAuth();
  const [summary, setSummary] = useState<AdminBookingsSummary | null>(null);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api.getAdminBookings(token);
      setSummary(res.summary);
      setBookings(res.bookings);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to load admin sales data'
      );
    } finally {
      setLoading(false);
    }
  }, [token, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#4A0E17] sm:text-3xl">
            Bookings &amp; Sales Overview
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            Monitor revenue, confirmed ticket sales, gate validator staff, and reservation statuses.
          </p>
        </div>
        {onOpenValidator && (
          <button
            type="button"
            onClick={onOpenValidator}
            className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/60 bg-gradient-to-r from-[#7B1E2B] to-[#5E141F] px-4 py-2 text-sm font-semibold text-white shadow-md shadow-[#7B1E2B]/20 transition hover:from-[#8F2433] hover:to-[#701926]"
          >
            <ScanLine className="h-4 w-4 text-[#F3D88C]" />
            Open Gate Scanner
          </button>
        )}
      </div>

      {summary && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#D4AF37]/50 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
              <span>Confirmed Revenue</span>
              <DollarSign className="h-4 w-4 text-[#B8860B]" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#4A0E17]">
              ${summary.totalRevenue.toFixed(2)}
            </p>
          </div>
          <div className="rounded-2xl border border-[#D4AF37]/50 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
              <span>Tickets Sold</span>
              <Ticket className="h-4 w-4 text-[#7B1E2B]" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#4A0E17]">
              {summary.totalTicketsSold}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
              <span>Confirmed Bookings</span>
              <Users className="h-4 w-4 text-[#B8860B]" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-stone-900">
              {summary.confirmedBookings}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
              <span>All Reservations</span>
              <BarChart3 className="h-4 w-4 text-[#7B1E2B]" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-stone-900">
              {summary.totalBookings}
            </p>
          </div>
        </div>
      )}

      <ValidatorAccountsPanel onNotify={onNotify} />

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-stone-200 bg-stone-100" />
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D4AF37]/50 bg-stone-50 p-12 text-center text-sm text-stone-500">
          No bookings recorded yet.
        </div>
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => (
            <div
              key={b.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#8A610C]">
                    #{b.id} &middot; {b.event.eventCode}
                  </span>
                  <span className="rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2.5 py-0.5 text-xs font-bold uppercase text-[#4A0E17]">
                    {b.status}
                  </span>
                </div>
                <p className="mt-1 font-bold text-stone-900">{b.event.name}</p>
                <p className="text-xs text-stone-500">
                  User #{b.userId} &middot; {b.tickets} ticket(s)
                  {b.seats && b.seats.length > 0
                    ? ` (${b.seats.map((s) => s.seatLabel).join(', ')})`
                    : ''}
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-lg font-extrabold text-[#4A0E17]">
                  ${b.totalPrice.toFixed(2)}
                </p>
                <p className="text-xs text-stone-400">
                  {new Date(b.bookedAt).toLocaleString()}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

