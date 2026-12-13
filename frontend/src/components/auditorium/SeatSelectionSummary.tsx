import React, { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Clock, Sparkles, Ticket, X } from 'lucide-react';
import type { SeatTier, SelectedSeatItem } from './seatLayout3D';

interface SeatSelectionSummaryProps {
  selectedSeats: SelectedSeatItem[];
  holding: boolean;
  maxSelectable: number;
  isOpenVenue?: boolean;
  reducedMotion: boolean;
  onRemoveSeat: (seatId: number) => void;
  onClearAll: () => void;
  onClose: () => void;
  onHoldAndCheckout: () => void;
}

const TIER_ORDER: SeatTier[] = ['VIP', 'Gold', 'Standard'];

export const SeatSelectionSummary: React.FC<SeatSelectionSummaryProps> = ({
  selectedSeats,
  holding,
  maxSelectable,
  isOpenVenue = false,
  reducedMotion,
  onRemoveSeat,
  onClearAll,
  onClose,
  onHoldAndCheckout
}) => {
  const subtotal = useMemo(
    () => selectedSeats.reduce((sum, s) => sum + s.price, 0),
    [selectedSeats]
  );
  const bookingFee = 0;
  const totalPayable = subtotal + bookingFee;

  const categoryBreakdown = useMemo(() => {
    const map = new Map<SeatTier, { count: number; unitPrice: number; total: number }>();
    for (const s of selectedSeats) {
      const prev = map.get(s.category);
      if (prev) {
        prev.count += 1;
        prev.total += s.price;
      } else {
        map.set(s.category, { count: 1, unitPrice: s.price, total: s.price });
      }
    }
    return TIER_ORDER.filter((tier) => map.has(tier)).map((tier) => ({
      category: tier,
      ...map.get(tier)!
    }));
  }, [selectedSeats]);

  const selectedSectionsLabel = useMemo(() => {
    const sections = Array.from(
      new Set(
        selectedSeats.map(
          (s) => `${s.section.charAt(0).toUpperCase()}${s.section.slice(1)}`
        )
      )
    );
    return sections.join(', ');
  }, [selectedSeats]);

  const selectedSeatLabels = useMemo(
    () => selectedSeats.map((s) => s.seatLabel).join(', '),
    [selectedSeats]
  );

  return (
    <motion.aside
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.25 }}
      aria-label="Selected seats checkout summary"
      className="flex flex-col justify-between rounded-2xl border border-[#E2E5E9] bg-white p-4 shadow-lg shadow-[#7B1E2B]/5"
    >
      <div>
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E5E9] pb-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#B88A46]">
              Checkout Summary
            </p>
            <h3 className="text-base font-extrabold text-[#273449]">
              {selectedSeats.length}{' '}
              {selectedSeats.length === 1 ? 'Ticket' : 'Tickets'} Selected
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            {selectedSeats.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="rounded-lg border border-[#E2E5E9] bg-white px-2 py-1 text-[10px] font-semibold text-[#64748B] transition hover:border-[#7B1E2B] hover:text-[#7B1E2B]"
              >
                Clear
              </button>
            )}
            <span className="inline-flex items-center gap-1 rounded-full border border-[#B88A46]/40 bg-[#F5F2EA] px-2.5 py-1 text-[11px] font-semibold text-[#8B672B]">
              <Clock className="h-3.5 w-3.5 text-[#B88A46]" />
              5:00 hold
            </span>
          </div>
        </div>

        {selectedSeats.length === 0 ? (
          <div className="my-5 rounded-xl border border-dashed border-[#E2E5E9] bg-[#F5F2EA]/70 p-4 text-center">
            <Ticket className="mx-auto mb-1.5 h-6 w-6 text-[#B88A46]" />
            <p className="text-xs font-semibold text-[#273449]">
              {isOpenVenue ? 'No tickets selected yet' : 'No seats selected yet'}
            </p>
            <p className="mt-0.5 text-[11px] text-[#64748B]">
              {isOpenVenue
                ? `Choose how many VIP, Gold, or Standard passes you need (up to ${maxSelectable} per reservation).`
                : `Click any emerald green seat in the 3D auditorium to select up to ${maxSelectable} seats.`}
            </p>
          </div>
        ) : (
          <div className="my-3 space-y-3">
            {/* Selected Sections & Seat Labels Overview */}
            <div className="rounded-xl border border-[#E2E5E9] bg-[#F5F2EA]/65 px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#64748B]">Section(s):</span>
                <span className="font-bold text-[#273449]">{selectedSectionsLabel}</span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-semibold text-[#64748B]">Seats:</span>
                <span
                  data-testid="selected-seat-labels"
                  className="font-extrabold text-[#7B1E2B]"
                >
                  {selectedSeatLabels}
                </span>
              </div>
            </div>

            {/* Individual Selected Seat Cards */}
            <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
              <AnimatePresence initial={false}>
                {selectedSeats.map((item) => (
                  <motion.div
                    key={item.seatId}
                    layout={!reducedMotion}
                    initial={reducedMotion ? false : { opacity: 0, scale: 0.94, x: -8 }}
                    animate={{ opacity: 1, scale: 1, x: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, scale: 0.92, x: 8 }}
                    transition={{ duration: reducedMotion ? 0 : 0.18 }}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E5E9] bg-white px-3 py-2 shadow-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-[#273449]">
                          Seat {item.seatLabel}
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            item.category === 'VIP'
                              ? 'border border-[#C49A52]/60 bg-[#C49A52]/15 text-[#8B672B]'
                              : item.category === 'Gold'
                              ? 'bg-[#F5F2EA] text-[#8B672B]'
                              : 'bg-slate-100 text-[#273449]'
                          }`}
                        >
                          {item.category === 'VIP' && <Sparkles className="h-2.5 w-2.5" />}
                          {item.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B]">
                        {item.section.charAt(0).toUpperCase() + item.section.slice(1)} Section
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#273449]">
                        ${item.price.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveSeat(item.seatId)}
                        aria-label={`Remove seat ${item.seatLabel}`}
                        className="rounded-md p-1 text-[#64748B] transition hover:bg-rose-50 hover:text-[#D96B78]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            {/* Category Price Breakdown */}
            <div
              data-testid="category-breakdown"
              className="space-y-1 rounded-xl border border-[#E2E5E9] bg-[#F5F2EA]/50 px-3 py-2 text-[11px]"
            >
              {categoryBreakdown.map((row) => (
                <div
                  key={row.category}
                  className="flex items-center justify-between text-[#64748B]"
                >
                  <span>
                    <strong className="text-[#273449]">{row.category}</strong>: {row.count} &times; $
                    {row.unitPrice.toFixed(2)}
                  </span>
                  <span className="font-bold text-[#273449]">
                    ${row.total.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-[#E2E5E9] pt-3">
        <div className="mb-3 space-y-1 text-xs">
          <div className="flex items-center justify-between text-[#64748B]">
            <span>Total tickets</span>
            <span className="font-semibold text-[#273449]">{selectedSeats.length}</span>
          </div>
          <div className="flex items-center justify-between text-[#64748B]">
            <span>Subtotal</span>
            <span data-testid="checkout-subtotal" className="font-semibold text-[#273449]">
              ${subtotal.toFixed(2)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[#64748B]">
            <span>Booking fee</span>
            <span className="font-semibold text-[#273449]">
              ${bookingFee.toFixed(2)}
            </span>
          </div>
          <div className="flex items-baseline justify-between border-t border-[#E2E5E9] pt-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-[#273449]">
              Total Payable
            </span>
            <span
              data-testid="checkout-total-amount"
              className="text-xl font-extrabold text-[#4A0E17]"
            >
              ${totalPayable.toFixed(2)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E2E5E9] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#273449] transition hover:bg-[#F5F2EA]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedSeats.length === 0 || holding}
            onClick={onHoldAndCheckout}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/60 bg-gradient-to-r from-[#7B1E2B] to-[#5E141F] px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-[#7B1E2B]/20 transition hover:from-[#8F2433] hover:to-[#701926] disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
          >
            <span>{holding ? 'Reserving...' : 'Continue to Payment'}</span>
            <ArrowRight className="h-4 w-4 text-[#F3D88C]" />
          </button>
        </div>
      </div>
    </motion.aside>
  );
};
