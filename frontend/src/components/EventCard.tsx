import React from 'react';
import {
  Calendar,
  Edit3,
  MapPin,
  PlusCircle,
  Tag,
  Ticket,
  Trash2,
  Users
} from 'lucide-react';
import type { EventItem } from '../types';

interface EventCardProps {
  event: EventItem;
  isAdmin: boolean;
  onBook: (event: EventItem) => void;
  onEdit: (event: EventItem) => void;
  onDelete: (event: EventItem) => void;
  onAddSeats: (event: EventItem) => void;
}

const CATEGORY_STYLES: Record<string, string> = {
  concert: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
  conference: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  sports: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  theatre: 'bg-amber-500/15 text-amber-300 border-amber-500/30'
};

export const EventCard: React.FC<EventCardProps> = ({
  event,
  isAdmin,
  onBook,
  onEdit,
  onDelete,
  onAddSeats
}) => {
  const eventDate = new Date(event.dateTime);
  const isPast = eventDate.getTime() <= Date.now();
  const isSoldOut = event.seatsAvailable <= 0;
  const bookDisabled = isPast || isSoldOut;

  const badgeStyle =
    CATEGORY_STYLES[event.category.toLowerCase()] ||
    'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';

  return (
    <article className="group flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-lg transition hover:-translate-y-0.5 hover:border-indigo-500/50 hover:shadow-indigo-500/10">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${badgeStyle}`}
          >
            <Tag className="h-3 w-3" />
            {event.category}
          </span>
          <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-400">
            {event.eventCode}
          </span>
        </div>

        <h3 className="text-lg font-bold leading-snug text-white group-hover:text-indigo-300 transition">
          {event.name}
        </h3>

        <div className="mt-4 space-y-2 text-sm text-slate-400">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-indigo-400" />
            <span className="truncate">{event.venue}</span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-indigo-400" />
            <span>
              {eventDate.toLocaleDateString(undefined, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric'
              })}{' '}
              at{' '}
              {eventDate.toLocaleTimeString(undefined, {
                hour: '2-digit',
                minute: '2-digit'
              })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0 text-indigo-400" />
            {isSoldOut ? (
              <span className="font-semibold text-rose-400">Sold Out</span>
            ) : (
              <span>
                <strong className="text-slate-200">{event.seatsAvailable}</strong>{' '}
                seats remaining
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-slate-800 pt-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-slate-500">
              Ticket Price
            </p>
            <p className="text-xl font-extrabold text-white">
              ${event.ticketPrice.toFixed(2)}
            </p>
          </div>

          <button
            type="button"
            disabled={bookDisabled}
            onClick={() => onBook(event)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              bookDisabled
                ? 'cursor-not-allowed bg-slate-800 text-slate-500'
                : 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20 hover:bg-indigo-500'
            }`}
          >
            <Ticket className="h-4 w-4" />
            {isPast ? 'Started' : isSoldOut ? 'Sold Out' : 'Book'}
          </button>
        </div>

        {isAdmin && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
            <button
              type="button"
              onClick={() => onAddSeats(event)}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Add Seats
            </button>
            <button
              type="button"
              onClick={() => onEdit(event)}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-500/50 hover:text-white"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => onDelete(event)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
              aria-label={`Delete ${event.name}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </article>
  );
};

