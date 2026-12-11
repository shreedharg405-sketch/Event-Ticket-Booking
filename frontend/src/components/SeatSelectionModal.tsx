import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Grid3X3, Loader2, Map as MapIcon, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { BookingItem, EventItem, EventSeatItem } from '../types';
import {
  detectVenueLayout,
  partitionSeatsIntoSections,
  VenueMapSvg
} from './VenueSeatMap';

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

  const venueLayout = useMemo(() => detectVenueLayout(event), [event]);
  const [viewMode, setViewMode] = useState<'venue' | 'cinema'>(() =>
    venueLayout === 'cinema' ? 'cinema' : 'venue'
  );

  const sections = useMemo(
    () => partitionSeatsIntoSections(seats, venueLayout),
    [seats, venueLayout]
  );

  const [activeSectionId, setActiveSectionId] = useState<string>('');

  useEffect(() => {
    if (sections.length > 0 && !sections.some((s) => s.id === activeSectionId)) {
      setActiveSectionId(sections[0].id);
    }
  }, [sections, activeSectionId]);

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

  const activeSection =
    sections.find((s) => s.id === activeSectionId) || sections[0];
  const visibleSeats = viewMode === 'cinema' ? seats : activeSection?.seats || seats;

  // Group seats into rows of 10 with a center aisle gap (like Cinema Seat Picker image)
  const seatRows = useMemo(() => {
    const rows: EventSeatItem[][] = [];
    for (let i = 0; i < visibleSeats.length; i += 10) {
      rows.push(visibleSeats.slice(i, i + 10));
    }
    return rows;
  }, [visibleSeats]);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-2.5 sm:p-4 backdrop-blur-sm">
      <div className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#D4AF37]/60 bg-white p-4 shadow-2xl sm:p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#B8860B]">
              {event.eventCode} &middot; {venueLayout.toUpperCase()} VENUE MAP
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-[#4A0E17] sm:text-xl">
              {event.name}
            </h2>
            <p className="text-xs text-stone-500">
              {event.venue} &middot; ${event.ticketPrice.toFixed(2)} per seat
            </p>
          </div>

          <div className="flex items-center gap-2">
            {venueLayout !== 'cinema' && (
              <div className="flex rounded-xl border border-[#D4AF37]/40 bg-stone-50 p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setViewMode('venue')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition ${
                    viewMode === 'venue'
                      ? 'bg-[#7B1E2B] text-white'
                      : 'text-stone-600 hover:text-[#7B1E2B]'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  Venue Map
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cinema')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition ${
                    viewMode === 'cinema'
                      ? 'bg-[#7B1E2B] text-white'
                      : 'text-stone-600 hover:text-[#7B1E2B]'
                  }`}
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                  All Rows
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex h-60 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#7B1E2B]" />
          </div>
        ) : seats.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-8 text-center text-sm text-stone-500">
            No seats configured for this event.
          </div>
        ) : (
          <div className="space-y-5">
            {viewMode === 'venue' && venueLayout !== 'cinema' && (
              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-stone-200 bg-stone-50/70 p-4 md:grid-cols-12">
                {/* Left Section Selector Sidebar (like Concert/Theatre & Stadium reference) */}
                <div className="space-y-2 md:col-span-5">
                  <p className="text-xs font-bold uppercase tracking-wider text-stone-500">
                    Select a Venue Section
                  </p>
                  <div className="space-y-2">
                    {sections.map((sec) => {
                      const avail = sec.seats.filter((s) => s.status === 'AVAILABLE').length;
                      const chosenInSec = sec.seats.filter((s) =>
                        selectedIds.includes(s.id)
                      ).length;
                      const isActive = activeSection?.id === sec.id;

                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => setActiveSectionId(sec.id)}
                          className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                            isActive
                              ? 'border-[#D4AF37] bg-[#7B1E2B] text-white shadow-sm'
                              : avail === 0
                              ? 'border-stone-200 bg-stone-100 text-stone-400'
                              : 'border-[#D4AF37]/40 bg-white text-stone-800 hover:border-[#7B1E2B]'
                          }`}
                        >
                          <div>
                            <p className="text-sm font-bold">{sec.name}</p>
                            <p
                              className={`text-[11px] ${
                                isActive ? 'text-[#F3D88C]' : 'text-stone-500'
                              }`}
                            >
                              {sec.subtitle}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs font-extrabold">
                              ${event.ticketPrice.toFixed(0)}
                            </p>
                            <p
                              className={`text-[11px] font-semibold ${
                                isActive
                                  ? 'text-white'
                                  : avail === 0
                                  ? 'text-stone-400'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {avail} left
                              {chosenInSec > 0 ? ` (${chosenInSec} picked)` : ''}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Interactive Venue Map SVG */}
                <div className="flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-white p-3 md:col-span-7">
                  <VenueMapSvg
                    layout={venueLayout}
                    sections={sections}
                    activeSectionId={activeSection?.id || ''}
                    selectedSeatIds={selectedIds}
                    onSelectSection={setActiveSectionId}
                  />
                  <p className="mt-1 text-[11px] text-stone-400">
                    Tap any highlighted venue section to pick exact seats below
                  </p>
                </div>
              </div>
            )}

            {/* Seat Picker Grid with Aisle & Row Numbers (like Cinema/Hall Seat Picker) */}
            <div className="rounded-2xl border border-stone-200 bg-white p-3.5 sm:p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#4A0E17]">
                  {viewMode === 'cinema'
                    ? 'Auditorium Seat Layout'
                    : `${activeSection?.name || 'Section'} — Pick Exact Seats`}
                </p>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-600">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-3 w-3 rounded bg-[#4ADE80] border border-emerald-600" />
                    Available
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-3 w-3 rounded bg-[#7B1E2B] border border-[#D4AF37]" />
                    Selected
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-3 w-3 rounded border-2 border-[#D4AF37] bg-[#D4AF37]/20" />
                    Held by you
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-3 w-3 rounded bg-stone-300" />
                    Occupied
                  </span>
                </div>
              </div>

              <div className="space-y-2 overflow-x-auto pb-1">
                {seatRows.map((rowSeats, rowIdx) => {
                  const leftHalf = rowSeats.slice(0, 5);
                  const rightHalf = rowSeats.slice(5, 10);
                  const rowNum = rowIdx + 1;

                  const renderSeatBtn = (seat: EventSeatItem) => {
                    const isSelected = selectedIds.includes(seat.id);
                    const isAvailable = seat.status === 'AVAILABLE';
                    const isHeldByMe =
                      seat.status === 'HELD' && seat.heldByCurrentUser;

                    let seatClass =
                      'bg-stone-200 border-stone-300 text-stone-400 cursor-not-allowed';
                    if (isSelected) {
                      seatClass =
                        'bg-[#7B1E2B] border-[#D4AF37] text-white ring-2 ring-[#D4AF37]/40';
                    } else if (isAvailable) {
                      seatClass =
                        'bg-[#4ADE80]/85 border-emerald-600/60 text-emerald-950 hover:bg-[#7B1E2B] hover:text-white hover:border-[#D4AF37] cursor-pointer';
                    } else if (isHeldByMe) {
                      seatClass =
                        'bg-[#D4AF37]/25 border-2 border-[#D4AF37] text-[#8A610C] cursor-not-allowed';
                    } else if (seat.status === 'BOOKED') {
                      seatClass =
                        'bg-stone-300 border-stone-400 text-stone-500 cursor-not-allowed';
                    }

                    return (
                      <button
                        key={seat.id}
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => toggleSeat(seat)}
                        title={`Seat ${seat.seatLabel} (${seat.status})`}
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border text-[10px] font-bold transition sm:h-9 sm:w-9 sm:text-xs ${seatClass}`}
                      >
                        {seat.seatLabel}
                      </button>
                    );
                  };

                  return (
                    <div
                      key={rowIdx}
                      className="flex items-center justify-center gap-2 sm:gap-3"
                    >
                      <span className="w-4 shrink-0 text-right text-[11px] font-bold text-stone-400">
                        {rowNum}
                      </span>
                      <div className="flex items-center gap-1 sm:gap-1.5">
                        {leftHalf.map(renderSeatBtn)}
                      </div>
                      <div className="w-3 shrink-0 sm:w-6" aria-hidden="true" />
                      <div className="flex items-center gap-1 sm:gap-1.5">
                        {rightHalf.map(renderSeatBtn)}
                      </div>
                      <span className="w-4 shrink-0 text-left text-[11px] font-bold text-stone-400">
                        {rowNum}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 rounded-full bg-[#4A0E17] py-1.5 text-center text-[11px] font-bold uppercase tracking-[0.25em] text-[#F3D88C]">
                {venueLayout === 'cinema' ? 'SCREEN' : 'STAGE'}
              </div>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-col justify-between gap-3 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-4 sm:flex-row sm:items-center">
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
