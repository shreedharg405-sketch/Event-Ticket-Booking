import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, MapPin, Ticket, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { BookingItem } from '../types';

interface MyBookingsPageProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const MyBookingsPage: React.FC<MyBookingsPageProps> = ({ onNotify }) => {
  const { token } = useAuth();
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  const loadBookings = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const data = await api.getMyBookings(token);
      setBookings(data.bookings);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to load bookings'
      );
    } finally {
      setLoading(false);
    }
  }, [token, onNotify]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const handleCancel = async (booking: BookingItem) => {
    if (!token) return;
    if (
      !window.confirm(
        `Cancel your ${booking.tickets} ticket(s) for "${booking.event.name}"?`
      )
    ) {
      return;
    }

    setCancellingId(booking.id);
    try {
      const result = await api.cancelBooking(token, booking.id);
      setBookings((prev) =>
        prev.map((b) =>
          b.id === booking.id
            ? { ...b, status: result.booking.status, event: result.event }
            : b
        )
      );
      onNotify('success', 'Booking cancelled and seats returned');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to cancel booking'
      );
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          My Bookings
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Review your confirmed tickets and manage upcoming reservations.
        </p>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60"
            />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-16 text-center">
          <Ticket className="mb-3 h-10 w-10 text-slate-600" />
          <h3 className="text-lg font-semibold text-slate-200">
            No bookings yet
          </h3>
          <p className="mt-1 text-sm text-slate-400">
            Head over to Upcoming Events to reserve your first tickets!
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((booking) => {
            const eventDate = new Date(booking.event.dateTime);
            const bookedDate = new Date(booking.bookedAt);
            const isPastEvent = eventDate.getTime() <= Date.now();
            const canCancel =
              booking.status === 'confirmed' && !isPastEvent;

            return (
              <div
                key={booking.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg sm:flex-row sm:items-center"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-300">
                      {booking.event.eventCode}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${
                        booking.status === 'confirmed'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {booking.status}
                    </span>
                    <span className="text-xs text-slate-500">
                      Booked {bookedDate.toLocaleString()}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold text-white">
                    {booking.event.name}
                  </h3>

                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-indigo-400" />
                      {booking.event.venue}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-4 w-4 text-indigo-400" />
                      {eventDate.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-6 border-t border-slate-800 pt-4 sm:border-t-0 sm:pt-0">
                  <div className="text-left sm:text-right">
                    <p className="text-xs text-slate-400">
                      {booking.tickets}{' '}
                      {booking.tickets === 1 ? 'Ticket' : 'Tickets'}
                    </p>
                    <p className="text-xl font-extrabold text-white">
                      ${booking.totalPrice.toFixed(2)}
                    </p>
                  </div>

                  {canCancel && (
                    <button
                      type="button"
                      disabled={cancellingId === booking.id}
                      onClick={() => handleCancel(booking)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-60"
                    >
                      <XCircle className="h-4 w-4" />
                      {cancellingId === booking.id ? 'Cancelling...' : 'Cancel'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

