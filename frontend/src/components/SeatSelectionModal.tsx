import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Box,
  Keyboard,
  Loader2,
  Map as MapIcon,
  Sparkles,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBackNavigation } from '../hooks/useBackNavigation';
import { api } from '../services/api';
import type { BookingItem, EventItem, EventSeatItem } from '../types';
import { Auditorium2D } from './auditorium/Auditorium2D';
import { detectWebGLSupport } from './auditorium/webglSupport';
const Auditorium3D = lazy(() =>
  import('./auditorium/Auditorium3D').then(({ Auditorium3D: Component }) => ({
    default: Component
  }))
);
import { KeyboardSeatPicker } from './auditorium/KeyboardSeatPicker';
import { OpenVenueZoneSelector } from './auditorium/OpenVenueZoneSelector';
import { SeatSelectionSummary } from './auditorium/SeatSelectionSummary';
import {
  buildAuditoriumLayout,
  findAdjacentSeatNode,
  MAX_SEATS_PER_BOOKING,
  type SectionFocusId,
  type SelectedSeatItem,
  type SeatTier
} from './auditorium/seatLayout3D';

interface SeatSelectionModalProps {
  event: EventItem;
  initialSelectedSeatIds?: number[];
  onClose: () => void;
  onProceedToCheckout: (holdData: {
    booking: BookingItem;
    event: EventItem;
    seats: EventSeatItem[];
    holdExpiresAt: string;
  }) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function isLowPowerDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const cores = navigator.hardwareConcurrency;
  return typeof cores === 'number' && cores > 0 && cores <= 2;
}

export const SeatSelectionModal: React.FC<SeatSelectionModalProps> = ({
  event,
  initialSelectedSeatIds,
  onClose,
  onProceedToCheckout,
  onNotify
}) => {
  const { token } = useAuth();
  const prefersReducedMotion = Boolean(useReducedMotion());

  useBackNavigation(true, onClose);

  const [seats, setSeats] = useState<EventSeatItem[]>([]);
  const [selectedSeats, setSelectedSeats] = useState<SelectedSeatItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [holding, setHolding] = useState(false);
  const appliedInitialRef = useRef(false);

  const webglAvailable = useMemo(() => detectWebGLSupport(), []);
  const normalizedCategory = event.category.trim().toLowerCase();
  const isTheatreEvent =
    normalizedCategory === 'theatre' || normalizedCategory === 'theater';

  const [viewMode, setViewMode] = useState<'3d' | '2d'>(() =>
    webglAvailable && !isLowPowerDevice() ? '3d' : '2d'
  );
  const [activePresetId, setActivePresetId] = useState<SectionFocusId>('overview');
  const [focusedSeatId, setFocusedSeatId] = useState<number | null>(null);
  const [keyboardTrayOpen, setKeyboardTrayOpen] = useState(false);

  const auditoriumLayout = useMemo(
    () => buildAuditoriumLayout(seats, event),
    [seats, event]
  );

  const activeTierFilter: SeatTier | 'ALL' =
    activePresetId === 'vip'
      ? 'VIP'
      : activePresetId === 'gold'
      ? 'Gold'
      : activePresetId === 'standard'
      ? 'Standard'
      : 'ALL';

  const nodeBySeatId = useMemo(() => {
    const map = new Map(auditoriumLayout.nodes.map((n) => [n.seat.id, n]));
    return map;
  }, [auditoriumLayout.nodes]);

  const selectedIds = useMemo(
    () => selectedSeats.map((s) => s.seatId),
    [selectedSeats]
  );

  const maxSelectable = useMemo(() => {
    const availableCount = seats.filter((s) => s.status === 'AVAILABLE').length;
    return Math.min(MAX_SEATS_PER_BOOKING, Math.max(availableCount, event.seatsAvailable));
  }, [seats, event.seatsAvailable]);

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

  useEffect(() => {
    if (
      appliedInitialRef.current ||
      !initialSelectedSeatIds ||
      initialSelectedSeatIds.length === 0 ||
      auditoriumLayout.nodes.length === 0
    ) {
      return;
    }
    appliedInitialRef.current = true;
    const idSet = new Set(initialSelectedSeatIds);
    const restored: SelectedSeatItem[] = auditoriumLayout.nodes
      .filter((n) => idSet.has(n.seat.id) && n.seat.status === 'AVAILABLE')
      .map((node) => ({
        seatId: node.seat.id,
        seatLabel: node.seat.seatLabel,
        category: node.tier,
        section: node.wing,
        price: node.price
      }));
    if (restored.length > 0) {
      setSelectedSeats(restored);
    }
  }, [auditoriumLayout.nodes, initialSelectedSeatIds]);

  const toggleSeat = useCallback(
    (seat: EventSeatItem) => {
      if (seat.eventId !== event.id) {
        onNotify('error', `Seat ${seat.seatLabel} does not belong to this event.`);
        return;
      }

      if (seat.status === 'BOOKED') {
        onNotify('error', `Seat ${seat.seatLabel} is already booked.`);
        return;
      }

      if (seat.status === 'HELD') {
        onNotify(
          'error',
          seat.heldByCurrentUser
            ? `Seat ${seat.seatLabel} is already held in another pending reservation.`
            : `Seat ${seat.seatLabel} is currently held by another customer.`
        );
        return;
      }

      if (seat.status !== 'AVAILABLE') return;

      const node = nodeBySeatId.get(seat.id);
      const seatEntry: SelectedSeatItem = {
        seatId: seat.id,
        seatLabel: seat.seatLabel,
        category: node?.tier ?? 'Standard',
        section: node?.wing ?? 'center',
        price: node?.price ?? event.ticketPrice
      };

      setSelectedSeats((prev) => {
        const alreadySelected = prev.some((item) => item.seatId === seat.id);
        if (alreadySelected) {
          return prev.filter((item) => item.seatId !== seat.id);
        }
        if (prev.length >= maxSelectable) {
          onNotify(
            'error',
            `You can select a maximum of ${maxSelectable} seat(s) per reservation.`
          );
          return prev;
        }
        return [...prev, seatEntry];
      });
    },
    [event.id, event.ticketPrice, maxSelectable, nodeBySeatId, onNotify]
  );

  const removeSeat = useCallback((seatId: number) => {
    setSelectedSeats((prev) => prev.filter((item) => item.seatId !== seatId));
  }, []);

  const clearSelectedSeats = useCallback(() => {
    setSelectedSeats([]);
  }, []);

  const setTierTicketCount = useCallback(
    (tier: SeatTier, nextCount: number) => {
      const clampedTierTarget = Math.max(0, nextCount);
      setSelectedSeats((prev) => {
        const otherTiers = prev.filter((item) => item.category !== tier);
        const remainingAllowance = Math.max(0, maxSelectable - otherTiers.length);
        const targetCount = Math.min(clampedTierTarget, remainingAllowance);

        const availableNodes = auditoriumLayout.nodes.filter(
          (n) => n.tier === tier && n.seat.status === 'AVAILABLE'
        );
        const picked: SelectedSeatItem[] = availableNodes
          .slice(0, targetCount)
          .map((node) => ({
            seatId: node.seat.id,
            seatLabel: node.seat.seatLabel,
            category: node.tier,
            section: node.wing,
            price: node.price
          }));

        return [...otherTiers, ...picked];
      });
    },
    [auditoriumLayout.nodes, maxSelectable]
  );

  const handlePickerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown'
    ) {
      e.preventDefault();
      const dir =
        e.key === 'ArrowLeft'
          ? 'left'
          : e.key === 'ArrowRight'
          ? 'right'
          : e.key === 'ArrowUp'
          ? 'up'
          : 'down';
      const next = findAdjacentSeatNode(auditoriumLayout.nodes, focusedSeatId, dir);
      if (next) {
        setFocusedSeatId(next.seat.id);
        const btn = e.currentTarget.querySelector<HTMLButtonElement>(
          `[data-picker-seat-id="${next.seat.id}"]`
        );
        btn?.focus();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (focusedSeatId !== null) setFocusedSeatId(null);
      else setKeyboardTrayOpen(false);
    }
  };

  const handleHoldAndCheckout = async () => {
    if (!token || selectedSeats.length === 0) return;

    const uniqueSeatIds = Array.from(new Set(selectedSeats.map((s) => s.seatId)));
    if (uniqueSeatIds.length !== selectedSeats.length) {
      onNotify('error', 'Duplicate seats detected in selection.');
      return;
    }

    setHolding(true);
    try {
      const latest = await api.getEventSeats(token, event.id);
      setSeats(latest.seats);
      const latestById = new Map(latest.seats.map((s) => [s.id, s]));

      const invalidSeats = selectedSeats.filter((sel) => {
        const live = latestById.get(sel.seatId);
        return !live || live.eventId !== event.id || live.status !== 'AVAILABLE';
      });

      if (invalidSeats.length > 0) {
        const invalidIds = new Set(invalidSeats.map((s) => s.seatId));
        setSelectedSeats((prev) => prev.filter((s) => !invalidIds.has(s.seatId)));
        onNotify(
          'error',
          `Seat(s) ${invalidSeats.map((s) => s.seatLabel).join(', ')} are no longer available`
        );
        return;
      }

      const holdResult = await api.holdSeats(token, event.id, uniqueSeatIds);
      onProceedToCheckout(holdResult);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Could not hold selected seats'
      );
      try {
        const refreshed = await api.getEventSeats(token, event.id);
        setSeats(refreshed.seats);
        setSelectedSeats([]);
      } catch {
        // Ignore refresh error
      }
    } finally {
      setHolding(false);
    }
  };

  const tierCards: { tier: SeatTier; presetId: SectionFocusId; badge: string }[] = [
    { tier: 'VIP', presetId: 'vip', badge: 'Front Orchestra' },
    { tier: 'Gold', presetId: 'gold', badge: 'Center & Mezzanine' },
    { tier: 'Standard', presetId: 'standard', badge: 'Upper Tier' }
  ];

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={prefersReducedMotion ? undefined : { opacity: 0 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.22 }}
      className="fixed inset-0 z-50 !mt-0 flex flex-col bg-[#F5F2EA] p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`Seat selection for ${event.name}`}
    >
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={prefersReducedMotion ? undefined : { opacity: 0, y: 8 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: 'easeOut' }}
        className="h-full w-full overflow-y-auto px-3 py-2.5 sm:px-6 sm:py-3"
      >
        <div className="mx-auto max-w-7xl">
          {/* Modal Header */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E5E9] bg-white px-4 py-2.5 shadow-sm">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#B88A46]">
                <Sparkles className="h-3.5 w-3.5" />
                {event.eventCode} &middot;{' '}
                {isTheatreEvent ? '3D THEATRE AUDITORIUM' : 'OPEN STAGE & ZONE PASSES'}
              </span>
              <h2 className="mt-0.5 text-lg font-extrabold text-[#273449] sm:text-xl">
                {event.name}
              </h2>
              <p className="text-xs text-[#64748B]">
                {event.venue} &middot; ${event.ticketPrice.toFixed(2)} per seat
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isTheatreEvent && !webglAvailable && (
                <div
                  className="flex rounded-xl border border-[#E2E5E9] bg-[#F5F2EA] p-0.5 text-xs font-semibold"
                  role="group"
                  aria-label="Choose your seating view"
                >
                  <button
                    type="button"
                    aria-pressed={viewMode === '2d'}
                    onClick={() => setViewMode('2d')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                      viewMode === '2d'
                        ? 'bg-[#7B1E2B] text-white shadow-sm'
                        : 'text-[#64748B] hover:text-[#7B1E2B]'
                    }`}
                  >
                    <MapIcon className="h-3.5 w-3.5" />
                    2D Seating Map
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === '3d'}
                    disabled={!webglAvailable}
                    onClick={() => setViewMode('3d')}
                    title="3D view unavailable on this device"
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[#64748B] transition disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Box className="h-3.5 w-3.5" />
                    3D Auditorium
                  </button>
                </div>
              )}

              {isTheatreEvent && viewMode === '3d' && (
                <button
                  type="button"
                  onClick={() => setKeyboardTrayOpen((v) => !v)}
                  aria-pressed={keyboardTrayOpen}
                  aria-expanded={keyboardTrayOpen}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    keyboardTrayOpen
                      ? 'border-[#7B1E2B] bg-[#7B1E2B] text-white shadow-sm hover:bg-[#611520]'
                      : 'border-[#E2E5E9] bg-white text-[#64748B] hover:border-[#B88A46] hover:text-[#273449]'
                  }`}
                >
                  {keyboardTrayOpen ? (
                    <>
                      <Box className="h-3.5 w-3.5" />
                      <span>3D View</span>
                    </>
                  ) : (
                    <>
                      <Keyboard className="h-3.5 w-3.5" />
                      <span>Keyboard Picker</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close seat selection"
                className="rounded-lg p-2 text-[#64748B] transition hover:bg-[#F5F2EA] hover:text-[#273449]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="flex h-72 flex-col items-center justify-center gap-2">
              <Loader2 className="h-7 w-7 animate-spin text-[#7B1E2B]" />
              <p className="text-xs font-semibold text-stone-500">
                Loading live auditorium seat availability...
              </p>
            </div>
          ) : seats.length === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-8 text-center text-sm text-stone-500">
              No seats configured for this event.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left / Center Theatre 3D Auditorium OR Open Venue Zone Selector */}
              <div className="space-y-2.5 lg:col-span-8">
                {!isTheatreEvent ? (
                  <OpenVenueZoneSelector
                    event={event}
                    layout={auditoriumLayout}
                    selectedSeats={selectedSeats}
                    maxSelectable={maxSelectable}
                    onChangeTierCount={setTierTicketCount}
                  />
                ) : (
                  <>
                    {/* Tier Filter / Section Switcher */}
                    <div className="grid grid-cols-3 gap-2">
                      {tierCards.map(({ tier, presetId, badge }) => {
                        const stats = auditoriumLayout.tierCounts[tier];
                        const isActive = activePresetId === presetId;
                        return (
                          <button
                            key={tier}
                            type="button"
                            onClick={() =>
                              setActivePresetId((prev) =>
                                prev === presetId ? 'overview' : presetId
                              )
                            }
                            className={`rounded-xl border px-3 py-2 text-left shadow-sm transition ${
                              isActive
                                ? 'border-[#D4AF37] bg-[#7B1E2B] text-white'
                                : 'border-[#E2E5E9] bg-white text-[#273449] hover:border-[#7B1E2B]/50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-extrabold">{tier}</span>
                              <span
                                className={`text-[11px] font-bold ${
                                  isActive ? 'text-[#F3D88C]' : 'text-[#B88A46]'
                                }`}
                              >
                                ${event.ticketPrice.toFixed(0)}
                              </span>
                            </div>
                            <p
                              className={`text-[10px] ${
                                isActive ? 'text-rose-100' : 'text-[#64748B]'
                              }`}
                            >
                              {badge} &middot; {stats.available}/{stats.total} left
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {viewMode === '3d' ? (
                      keyboardTrayOpen ? (
                        <motion.div
                          key="view-keyboard-picker"
                          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
                        >
                          <KeyboardSeatPicker
                            layout={auditoriumLayout}
                            selectedIds={selectedIds}
                            onKeyDown={handlePickerKeyDown}
                            onFocusSeat={setFocusedSeatId}
                            onToggleSeat={toggleSeat}
                          />
                        </motion.div>
                      ) : (
                        <motion.div
                          key="view-3d"
                          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
                        >
                          <Suspense fallback={<div className="flex h-[400px] items-center justify-center rounded-2xl border border-[#E2E5E9] bg-[#F5F2EA] text-sm font-medium text-[#273449]">Loading 3D auditorium…</div>}>
                          <Auditorium3D
                            event={event}
                            layout={auditoriumLayout}
                            selectedIds={selectedIds}
                            focusedSeatId={focusedSeatId}
                            activePresetId={activePresetId}
                            reducedMotion={prefersReducedMotion}
                            onSelectPreset={setActivePresetId}
                            onToggleSeat={toggleSeat}
                            onWebGLUnavailable={() => setViewMode('2d')}
                          />
                          </Suspense>
                        </motion.div>
                      )
                    ) : (
                      <Auditorium2D
                        key="view-2d"
                        event={event}
                        layout={auditoriumLayout}
                        selectedIds={selectedIds}
                        activeTierFilter={activeTierFilter}
                        reducedMotion={prefersReducedMotion}
                        onSelectTier={(tier) =>
                          setActivePresetId(
                            tier === 'VIP'
                              ? 'vip'
                              : tier === 'Gold'
                              ? 'gold'
                              : tier === 'Standard'
                              ? 'standard'
                              : 'overview'
                          )
                        }
                        onToggleSeat={toggleSeat}
                      />
                    )}

                    {/* High-Contrast Luxury Seat Status Legend */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E5E9] bg-white px-3.5 py-2.5 text-[11px] font-medium text-[#273449] shadow-sm">
                      <div className="flex flex-wrap items-center gap-3.5">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-3 w-3 rounded-sm bg-[#20A879] shadow-sm" />
                          Available
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-3 w-3 rounded-sm bg-[#3478F6] ring-2 ring-[#3478F6]/30" />
                          Selected
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-3 w-3 rounded-sm bg-[#E5AC35]" />
                          Held by you
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-3 w-3 rounded-sm bg-[#929BA7]" />
                          Held by other
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-3 w-3 rounded-sm bg-[#D96B78]" />
                          Booked
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-3 w-3 rounded-sm border border-[#B88A46] bg-[#C49A52]" />
                          VIP Accent
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Right Floating Checkout Summary */}
              <div className="lg:col-span-4">
                <div className="lg:sticky lg:top-2">
                  <SeatSelectionSummary
                    selectedSeats={selectedSeats}
                    holding={holding}
                    maxSelectable={maxSelectable}
                    isOpenVenue={!isTheatreEvent}
                    reducedMotion={prefersReducedMotion}
                    onRemoveSeat={removeSeat}
                    onClearAll={clearSelectedSeats}
                    onClose={onClose}
                    onHoldAndCheckout={handleHoldAndCheckout}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
