import React, { useEffect, useState } from 'react';
import { Armchair, ArrowRight, Loader2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { BookingItem, EventItem, EventSeatItem } from '../types';

interface SeatSelectionModalProps {
  event: EventItem;
  onClose: () => void;
  onProceedToCheckout: (holdData: {
    booking: BookingItem;
    event: EventItem;
    seats: EventSeatItem[];
    holdExpiresAt: string;
  }) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const SeatSelectionModal: React.FC<SeatSelectionModalProps> = ({
  event,
  onClose,
  onProceedToCheckout,
  onNotify
}) => {
  const { token } = useAuth();
  const [seats, setSeats] = useState<EventSeatItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [holding, setHolding] = useState(false);

  useEffect(() => {
    let active = true;
    const loadSeats = async () => {
      if (!token) return;
      setLoading(true);
      try {
        const res = await api.getEventSeats(token, event.id);
        if (active) setSeats(res.seats);
      } catch (err) {
        if (active) {
          onNotify(
            'error',
            err instanceof Error ? err.message : 'Failed to load seat map'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadSeats();
    return () => {
      active = false;
    };
  }, [token, event.id, onNotify]);

  const toggleSeat = (seat: EventSeatItem) => {
    if (seat.status !== 'AVAILABLE') return;
    setSelectedIds((prev) =>
      prev.includes(seat.id) ? prev.filter((id) => id !== seat.id) : [...prev, seat.id]
    );
  };

  const selectedSeats = seats.filter((s) => selectedIds.includes(s.id));
  const totalAmount = (selectedSeats.length * event.ticketPrice).toFixed(2);

  const handleHoldAndCheckout = async () => {
    if (!token || selectedIds.length === 0) return;
    setHolding(true);
    try {
      const holdResult = await api.holdSeats(token, event.id, selectedIds);
      onProceedToCheckout(holdResult);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Could not hold selected seats'
      );
      // Refresh seat map so user sees updated availability
      try {
        const refreshed = await api.getEventSeats(token, event.id);
        setSeats(refreshed.seats);
        setSelectedIds([]);
      } catch {
        // Ignore refresh error
      }
    } finally {
      setHolding(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 sm:p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#D4AF37]/60 bg-white p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#B8860B]">
              {event.eventCode} &middot; Interactive Seat Map
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-[#4A0E17] sm:text-xl">
              {event.name}
            </h2>
            <p className="text-xs text-stone-500">
              {event.venue} &middot; ${event.ticketPrice.toFixed(2)} per seat
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Stage Indicator */}
        <div className="mb-4 rounded-xl border border-[#D4AF37]/40 bg-gradient-to-r from-[#7B1E2B]/5 via-[#D4AF37]/15 to-[#7B1E2B]/5 py-2 text-center text-xs font-bold uppercase tracking-widest text-[#4A0E17]">
          Stage / Performance Area
        </div>

        {/* Legend */}
        <div className="mb-4 flex flex-wrap items-center justify-center gap-3 text-xs text-stone-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded border border-emerald-500 bg-emerald-50" />
            Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded border border-[#D4AF37] bg-[#7B1E2B]" />
            Selected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded border-2 border-[#D4AF37] bg-[#D4AF37]/20" />
            Held by you
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded border border-stone-300 bg-stone-200" />
            Held
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded border border-rose-200 bg-rose-100" />
            Booked
          </span>
        </div>

        {loading ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#7B1E2B]" />
          </div>
        ) : seats.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-8 text-center text-sm text-stone-500">
            No seats configured for this event.
          </div>
        ) : (
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
            {seats.map((seat) => {
              const isSelected = selectedIds.includes(seat.id);
              const isAvailable = seat.status === 'AVAILABLE';
              const isHeldByMe = seat.status === 'HELD' && seat.heldByCurrentUser;

              let seatClasses =
                'border-stone-300 bg-stone-200 text-stone-400 cursor-not-allowed';
              if (isSelected) {
                seatClasses =
                  'border-[#D4AF37] bg-[#7B1E2B] text-white shadow-sm ring-2 ring-[#D4AF37]/40';
              } else if (isAvailable) {
                seatClasses =
                  'border-emerald-500/70 bg-emerald-50/70 text-emerald-900 hover:border-[#7B1E2B] hover:bg-[#7B1E2B]/10 cursor-pointer';
              } else if (isHeldByMe) {
                seatClasses =
                  'border-2 border-[#D4AF37] bg-[#D4AF37]/20 text-[#8A610C] cursor-not-allowed';
              } else if (seat.status === 'BOOKED') {
                seatClasses =
                  'border-rose-200 bg-rose-100/80 text-rose-400 cursor-not-allowed';
              }

              return (
                <button
                  key={seat.id}
                  type="button"
                  disabled={!isAvailable}
                  onClick={() => toggleSeat(seat)}
                  title={`${seat.seatLabel} (${seat.status})`}
                  className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-[11px] font-bold transition ${seatClasses}`}
                >
                  <Armchair className="mb-0.5 h-3.5 w-3.5" />
                  <span>{seat.seatLabel}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-6 flex flex-col justify-between gap-4 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#8A610C]">
              {selectedSeats.length > 0
                ? `Selected: ${selectedSeats.map((s) => s.seatLabel).join(', ')}`
                : 'Select one or more available seats'}
            </p>
            <p className="mt-0.5 text-lg font-extrabold text-[#4A0E17]">
              {selectedSeats.length} ticket(s) &middot; ${totalAmount}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || holding}
              onClick={handleHoldAndCheckout}
              className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/60 bg-[#7B1E2B] px-5 py-2 text-sm font-semibold text-white shadow-md shadow-[#7B1E2B]/20 hover:bg-[#611520] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>{holding ? 'Reserving...' : 'Hold & Pay'}</span>
              <ArrowRight className="h-4 w-4 text-[#F3D88C]" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

