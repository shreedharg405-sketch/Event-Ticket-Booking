import React, { useMemo } from 'react';
import type { EventSeatItem } from '../../types';
import {
  groupLayoutRowsByTier,
  type AuditoriumLayout,
  type SeatLayoutNode,
  type SeatTier
} from './seatLayout3D';

interface KeyboardSeatPickerProps {
  layout: AuditoriumLayout;
  selectedIds: number[];
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onFocusSeat: (seatId: number | null) => void;
  onToggleSeat: (seat: EventSeatItem) => void;
}

const TIER_LABELS: Record<SeatTier, string> = {
  VIP: 'VIP',
  Gold: 'Gold',
  Standard: 'Standard'
};

export const KeyboardSeatPicker: React.FC<KeyboardSeatPickerProps> = ({
  layout,
  selectedIds,
  onKeyDown,
  onFocusSeat,
  onToggleSeat
}) => {
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const rowsByTier = useMemo(() => groupLayoutRowsByTier(layout.nodes), [layout.nodes]);

  const renderSeatButton = (node: SeatLayoutNode) => {
    const isSelected = selectedSet.has(node.seat.id);
    const isAvailable = node.seat.status === 'AVAILABLE';
    const isHeldByMe =
      node.seat.status === 'HELD' && Boolean(node.seat.heldByCurrentUser);

    return (
      <button
        key={node.seat.id}
        type="button"
        data-picker-seat-id={node.seat.id}
        data-picker-wing={node.wing}
        disabled={!isAvailable}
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
        onFocus={() => onFocusSeat(node.seat.id)}
        onBlur={() => onFocusSeat(null)}
        onClick={() => onToggleSeat(node.seat)}
        className={`min-w-[2.15rem] rounded-t-md rounded-b-[4px] border border-b-[2px] px-1.5 py-1 text-[11px] font-bold transition focus:outline-none focus:ring-2 focus:ring-[#B88A46] ${
          isSelected
            ? 'border-[#1D4ED8] bg-[#3478F6] text-white shadow-sm'
            : isAvailable
            ? 'border-[#20A879]/45 bg-[#20A879]/15 text-[#136F50] hover:bg-[#20A879]/25'
            : isHeldByMe
            ? 'border-[#E5AC35] bg-[#E5AC35]/20 text-[#8B672B] cursor-not-allowed'
            : 'border-[#E2E5E9] bg-[#929BA7]/20 text-[#64748B] cursor-not-allowed'
        }`}
      >
        {node.seat.seatLabel}
      </button>
    );
  };

  return (
    <div
      onKeyDown={onKeyDown}
      className="rounded-xl border border-[#E2E5E9] bg-white p-3.5 shadow-sm"
      aria-label="Keyboard accessible seat selector"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#273449]">
          Keyboard Seat Controls (Arrow keys &amp; Enter to toggle)
        </p>
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
          <span>Left</span>
          <span className="text-[#B88A46]">&middot;</span>
          <span>Middle</span>
          <span className="text-[#B88A46]">&middot;</span>
          <span>Right</span>
        </div>
      </div>

      <div className="min-h-[300px] sm:min-h-[340px] max-h-[420px] overflow-auto rounded-lg border border-[#E2E5E9]/80 bg-[#7B1E2B]/[0.02] px-3 py-4">
        <div className="mx-auto flex min-w-max flex-col items-center">
          {/* Compact Stage / Screen Orientation Strip */}
          <div className="mb-3 flex w-full max-w-[320px] flex-col items-center">
            <div className="h-1.5 w-full rounded-full bg-gradient-to-r from-transparent via-[#7B1E2B] to-transparent" />
            <span className="mt-1 text-[10px] font-extrabold uppercase tracking-[0.22em] text-[#B88A46]">
              Stage / Screen
            </span>
          </div>

          <div className="flex flex-col items-center gap-4">
            {rowsByTier.map((section) => (
              <div key={section.tier} className="flex flex-col items-center gap-1.5">
                <span className="rounded-full bg-[#F5F2EA] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#7B1E2B]">
                  {TIER_LABELS[section.tier]}
                </span>

                <div className="flex flex-col items-center gap-1.5">
                  {section.rows.map((row) => (
                    <div
                      key={`${row.rowLabel}-${row.rowIndex}`}
                      data-picker-row={row.rowLabel}
                      className="flex items-center justify-center gap-1.5"
                    >
                      <span
                        className="w-4 text-right text-[10px] font-extrabold text-[#64748B]"
                        aria-hidden="true"
                      >
                        {row.rowLabel}
                      </span>

                      {row.left.length > 0 && (
                        <div className="flex items-center gap-1">
                          {row.left.map(renderSeatButton)}
                        </div>
                      )}

                      {row.left.length > 0 && (
                        <div
                          data-picker-aisle="left"
                          className="mx-1 h-5 w-4 shrink-0 border-x border-dashed border-[#B88A46]/30 bg-[#B88A46]/[0.04] sm:w-6"
                          aria-hidden="true"
                        />
                      )}

                      <div className="flex items-center gap-1">
                        {row.center.map(renderSeatButton)}
                      </div>

                      {row.right.length > 0 && (
                        <div
                          data-picker-aisle="right"
                          className="mx-1 h-5 w-4 shrink-0 border-x border-dashed border-[#B88A46]/30 bg-[#B88A46]/[0.04] sm:w-6"
                          aria-hidden="true"
                        />
                      )}

                      {row.right.length > 0 && (
                        <div className="flex items-center gap-1">
                          {row.right.map(renderSeatButton)}
                        </div>
                      )}

                      <span
                        className="w-4 text-left text-[10px] font-extrabold text-[#64748B]"
                        aria-hidden="true"
                      >
                        {row.rowLabel}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

