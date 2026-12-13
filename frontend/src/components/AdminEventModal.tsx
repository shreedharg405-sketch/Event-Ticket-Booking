import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBackNavigation } from '../hooks/useBackNavigation';
import { api } from '../services/api';
import { buildAuditoriumLayout } from './auditorium/seatLayout3D';
import type { EventFormValues, EventItem } from '../types';

interface AdminEventModalProps {
  initialEvent: EventItem | null;
  loading: boolean;
  onClose: () => void;
  onSubmit: (values: EventFormValues) => Promise<void>;
}

function toDatetimeLocalValue(iso?: string): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 7 * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const CATEGORY_MAX_SEATS: Record<string, number> = {
  hall: 90,
  theatre: 200,
  theater: 200,
  conference: 300,
  concert: 400,
  sports: 400
};

function getCategoryMaxSeats(category: string): number | undefined {
  return CATEGORY_MAX_SEATS[category.trim().toLowerCase()];
}

function splitSeatsAcrossSections(total: number): {
  vip: number;
  gold: number;
  standard: number;
} {
  const safeTotal = Math.max(0, Math.floor(total));
  if (safeTotal === 0) return { vip: 0, gold: 0, standard: 0 };
  if (safeTotal === 1) return { vip: 1, gold: 0, standard: 0 };
  if (safeTotal === 2) return { vip: 1, gold: 1, standard: 0 };

  const vip = Math.max(1, Math.round(safeTotal * 0.3));
  const gold = Math.max(1, Math.min(safeTotal - vip - 1, Math.round(safeTotal * 0.4)));
  const standard = Math.max(0, safeTotal - vip - gold);
  return { vip, gold, standard };
}

export const AdminEventModal: React.FC<AdminEventModalProps> = ({
  initialEvent,
  loading,
  onClose,
  onSubmit
}) => {
  useBackNavigation(true, onClose);
  const { token } = useAuth();
  const initialTotal = initialEvent ? initialEvent.seatsAvailable : 100;
  const initialSplit = splitSeatsAcrossSections(initialTotal);

  const [eventCode, setEventCode] = useState(initialEvent?.eventCode || '');
  const [name, setName] = useState(initialEvent?.name || '');
  const [venue, setVenue] = useState(initialEvent?.venue || '');
  const [category, setCategory] = useState(initialEvent?.category || 'concert');
  const [dateTimeLocal, setDateTimeLocal] = useState(
    toDatetimeLocalValue(initialEvent?.dateTime)
  );
  const [ticketPrice, setTicketPrice] = useState(
    initialEvent ? String(initialEvent.ticketPrice) : '50'
  );
  const [seatsAvailable, setSeatsAvailable] = useState(String(initialTotal));
  const [vipSeats, setVipSeats] = useState(String(initialSplit.vip));
  const [goldSeats, setGoldSeats] = useState(String(initialSplit.gold));
  const [standardSeats, setStandardSeats] = useState(String(initialSplit.standard));
  const [hasOccupiedSeats, setHasOccupiedSeats] = useState(false);

  useEffect(() => {
    let active = true;
    if (!initialEvent || !token) return;
    api
      .getEventSeats(token, initialEvent.id)
      .then((res) => {
        if (!active || res.seats.length === 0) return;
        const occupied = res.seats.some((s) => s.status !== 'AVAILABLE');
        setHasOccupiedSeats(occupied);
        const layout = buildAuditoriumLayout(res.seats, initialEvent);
        setVipSeats(String(layout.tierCounts.VIP.total));
        setGoldSeats(String(layout.tierCounts.Gold.total));
        setStandardSeats(String(layout.tierCounts.Standard.total));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialEvent, token]);

  const handleCategoryChange = (nextCategory: string) => {
    setCategory(nextCategory);
    const maxForCategory = getCategoryMaxSeats(nextCategory);
    const currentTotal = Math.max(0, parseInt(seatsAvailable || '0', 10) || 0);
    if (maxForCategory !== undefined && currentTotal > maxForCategory) {
      const split = splitSeatsAcrossSections(maxForCategory);
      setSeatsAvailable(String(maxForCategory));
      setVipSeats(String(split.vip));
      setGoldSeats(String(split.gold));
      setStandardSeats(String(split.standard));
    }
  };

  const handleTotalSeatsChange = (raw: string) => {
    const maxForCategory = getCategoryMaxSeats(category);
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      const clamped =
        maxForCategory !== undefined ? Math.min(parsed, maxForCategory) : parsed;
      setSeatsAvailable(String(clamped));
      const split = splitSeatsAcrossSections(clamped);
      setVipSeats(String(split.vip));
      setGoldSeats(String(split.gold));
      setStandardSeats(String(split.standard));
    } else {
      setSeatsAvailable(raw);
    }
  };

  const handleSectionChange = (
    tier: 'vip' | 'gold' | 'standard',
    raw: string
  ) => {
    const nextVip = tier === 'vip' ? raw : vipSeats;
    const nextGold = tier === 'gold' ? raw : goldSeats;
    const nextStd = tier === 'standard' ? raw : standardSeats;

    const v = Math.max(0, parseInt(nextVip || '0', 10) || 0);
    const g = Math.max(0, parseInt(nextGold || '0', 10) || 0);
    const s = Math.max(0, parseInt(nextStd || '0', 10) || 0);
    const sum = v + g + s;
    const maxForCategory = getCategoryMaxSeats(category);
    if (maxForCategory !== undefined && sum > maxForCategory) {
      const overflow = sum - maxForCategory;
      const adjusted = Math.max(
        0,
        (tier === 'vip' ? v : tier === 'gold' ? g : s) - overflow
      );
      if (tier === 'vip') setVipSeats(String(adjusted));
      if (tier === 'gold') setGoldSeats(String(adjusted));
      if (tier === 'standard') setStandardSeats(String(adjusted));
      setSeatsAvailable(String(maxForCategory));
      return;
    }

    if (tier === 'vip') setVipSeats(raw);
    if (tier === 'gold') setGoldSeats(raw);
    if (tier === 'standard') setStandardSeats(raw);
    setSeatsAvailable(String(sum));
  };

  const categoryMaxLimit = getCategoryMaxSeats(category);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const vip = Math.max(0, parseInt(vipSeats || '0', 10) || 0);
    const gold = Math.max(0, parseInt(goldSeats || '0', 10) || 0);
    const standard = Math.max(0, parseInt(standardSeats || '0', 10) || 0);
    const total = parseInt(seatsAvailable, 10);

    await onSubmit({
      eventCode,
      name,
      venue,
      category,
      dateTime: new Date(dateTimeLocal).toISOString(),
      ticketPrice: Number(ticketPrice),
      seatsAvailable: total,
      ...(!hasOccupiedSeats
        ? { sectionSeats: { vip, gold, standard } }
        : {})
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/55 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#D4AF37]/60 bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-bold text-[#4A0E17]">
            {initialEvent ? 'Update Event' : 'Create New Event'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-500">
                Event Code
              </label>
              <input
                type="text"
                required
                value={eventCode}
                onChange={(e) => setEventCode(e.target.value)}
                placeholder="CON-2026-99"
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-500">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
              >
                <option value="concert">Concert (Max 400)</option>
                <option value="conference">Conference (Max 300)</option>
                <option value="theatre">Theatre (Max 200)</option>
                <option value="hall">Hall (Max 90)</option>
                <option value="sports">Sports (Max 400)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-500">
              Event Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Summer Music Gala"
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-500">
              Venue
            </label>
            <input
              type="text"
              required
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="Central Amphitheatre"
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label className="mb-1 block text-xs font-semibold text-stone-500">
                Ticket Price ($)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={ticketPrice}
                onChange={(e) => setTicketPrice(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-1">
              <label className="mb-1 block text-xs font-semibold text-stone-500">
                Total Seats {categoryMaxLimit ? `(Max ${categoryMaxLimit})` : ''}
              </label>
              <input
                type="number"
                min="0"
                max={categoryMaxLimit}
                step="1"
                required
                value={seatsAvailable}
                onChange={(e) => handleTotalSeatsChange(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-1">
              <label className="mb-1 block text-xs font-semibold text-stone-500">
                Date &amp; Time
              </label>
              <input
                type="datetime-local"
                required
                value={dateTimeLocal}
                onChange={(e) => setDateTimeLocal(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl border border-[#D4AF37]/45 bg-[#FAF7F2] p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#4A0E17]">
                {category.toLowerCase() === 'theatre' || category.toLowerCase() === 'theater'
                  ? '3D Auditorium Section Seats'
                  : 'Open Stage Zone Passes'}
              </span>
              <span className="text-[11px] font-semibold text-[#8A610C]">
                {seatsAvailable || 0}
                {categoryMaxLimit ? ` / ${categoryMaxLimit} max` : ' seats'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                  VIP (Front)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  disabled={hasOccupiedSeats}
                  value={vipSeats}
                  onChange={(e) => handleSectionChange('vip', e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none disabled:bg-stone-100 disabled:text-stone-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                  Gold (Center)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  disabled={hasOccupiedSeats}
                  value={goldSeats}
                  onChange={(e) => handleSectionChange('gold', e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none disabled:bg-stone-100 disabled:text-stone-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                  Standard (Rear)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  disabled={hasOccupiedSeats}
                  value={standardSeats}
                  onChange={(e) => handleSectionChange('standard', e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none disabled:bg-stone-100 disabled:text-stone-500"
                />
              </div>
            </div>
            {hasOccupiedSeats && (
              <p className="mt-2 text-[11px] text-[#7B1E2B]">
                Some seats are already booked or held; section split is locked while editing.
              </p>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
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
              className="rounded-xl border border-[#D4AF37]/60 bg-[#7B1E2B] px-5 py-2 text-sm font-semibold text-white hover:bg-[#611520] disabled:opacity-60"
            >
              {loading
                ? 'Saving...'
                : initialEvent
                ? 'Save Changes'
                : 'Create Event'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
