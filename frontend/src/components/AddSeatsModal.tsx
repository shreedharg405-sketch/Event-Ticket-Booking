import React, { useState } from 'react';
import { PlusCircle, X } from 'lucide-react';
import { useBackNavigation } from '../hooks/useBackNavigation';
import type { EventItem } from '../types';

interface AddSeatsModalProps {
  event: EventItem;
  loading: boolean;
  onClose: () => void;
  onConfirm: (seats: number) => Promise<void>;
}

export const AddSeatsModal: React.FC<AddSeatsModalProps> = ({
  event,
  loading,
  onClose,
  onConfirm
}) => {
  useBackNavigation(true, onClose);
  const [seats, setSeats] = useState('25');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConfirm(parseInt(seats, 10));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/55 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-[#D4AF37]/60 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#4A0E17]">Add Seats</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 text-sm text-stone-600">
          Adding capacity to <strong className="text-stone-900">{event.name}</strong>{' '}
          (currently {event.seatsAvailable} seats).
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-stone-500">
              Seats to Add
            </label>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={seats}
              onChange={(e) => setSeats(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/70 bg-[#C29322] px-4 py-2 text-sm font-semibold text-white hover:bg-[#A87D18] disabled:opacity-60"
            >
              <PlusCircle className="h-4 w-4" />
              {loading ? 'Adding...' : 'Add Seats'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
