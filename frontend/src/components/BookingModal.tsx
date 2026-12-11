import React, { useState } from 'react';
import { Minus, Plus, Ticket, X } from 'lucide-react';
import type { EventItem } from '../types';

interface BookingModalProps {
  event: EventItem;
  loading: boolean;
  onClose: () => void;
  onConfirm: (tickets: number) => Promise<void>;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  event,
  loading,
  onClose,
  onConfirm
}) => {
  const [tickets, setTickets] = useState(1);

  const totalPrice = (event.ticketPrice * tickets).toFixed(2);
  const maxSeats = event.seatsAvailable;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConfirm(tickets);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
              {event.eventCode}
            </span>
            <h2 className="mt-0.5 text-xl font-bold text-white">
              Book Tickets
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-5 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <p className="font-semibold text-white">{event.name}</p>
          <p className="mt-1 text-xs text-slate-400">{event.venue}</p>
          <p className="mt-2 text-xs text-slate-300">
            ${event.ticketPrice.toFixed(2)} per ticket &middot;{' '}
            <span className="text-emerald-400">
              {event.seatsAvailable} seats left
            </span>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-300">
              Number of Tickets
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setTickets((t) => Math.max(1, t - 1))}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-white hover:bg-slate-800"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                type="number"
                min={1}
                max={maxSeats}
                step={1}
                required
                value={tickets}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!Number.isNaN(val)) {
                    setTickets(Math.min(maxSeats, Math.max(1, val)));
                  }
                }}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 text-center text-lg font-bold text-white focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setTickets((t) => Math.min(maxSeats, t + 1))}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-indigo-500/10 px-4 py-3 border border-indigo-500/20">
            <span className="text-sm font-medium text-indigo-200">
              Total Amount
            </span>
            <span className="text-xl font-extrabold text-white">
              ${totalPrice}
            </span>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              <Ticket className="h-4 w-4" />
              {loading ? 'Booking...' : 'Confirm Booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

