import React from 'react';
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import type { EventSearchParams } from '../types';

interface SearchFilterBarProps {
  filters: EventSearchParams;
  isAdmin: boolean;
  onChange: (next: EventSearchParams) => void;
  onSearch: (e: React.FormEvent) => void;
  onReset: () => void;
}

export const SearchFilterBar: React.FC<SearchFilterBarProps> = ({
  filters,
  isAdmin,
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
      className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg"
    >
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <SlidersHorizontal className="h-4 w-4 text-indigo-400" />
          <span>Search &amp; Filter Events</span>
        </div>
        {isAdmin && (
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={Boolean(filters.includePast)}
              onChange={(e) => update('includePast', e.target.checked)}
              className="h-4 w-4 rounded border-slate-700 bg-slate-950 text-indigo-600 focus:ring-indigo-500"
            />
            Include past events
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input
          type="text"
          value={filters.name || ''}
          onChange={(e) => update('name', e.target.value)}
          placeholder="Search event name..."
          className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
        />
        <input
          type="text"
          value={filters.venue || ''}
          onChange={(e) => update('venue', e.target.value)}
          placeholder="Filter by venue..."
          className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
        />
        <select
          value={filters.category || ''}
          onChange={(e) => update('category', e.target.value)}
          className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Categories</option>
          <option value="concert">Concert</option>
          <option value="conference">Conference</option>
          <option value="sports">Sports</option>
          <option value="theatre">Theatre</option>
        </select>

        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min="0"
            step="0.01"
            value={filters.minPrice || ''}
            onChange={(e) => update('minPrice', e.target.value)}
            placeholder="Min $"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={filters.maxPrice || ''}
            onChange={(e) => update('maxPrice', e.target.value)}
            placeholder="Max $"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">From</span>
            <input
              type="date"
              value={filters.startDate || ''}
              onChange={(e) => update('startDate', e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">To</span>
            <input
              type="date"
              value={filters.endDate || ''}
              onChange={(e) => update('endDate', e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
          >
            <Search className="h-4 w-4" />
            Apply Filters
          </button>
        </div>
      </div>
    </form>
  );
};

