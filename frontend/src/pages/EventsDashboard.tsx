import React, { useCallback, useEffect, useState } from 'react';
import { CalendarX2, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { EventFormValues, EventItem, EventSearchParams } from '../types';
import { AddSeatsModal } from '../components/AddSeatsModal';
import { AdminEventModal } from '../components/AdminEventModal';
import { BookingModal } from '../components/BookingModal';
import { EventCard } from '../components/EventCard';
import { SearchFilterBar } from '../components/SearchFilterBar';

interface EventsDashboardProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const EMPTY_FILTERS: EventSearchParams = {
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
  onNotify
}) => {
  const { token, user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [filters, setFilters] = useState<EventSearchParams>(EMPTY_FILTERS);

  const [bookingTarget, setBookingTarget] = useState<EventItem | null>(null);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [seatsTarget, setSeatsTarget] = useState<EventItem | null>(null);

  const fetchEvents = useCallback(
    async (activeFilters: EventSearchParams) => {
      if (!token) return;
      setLoading(true);
      try {
        const hasSearchCriteria = Boolean(
          activeFilters.name ||
            activeFilters.venue ||
            activeFilters.category ||
            activeFilters.startDate ||
            activeFilters.endDate ||
            activeFilters.minPrice ||
            activeFilters.maxPrice
        );

        const data = hasSearchCriteria
          ? await api.searchEvents(token, activeFilters)
          : await api.getEvents(token, Boolean(activeFilters.includePast));

        setEvents(data.events);
      } catch (err) {
        onNotify(
          'error',
          err instanceof Error ? err.message : 'Failed to load events'
        );
      } finally {
        setLoading(false);
      }
    },
    [token, onNotify]
  );

  useEffect(() => {
    fetchEvents(EMPTY_FILTERS);
  }, [fetchEvents]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchEvents(filters);
  };

  const handleReset = () => {
    setFilters(EMPTY_FILTERS);
    fetchEvents(EMPTY_FILTERS);
  };

  const handleBookConfirm = async (tickets: number) => {
    if (!token || !bookingTarget) return;
    setSubmitting(true);
    try {
      const result = await api.bookTickets(token, bookingTarget.id, tickets);
      setEvents((prev) =>
        prev.map((ev) => (ev.id === result.event.id ? result.event : ev))
      );
      setBookingTarget(null);
      onNotify(
        'success',
        `Booked ${tickets} ticket(s) for ${result.event.name}!`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to book tickets'
      );
    } finally {
      setSubmitting(false);
    }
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
      await fetchEvents(filters);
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
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Upcoming Events
          </h1>
          <p className="mt-1 text-sm text-slate-400">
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
            className="inline-flex items-center gap-2 self-start rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:from-indigo-500 hover:to-violet-500"
          >
            <Plus className="h-4 w-4" />
            Add New Event
          </button>
        )}
      </div>

      <SearchFilterBar
        filters={filters}
        isAdmin={isAdmin}
        onChange={setFilters}
        onSearch={handleSearch}
        onReset={handleReset}
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-64 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60"
            />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-16 text-center">
          <CalendarX2 className="mb-3 h-10 w-10 text-slate-600" />
          <h3 className="text-lg font-semibold text-slate-200">
            No matching events found
          </h3>
          <p className="mt-1 text-sm text-slate-400">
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
              onBook={setBookingTarget}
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

      {bookingTarget && (
        <BookingModal
          event={bookingTarget}
          loading={submitting}
          onClose={() => setBookingTarget(null)}
          onConfirm={handleBookConfirm}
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
    </div>
  );
};

