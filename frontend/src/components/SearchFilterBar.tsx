import React from 'react';
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import type { EventSearchParams } from '../types';

interface SearchFilterBarProps {
  filters: EventSearchParams;
  isAdmin: boolean;
  searching?: boolean;
  onChange: (next: EventSearchParams) => void;
  onSearch: (e: React.FormEvent) => void;
  onReset: () => void;
}

export const SearchFilterBar: React.FC<SearchFilterBarProps> = ({
  filters,
  isAdmin,
  searching = false,
  onChange,
  onSearch,
  onReset
}) => {
  const update = (key: keyof EventSearchParams, value: string | boolean) => {
    onChange({ ...filters, [key]: value });
  };

  return (
    <form
      onSubmit={onSearch}
      className="rounded-2xl border border-[#D4AF37]/40 bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#4A0E17]">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#B8860B]" />
          <span>Search &amp; Filter Events</span>
          {searching && (
            <span className="text-xs font-medium text-[#9A7216]">
              Updating...
            </span>
          )}
        </div>
        {isAdmin && (
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-600">
            <input
              type="checkbox"
              checked={Boolean(filters.includePast)}
              onChange={(e) => update('includePast', e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 accent-[#7B1E2B]"
            />
            Include past events
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative min-w-0 sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#B8860B]" />
          <input
            type="text"
            value={filters.q || ''}
            onChange={(e) => update('q', e.target.value)}
            placeholder="Search name, venue, code..."
            className="w-full min-w-0 rounded-xl border border-stone-300 bg-white py-2 pl-9 pr-3 text-sm text-stone-900 placeholder-stone-400 focus:border-[#7B1E2B] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25"
          />
        </div>
        <input
          type="text"
          value={filters.venue || ''}
          onChange={(e) => update('venue', e.target.value)}
          placeholder="Filter by venue..."
          className="w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder-stone-400 focus:border-[#7B1E2B] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25"
        />
        <select
          value={filters.category || ''}
          onChange={(e) => update('category', e.target.value)}
          className="w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25"
        >
          <option value="">All Categories</option>
          <option value="concert">Concert</option>
          <option value="conference">Conference</option>
          <option value="hall">Hall</option>
          <option value="sports">Sports</option>
          <option value="theatre">Theatre</option>
        </select>

        <div className="grid min-w-0 grid-cols-2 gap-2">
          <input
            type="number"
            min="0"
            step="0.01"
            value={filters.minPrice || ''}
            onChange={(e) => update('minPrice', e.target.value)}
            placeholder="Min $"
            className="w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder-stone-400 focus:border-[#7B1E2B] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={filters.maxPrice || ''}
            onChange={(e) => update('maxPrice', e.target.value)}
            placeholder="Max $"
            className="w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder-stone-400 focus:border-[#7B1E2B] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25"
          />
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid w-full grid-cols-1 gap-2.5 sm:w-auto sm:grid-cols-2 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="w-10 shrink-0 text-xs font-medium text-stone-500">
              From
            </span>
            <input
              type="date"
              value={filters.startDate || ''}
              onChange={(e) => update('startDate', e.target.value)}
              className="w-full min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
            />
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <span className="w-10 shrink-0 text-xs font-medium text-stone-500">
              To
            </span>
            <input
              type="date"
              value={filters.endDate || ''}
              onChange={(e) => update('endDate', e.target.value)}
              className="w-full min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-stone-50 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-100 hover:text-[#7B1E2B]"
          >
            <RotateCcw className="h-4 w-4 shrink-0" />
            <span>Reset</span>
          </button>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#D4AF37]/50 bg-[#7B1E2B] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#611520] sm:px-5"
          >
            <Search className="h-4 w-4 shrink-0 text-[#F3D88C]" />
            <span>Apply Filters</span>
          </button>
        </div>
      </div>
    </form>
  );
};
