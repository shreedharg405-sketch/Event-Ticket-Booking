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
  concert: 'bg-[#7B1E2B]/10 text-[#7B1E2B] border-[#7B1E2B]/30',
  conference: 'bg-[#D4AF37]/15 text-[#8A610C] border-[#D4AF37]/50',
  sports: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  theatre: 'bg-amber-50 text-[#7B1E2B] border-[#D4AF37]/40'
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
    'bg-[#7B1E2B]/10 text-[#7B1E2B] border-[#7B1E2B]/25';

  return (
    <article className="group flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-6 shadow-md shadow-stone-200/50 transition hover:-translate-y-0.5 hover:border-[#D4AF37] hover:shadow-lg hover:shadow-[#D4AF37]/15">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${badgeStyle}`}
          >
            <Tag className="h-3 w-3" />
            {event.category}
          </span>
          <span className="rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2 py-0.5 font-mono text-xs font-semibold text-[#8A610C]">
            {event.eventCode}
          </span>
        </div>

        <h3 className="text-lg font-bold leading-snug text-stone-900 transition group-hover:text-[#7B1E2B]">
          {event.name}
        </h3>

        <div className="mt-4 space-y-2 text-sm text-stone-600">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-[#B8860B]" />
            <span className="truncate">{event.venue}</span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-[#B8860B]" />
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
            <Users className="h-4 w-4 shrink-0 text-[#B8860B]" />
            {isSoldOut ? (
              <span className="font-semibold text-[#7B1E2B]">Sold Out</span>
            ) : (
              <span>
                <strong className="text-stone-900">{event.seatsAvailable}</strong>{' '}
                seats remaining
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-stone-200 pt-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-stone-400">
              Ticket Price
            </p>
            <p className="text-xl font-extrabold text-[#4A0E17]">
              ${event.ticketPrice.toFixed(2)}
            </p>
          </div>

          <button
            type="button"
            disabled={bookDisabled}
            onClick={() => onBook(event)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              bookDisabled
                ? 'cursor-not-allowed border border-stone-200 bg-stone-100 text-stone-400'
                : 'border border-[#D4AF37]/60 bg-gradient-to-r from-[#7B1E2B] to-[#5E141F] text-white shadow-md shadow-[#7B1E2B]/20 hover:from-[#8F2433] hover:to-[#701926]'
            }`}
          >
            <Ticket className="h-4 w-4 text-[#F3D88C]" />
            {isPast ? 'Started' : isSoldOut ? 'Sold Out' : 'Book'}
          </button>
        </div>

        {isAdmin && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
            <button
              type="button"
              onClick={() => onAddSeats(event)}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#D4AF37]/60 bg-[#D4AF37]/10 px-2.5 py-1.5 text-xs font-semibold text-[#8A610C] transition hover:bg-[#D4AF37]/20"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Add Seats
            </button>
            <button
              type="button"
              onClick={() => onEdit(event)}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition hover:border-[#7B1E2B] hover:text-[#7B1E2B]"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => onDelete(event)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#7B1E2B]/30 bg-[#7B1E2B]/5 px-2.5 py-1.5 text-xs font-semibold text-[#7B1E2B] transition hover:bg-[#7B1E2B] hover:text-white"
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
