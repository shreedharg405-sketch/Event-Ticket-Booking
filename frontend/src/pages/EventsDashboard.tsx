import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarX2, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { AddSeatsModal } from '../components/AddSeatsModal';
import { AdminEventModal } from '../components/AdminEventModal';
import { CheckoutModal } from '../components/CheckoutModal';
import { EventCard } from '../components/EventCard';
import { SearchFilterBar } from '../components/SearchFilterBar';
import { SeatSelectionModal } from '../components/SeatSelectionModal';
import type {
  BookingItem,
  EventFormValues,
  EventItem,
  EventSearchParams,
  EventSeatItem
} from '../types';

interface EventsDashboardProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
  onNavigateTickets?: () => void;
}

const EMPTY_FILTERS: EventSearchParams = {
  q: '',
  name: '',
  venue: '',
  category: '',
  startDate: '',
  endDate: '',
  minPrice: '',
  maxPrice: '',
  includePast: false
};

export const EventsDashboard: React.FC<EventsDashboardProps> = ({
  onNotify,
  onNavigateTickets
}) => {
  const { token, user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [filters, setFilters] = useState<EventSearchParams>(EMPTY_FILTERS);

  const [bookingTarget, setBookingTarget] = useState<EventItem | null>(null);
  const [resumeSeatIds, setResumeSeatIds] = useState<number[]>([]);
  const [holdData, setHoldData] = useState<{
    booking: BookingItem;
    event: EventItem;
    seats: EventSeatItem[];
    holdExpiresAt: string;
  } | null>(null);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [seatsTarget, setSeatsTarget] = useState<EventItem | null>(null);

  const latestRequestId = useRef(0);
  const hasMounted = useRef(false);

  const fetchEvents = useCallback(
    async (activeFilters: EventSearchParams, silent = false) => {
      if (!token) return;
      const requestId = ++latestRequestId.current;

      if (silent) {
        setSearching(true);
      } else {
        setLoading(true);
      }

      try {
        const hasSearchCriteria = Boolean(
          activeFilters.q?.trim() ||
            activeFilters.name?.trim() ||
            activeFilters.venue?.trim() ||
            activeFilters.category ||
            activeFilters.startDate ||
            activeFilters.endDate ||
            activeFilters.minPrice ||
            activeFilters.maxPrice
        );

        const data = hasSearchCriteria
          ? await api.searchEvents(token, activeFilters)
          : await api.getEvents(token, Boolean(activeFilters.includePast));

        if (requestId === latestRequestId.current) {
          setEvents(data.events);
        }
      } catch (err) {
        if (requestId === latestRequestId.current) {
          onNotify(
            'error',
            err instanceof Error ? err.message : 'Failed to load events'
          );
        }
      } finally {
        if (requestId === latestRequestId.current) {
          setLoading(false);
          setSearching(false);
        }
      }
    },
    [token, onNotify]
  );

  useEffect(() => {
    fetchEvents(EMPTY_FILTERS, false);
  }, [fetchEvents]);

  // Open shared ?event=EVENT_CODE link directly when navigating via group link
  useEffect(() => {
    if (events.length === 0 || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sharedCode = params.get('event')?.trim().toUpperCase();
    if (!sharedCode) return;
    const match = events.find((ev) => ev.eventCode.toUpperCase() === sharedCode);
    if (match && match.seatsAvailable > 0) {
      setBookingTarget(match);
    }
  }, [events]);

  const handleShareEvent = useCallback(
    async (event: EventItem) => {
      if (typeof window === 'undefined') return;
      const url = new URL(window.location.href);
      url.searchParams.set('event', event.eventCode);
      try {
        await navigator.clipboard.writeText(url.toString());
        onNotify('success', `Booking link copied for ${event.name}`);
      } catch {
        onNotify('success', `Share code: ${event.eventCode}`);
      }
    },
    [onNotify]
  );

  // Live typeahead search whenever search text or filters change
  useEffect(() => {
    if (!hasMounted.current) {
      hasMounted.current = true;
      return;
    }

    const timer = window.setTimeout(() => {
      fetchEvents(filters, true);
    }, 200);

    return () => window.clearTimeout(timer);
  }, [filters, fetchEvents]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchEvents(filters, true);
  };

  const handleReset = () => {
    setFilters(EMPTY_FILTERS);
    fetchEvents(EMPTY_FILTERS, true);
  };

  const handleSaveEvent = async (values: EventFormValues) => {
    if (!token) return;
    setSubmitting(true);
    try {
      if (editingEvent) {
        await api.updateEvent(token, editingEvent.id, values);
        onNotify('success', 'Event updated successfully');
      } else {
        await api.createEvent(token, values);
        onNotify('success', 'New event created successfully');
      }
      setEventModalOpen(false);
      setEditingEvent(null);
      await fetchEvents(filters, true);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to save event'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEvent = async (event: EventItem) => {
    if (!token) return;
    if (!window.confirm(`Delete event "${event.name}" (${event.eventCode})?`)) {
      return;
    }
    try {
      await api.deleteEvent(token, event.id);
      setEvents((prev) => prev.filter((item) => item.id !== event.id));
      onNotify('success', 'Event deleted successfully');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to delete event'
      );
    }
  };

  const handleAddSeatsConfirm = async (seats: number) => {
    if (!token || !seatsTarget) return;
    setSubmitting(true);
    try {
      const result = await api.addSeats(token, seatsTarget.id, seats);
      setEvents((prev) =>
        prev.map((ev) => (ev.id === result.event.id ? result.event : ev))
      );
      setSeatsTarget(null);
      onNotify('success', `Added ${seats} seats to ${result.event.name}`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to add seats'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#4A0E17] sm:text-3xl">
            Upcoming Events
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            Discover live experiences and reserve your seats instantaneously.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setEditingEvent(null);
              setEventModalOpen(true);
            }}
            className="inline-flex items-center gap-2 self-start rounded-xl border border-[#D4AF37]/60 bg-gradient-to-r from-[#7B1E2B] to-[#5C131E] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-[#7B1E2B]/20 transition hover:from-[#8F2433] hover:to-[#6E1724]"
          >
            <Plus className="h-4 w-4 text-[#F3D88C]" />
            Add New Event
          </button>
        )}
      </div>

      <SearchFilterBar
        filters={filters}
        isAdmin={isAdmin}
        searching={searching}
        onChange={setFilters}
        onSearch={handleSearch}
        onReset={handleReset}
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-64 animate-pulse rounded-2xl border border-stone-200 bg-stone-100"
            />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D4AF37]/50 bg-stone-50 px-6 py-16 text-center">
          <CalendarX2 className="mb-3 h-10 w-10 text-[#B8860B]" />
          <h3 className="text-lg font-semibold text-[#4A0E17]">
            No matching events found
          </h3>
          <p className="mt-1 text-sm text-stone-500">
            Try clearing your search filters or check back later for new events.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              isAdmin={isAdmin}
              onBook={(ev) => {
                setResumeSeatIds([]);
                setBookingTarget(ev);
              }}
              onShare={handleShareEvent}
              onEdit={(ev) => {
                setEditingEvent(ev);
                setEventModalOpen(true);
              }}
              onDelete={handleDeleteEvent}
              onAddSeats={setSeatsTarget}
            />
          ))}
        </div>
      )}
      </div>

      {bookingTarget && (
        <SeatSelectionModal
          event={bookingTarget}
          initialSelectedSeatIds={resumeSeatIds}
          onClose={() => {
            setBookingTarget(null);
            setResumeSeatIds([]);
          }}
          onNotify={onNotify}
          onProceedToCheckout={(held) => {
            setBookingTarget(null);
            setResumeSeatIds([]);
            setHoldData(held);
            fetchEvents(filters, true);
          }}
        />
      )}

      {holdData && (
        <CheckoutModal
          holdData={holdData}
          onClose={() => setHoldData(null)}
          onCancelCheckout={() => {
            const cancelledHold = holdData;
            setHoldData(null);
            if (cancelledHold) {
              setResumeSeatIds(cancelledHold.seats.map((s) => s.id));
              setBookingTarget(cancelledHold.event);
            }
            fetchEvents(filters, true);
          }}
          onNotify={onNotify}
          onSuccess={() => fetchEvents(filters, true)}
          onViewTickets={() => {
            setHoldData(null);
            onNavigateTickets?.();
          }}
        />
      )}

      {eventModalOpen && (
        <AdminEventModal
          initialEvent={editingEvent}
          loading={submitting}
          onClose={() => {
            setEventModalOpen(false);
            setEditingEvent(null);
          }}
          onSubmit={handleSaveEvent}
        />
      )}

      {seatsTarget && (
        <AddSeatsModal
          event={seatsTarget}
          loading={submitting}
          onClose={() => setSeatsTarget(null)}
          onConfirm={handleAddSeatsConfirm}
        />
      )}
    </>
  );
};
