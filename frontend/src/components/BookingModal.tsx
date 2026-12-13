import React, { useState } from 'react';
import { Minus, Plus, Ticket, X } from 'lucide-react';
import { useBackNavigation } from '../hooks/useBackNavigation';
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
  useBackNavigation(true, onClose);
  const [tickets, setTickets] = useState(1);

  const totalPrice = (event.ticketPrice * tickets).toFixed(2);
  const maxSeats = event.seatsAvailable;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConfirm(tickets);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/55 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#D4AF37]/60 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#B8860B]">
              {event.eventCode}
            </span>
            <h2 className="mt-0.5 text-xl font-bold text-[#4A0E17]">
              Book Tickets
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-5 rounded-xl border border-stone-200 bg-stone-50 p-4">
          <p className="font-bold text-stone-900">{event.name}</p>
          <p className="mt-1 text-xs text-stone-500">{event.venue}</p>
          <p className="mt-2 text-xs text-stone-600">
            ${event.ticketPrice.toFixed(2)} per ticket &middot;{' '}
            <span className="font-semibold text-[#7B1E2B]">
              {event.seatsAvailable} seats left
            </span>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="mb-2 block text-sm font-semibold text-stone-700">
              Number of Tickets
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setTickets((t) => Math.max(1, t - 1))}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-300 bg-stone-50 text-stone-800 hover:border-[#7B1E2B] hover:text-[#7B1E2B]"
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
                className="w-full rounded-xl border border-stone-300 bg-white py-2 text-center text-lg font-bold text-[#4A0E17] focus:border-[#7B1E2B] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setTickets((t) => Math.min(maxSeats, t + 1))}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-300 bg-stone-50 text-stone-800 hover:border-[#7B1E2B] hover:text-[#7B1E2B]"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-3">
            <span className="text-sm font-semibold text-[#8A610C]">
              Total Amount
            </span>
            <span className="text-xl font-extrabold text-[#4A0E17]">
              ${totalPrice}
            </span>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/60 bg-[#7B1E2B] px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-[#7B1E2B]/20 hover:bg-[#611520] disabled:opacity-60"
            >
              <Ticket className="h-4 w-4 text-[#F3D88C]" />
              {loading ? 'Booking...' : 'Confirm Booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
