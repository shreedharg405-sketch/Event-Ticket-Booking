import React from 'react';
import { Minus, Plus, Sparkles, Ticket, Users } from 'lucide-react';
import type { EventItem } from '../../types';
import type { AuditoriumLayout, SeatTier, SelectedSeatItem } from './seatLayout3D';

interface OpenVenueZoneSelectorProps {
  event: EventItem;
  layout: AuditoriumLayout;
  selectedSeats: SelectedSeatItem[];
  maxSelectable: number;
  onChangeTierCount: (tier: SeatTier, nextCount: number) => void;
}

const ZONE_META: Record<
  SeatTier,
  { title: string; subtitle: string; zoneLabel: string; accent: string }
> = {
  VIP: {
    title: 'VIP',
    subtitle: 'Closest open zone right in front of the stage',
    zoneLabel: 'VIP ZONE · FRONT STAGE',
    accent: 'border-[#D4AF37] bg-[#FFF9E8]'
  },
  Gold: {
    title: 'Gold',
    subtitle: 'Central open arena with clear stage sightlines',
    zoneLabel: 'GOLD ZONE · CENTER ARENA',
    accent: 'border-[#D4AF37]/60 bg-white'
  },
  Standard: {
    title: 'Standard',
    subtitle: 'General open ground / rear venue admission',
    zoneLabel: 'STANDARD ZONE · GENERAL OPEN AREA',
    accent: 'border-stone-200 bg-stone-50/70'
  }
};

export const OpenVenueZoneSelector: React.FC<OpenVenueZoneSelectorProps> = ({
  event,
  layout,
  selectedSeats,
  maxSelectable,
  onChangeTierCount
}) => {
  const totalSelected = selectedSeats.length;
  const selectedByTier: Record<SeatTier, number> = {
    VIP: selectedSeats.filter((s) => s.category === 'VIP').length,
    Gold: selectedSeats.filter((s) => s.category === 'Gold').length,
    Standard: selectedSeats.filter((s) => s.category === 'Standard').length
  };

  return (
    <div className="space-y-4">
      {/* Open Place Stage Diagram (No Individual Chairs) */}
      <div className="rounded-2xl border border-[#E2E5E9] bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#B8860B]">
              Open Venue Layout
            </span>
            <p className="text-xs text-[#64748B]">
              Open standing &amp; zone admission around the stage &mdash; choose how many VIP, Gold, or Standard tickets you need below.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/50 bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-semibold text-[#8A610C]">
            <Users className="h-3.5 w-3.5 text-[#B8860B]" />
            Max {maxSelectable} per booking
          </span>
        </div>

        {/* Stage */}
        <div className="relative mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[#D4AF37]/60 bg-gradient-to-b from-[#3B0F1E] to-[#240914] px-4 py-4 text-center text-white shadow-md">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 -bottom-6 h-14 rounded-full bg-[#E5B85C]/25 blur-xl"
          />
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-[#F3D88C]">
            MAIN STAGE
          </p>
          <p className="mt-0.5 text-sm font-extrabold tracking-wide text-white">
            {event.name}
          </p>
        </div>

        {/* Open Zones (VIP -> Gold -> Standard) */}
        <div className="mx-auto mt-3 max-w-2xl space-y-2">
          {(['VIP', 'Gold', 'Standard'] as SeatTier[]).map((tier) => {
            const stats = layout.tierCounts[tier];
            const selectedCount = selectedByTier[tier];
            const meta = ZONE_META[tier];
            const isEmptyTier = stats.total === 0;

            return (
              <div
                key={tier}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 transition ${
                  selectedCount > 0
                    ? 'border-[#7B1E2B] bg-[#7B1E2B]/5 ring-1 ring-[#7B1E2B]/25'
                    : meta.accent
                } ${isEmptyTier ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center gap-2">
                  {tier === 'VIP' && <Sparkles className="h-3.5 w-3.5 text-[#B8860B]" />}
                  <span className="text-xs font-extrabold tracking-wider text-[#4A0E17]">
                    {meta.zoneLabel}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  {selectedCount > 0 && (
                    <span className="rounded-full bg-[#7B1E2B] px-2 py-0.5 text-[10px] font-bold text-white">
                      {selectedCount} selected
                    </span>
                  )}
                  <span className="font-semibold text-stone-600">
                    {stats.available} / {stats.total} left
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Ticket Quantity Selector Cards per Tier */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {(['VIP', 'Gold', 'Standard'] as SeatTier[]).map((tier) => {
          const stats = layout.tierCounts[tier];
          const count = selectedByTier[tier];
          const meta = ZONE_META[tier];
          const canAdd =
            stats.available > count && totalSelected < maxSelectable;
          const canRemove = count > 0;

          return (
            <div
              key={tier}
              data-testid={`open-tier-${tier.toLowerCase()}`}
              className={`flex flex-col justify-between rounded-2xl border p-4 shadow-sm transition ${
                count > 0
                  ? 'border-[#7B1E2B] bg-white ring-2 ring-[#7B1E2B]/15'
                  : 'border-[#E2E5E9] bg-white'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#4A0E17]">
                    <Ticket className="h-4 w-4 text-[#B8860B]" />
                    {meta.title}
                  </span>
                  <span className="text-base font-extrabold text-[#7B1E2B]">
                    ${event.ticketPrice.toFixed(2)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-stone-500">{meta.subtitle}</p>
                <p className="mt-2 text-[11px] font-semibold text-[#8A610C]">
                  {stats.total === 0
                    ? 'Not offered for this event'
                    : stats.available === 0
                    ? 'Sold out'
                    : `${stats.available} ${stats.available === 1 ? 'pass' : 'passes'} available`}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-[#FAF7F2] p-1.5">
                <button
                  type="button"
                  disabled={!canRemove}
                  onClick={() => onChangeTierCount(tier, count - 1)}
                  aria-label={`Decrease ${tier} tickets`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-[#4A0E17] transition hover:border-[#7B1E2B] hover:text-[#7B1E2B] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span
                  data-testid={`tier-count-${tier.toLowerCase()}`}
                  className="min-w-[2rem] text-center text-sm font-extrabold text-[#4A0E17]"
                >
                  {count}
                </span>
                <button
                  type="button"
                  disabled={!canAdd}
                  onClick={() => onChangeTierCount(tier, count + 1)}
                  aria-label={`Increase ${tier} tickets`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF37]/60 bg-[#7B1E2B] text-white transition hover:bg-[#611520] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

