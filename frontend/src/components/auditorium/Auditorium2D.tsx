import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Accessibility, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { EventItem, EventSeatItem } from '../../types';
import {
  groupLayoutRowsByTier,
  type AuditoriumLayout,
  type SeatLayoutNode,
  type SeatTier
} from './seatLayout3D';

interface Auditorium2DProps {
  event: EventItem;
  layout: AuditoriumLayout;
  selectedIds: number[];
  activeTierFilter: SeatTier | 'ALL';
  reducedMotion: boolean;
  onSelectTier?: (tier: SeatTier | 'ALL') => void;
  onToggleSeat: (seat: EventSeatItem) => void;
}

const TIER_HEADER_TITLES: Record<SeatTier, string> = {
  VIP: 'PREMIUM · VIP',
  Gold: 'GOLD',
  Standard: 'REGULAR · STANDARD'
};

function extractSeatNumber(label: string): string {
  const match = /\d+$/.exec(label.trim());
  return match ? match[0] : label;
}

export const Auditorium2D: React.FC<Auditorium2DProps> = ({
  event,
  layout,
  selectedIds,
  activeTierFilter,
  reducedMotion,
  onSelectTier,
  onToggleSeat
}) => {
  const [zoom, setZoom] = useState(1);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const rowsByTier = useMemo(() => groupLayoutRowsByTier(layout.nodes), [layout.nodes]);

  const renderSeatButton = (node: SeatLayoutNode) => {
    const isSelected = selectedSet.has(node.seat.id);
    const isAvailable = node.seat.status === 'AVAILABLE';
    const isHeldByMe =
      node.seat.status === 'HELD' && Boolean(node.seat.heldByCurrentUser);
    const isBooked = node.seat.status === 'BOOKED';
    const isDimmed = activeTierFilter !== 'ALL' && activeTierFilter !== node.tier;

    let seatColors =
      'bg-[#929BA7] border-[#64748B] border-b-[#525D6D] text-white cursor-not-allowed';
    if (isSelected) {
      seatColors =
        'bg-[#3478F6] border-[#1D4ED8] border-b-[#1E40AF] text-white ring-2 ring-[#3478F6]/45 shadow-md scale-110 z-10';
    } else if (isAvailable) {
      seatColors =
        'bg-[#20A879] border-[#157956] border-b-[#0F5E42] text-white hover:bg-[#3478F6] hover:border-[#1D4ED8] hover:scale-105 cursor-pointer shadow-sm';
    } else if (isHeldByMe) {
      seatColors =
        'bg-[#E5AC35] border-[#B88A46] border-b-[#8B672B] text-[#273449] cursor-not-allowed';
    } else if (isBooked) {
      seatColors =
        'bg-[#D96B78] border-[#B44A58] border-b-[#8C333F] text-white cursor-not-allowed';
    }

    return (
      <button
        key={node.seat.id}
        type="button"
        disabled={!isAvailable}
        data-seat-id={node.seat.id}
        data-seat-label={node.seat.seatLabel}
        data-seat-tier={node.tier}
        data-seat-wing={node.wing}
        data-selected={isSelected}
        aria-pressed={isSelected}
        aria-label={`Seat ${node.seat.seatLabel}, ${node.tier} ${node.wing} section, $${node.price.toFixed(2)}, ${
          isSelected
            ? 'selected'
            : isAvailable
            ? 'available'
            : isHeldByMe
            ? 'held by you'
            : node.seat.status.toLowerCase()
        }`}
        title={`Seat ${node.seat.seatLabel} · ${node.tier} · $${node.price.toFixed(2)} (${node.seat.status})`}
        onClick={() => onToggleSeat(node.seat)}
        style={{ opacity: isDimmed && !isSelected ? 0.42 : 1 }}
        className={`relative flex h-7 w-7 shrink-0 flex-col items-center justify-center rounded-t-md rounded-b-[4px] border border-b-[3px] text-[10px] font-extrabold leading-none transition sm:h-8 sm:w-8 sm:text-[11px] ${seatColors}`}
      >
        {node.tier === 'VIP' && (
          <span
            className="mb-0.5 h-[2px] w-4 rounded-full bg-[#F3D88C]"
            aria-hidden="true"
          />
        )}
        <span className="inline-flex items-center gap-0.5">
          {extractSeatNumber(node.seat.seatLabel)}
          {node.isAccessible && <Accessibility className="h-2.5 w-2.5 shrink-0" />}
        </span>
      </button>
    );
  };

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.24 }}
      className="relative rounded-2xl border border-[#E2E5E9] bg-white p-3.5 shadow-inner sm:p-4"
      aria-label="Cinema-style 2D seating layout"
    >
      {/* Top Bar: Wing Quick Summary + Zoom Controls */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
          <span className="rounded-md bg-[#F5F2EA] px-2 py-0.5 text-[#273449]">
            LEFT BLOCK
          </span>
          <span>&middot;</span>
          <span className="rounded-md bg-[#F5F2EA] px-2 py-0.5 text-[#273449]">
            CENTER BLOCK
          </span>
          <span>&middot;</span>
          <span className="rounded-md bg-[#F5F2EA] px-2 py-0.5 text-[#273449]">
            RIGHT BLOCK
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
            aria-label="Zoom out 2D map"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E2E5E9] bg-[#F5F2EA] text-[#273449] transition hover:border-[#B88A46]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.15).toFixed(2)))}
            aria-label="Zoom in 2D map"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E2E5E9] bg-[#F5F2EA] text-[#273449] transition hover:border-[#B88A46]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          {zoom !== 1 && (
            <button
              type="button"
              onClick={() => setZoom(1)}
              aria-label="Reset 2D map zoom"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#E2E5E9] bg-[#F5F2EA] px-2 text-[10px] font-bold text-[#273449] transition hover:border-[#B88A46]"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Cinema Seating Map matching Reference Image Structure */}
      <div className="overflow-x-auto rounded-xl border border-[#E2E5E9] bg-[#7B1E2B]/[0.03] px-3 py-4 sm:px-6 sm:py-5">
        <div
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top center'
          }}
          className="mx-auto flex min-w-max flex-col items-center transition-transform duration-150"
        >
          {/* Curved Glowing Cinema Screen Arc + Spotlight Wash */}
          <div className="mb-6 flex w-full max-w-[540px] flex-col items-center">
            <svg
              viewBox="0 0 540 52"
              className="h-12 w-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="cinemaScreenCone" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#B88A46" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#B88A46" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M 48 16 Q 270 0 492 16 L 532 52 L 8 52 Z"
                fill="url(#cinemaScreenCone)"
              />
              <path
                d="M 48 16 Q 270 0 492 16"
                fill="none"
                stroke="#7B1E2B"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <path
                d="M 52 16 Q 270 1 488 16"
                fill="none"
                stroke="#C49A52"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
            <p className="-mt-4 text-center text-sm font-extrabold uppercase tracking-[0.28em] text-[#B88A46]">
              SCREEN
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-[#64748B]">
              {event.name} &middot; Stage / Eyes This Way
            </p>
          </div>

          {/* Cinema Tier Blocks (VIP -> Gold -> Standard) */}
          <div className="flex flex-col items-center gap-6">
            {rowsByTier.map((section) => {
              const isSelectedTier = activeTierFilter === section.tier;
              return (
                <div
                  key={section.tier}
                  className="flex flex-col items-center gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onSelectTier?.(isSelectedTier ? 'ALL' : section.tier)
                    }
                    className={`rounded-full px-3.5 py-0.5 text-xs font-extrabold uppercase tracking-[0.18em] transition ${
                      isSelectedTier
                        ? 'bg-[#7B1E2B] text-white shadow-sm'
                        : 'text-[#B88A46] hover:bg-[#F5F2EA]'
                    }`}
                  >
                    {TIER_HEADER_TITLES[section.tier]}
                  </button>

                  <div className="flex flex-col items-center gap-2">
                    {section.rows.map((row) => (
                      <div
                        key={`${row.rowLabel}-${row.rowIndex}`}
                        className="flex items-center justify-center gap-2 sm:gap-3"
                      >
                        {/* Left Row Letter */}
                        <span className="w-5 text-right text-xs font-extrabold text-[#273449]">
                          {row.rowLabel}
                        </span>

                        {/* Left Seating Block */}
                        {row.left.length > 0 && (
                          <div className="flex items-center gap-1.5">
                            {row.left.map(renderSeatButton)}
                          </div>
                        )}

                        {/* Left Aisle Gap */}
                        {row.left.length > 0 && (
                          <div className="w-4 sm:w-7" aria-hidden="true" />
                        )}

                        {/* Center Seating Block */}
                        <div className="flex items-center gap-1.5">
                          {row.center.map(renderSeatButton)}
                        </div>

                        {/* Right Aisle Gap */}
                        {row.right.length > 0 && (
                          <div className="w-4 sm:w-7" aria-hidden="true" />
                        )}

                        {/* Right Seating Block */}
                        {row.right.length > 0 && (
                          <div className="flex items-center gap-1.5">
                            {row.right.map(renderSeatButton)}
                          </div>
                        )}

                        {/* Right Row Letter */}
                        <span className="w-5 text-left text-xs font-extrabold text-[#273449]">
                          {row.rowLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <p className="mt-2 text-center text-[11px] font-medium text-[#64748B]">
        Cinema 2D Seating Map synchronized live with the 3D Symphony Hall &amp; backend seat IDs.
      </p>
    </motion.div>
  );
};

