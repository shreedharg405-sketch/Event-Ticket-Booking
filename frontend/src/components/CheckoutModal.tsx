import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  QrCode,
  ShieldCheck,
  X,
  XCircle
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { BookingItem, EventItem, EventSeatItem, PaymentItem, TicketItem } from '../types';

interface CheckoutModalProps {
  holdData: {
    booking: BookingItem;
    event: EventItem;
    seats: EventSeatItem[];
    holdExpiresAt: string;
  };
  onClose: () => void;
  onSuccess: () => void;
  onViewTickets: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  holdData,
  onClose,
  onSuccess,
  onViewTickets,
  onNotify
}) => {
  const { token } = useAuth();
  const [payment, setPayment] = useState<PaymentItem | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [confirmedTickets, setConfirmedTickets] = useState<TicketItem[] | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.floor((new Date(holdData.holdExpiresAt).getTime() - Date.now()) / 1000))
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = Math.max(
        0,
        Math.floor((new Date(holdData.holdExpiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(next);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [holdData.holdExpiresAt]);

  useEffect(() => {
    let active = true;
    const initOrder = async () => {
      if (!token) return;
      setLoadingOrder(true);
      try {
        const res = await api.createPaymentOrder(token, holdData.booking.id);
        if (active) setPayment(res.payment);
      } catch (err) {
        if (active) {
          onNotify(
            'error',
            err instanceof Error ? err.message : 'Failed to initialize Razorpay order'
          );
        }
      } finally {
        if (active) setLoadingOrder(false);
      }
    };
    initOrder();
    return () => {
      active = false;
    };
  }, [token, holdData.booking.id, onNotify]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const isExpired = secondsLeft <= 0;

  const handlePaymentOutcome = async (outcome: 'success' | 'failure') => {
    if (!token || !payment) return;
    setProcessing(true);
    try {
      const result = await api.simulateTestPayment(token, {
        bookingId: holdData.booking.id,
        razorpayOrderId: payment.razorpayOrderId,
        outcome
      });

      if (outcome === 'failure' || result.failed) {
        onNotify('error', result.message || 'Payment failed and seats were released');
        onSuccess();
        onClose();
        return;
      }

      setConfirmedTickets(result.tickets || []);
      onNotify('success', 'Payment verified! Digital QR tickets issued.');
      onSuccess();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Payment verification failed'
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 sm:p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#D4AF37]/60 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#B8860B]">
              Razorpay Test Checkout
            </span>
            <h2 className="mt-0.5 text-xl font-bold text-[#4A0E17]">
              {confirmedTickets ? 'Booking Confirmed!' : 'Complete Your Payment'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {confirmedTickets ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
              <div className="text-sm">
                <p className="font-bold">Payment Verified &amp; Seats Booked</p>
                <p className="text-xs text-emerald-700">
                  {confirmedTickets.length} unique QR ticket(s) generated for{' '}
                  {holdData.event.name}.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {confirmedTickets.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-col items-center rounded-xl border border-[#D4AF37]/50 bg-stone-50 p-3 text-center"
                >
                  <img
                    src={t.qrCodeDataUrl}
                    alt={`QR for seat ${t.seatLabel}`}
                    className="h-28 w-28 rounded-lg border border-stone-200 bg-white p-1"
                  />
                  <span className="mt-2 rounded-full bg-[#7B1E2B] px-2.5 py-0.5 text-xs font-bold text-white">
                    Seat {t.seatLabel}
                  </span>
                  <span className="mt-1 font-mono text-[10px] text-stone-500">
                    {t.ticketCode}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-100"
              >
                Close
              </button>
              <button
                type="button"
                onClick={onViewTickets}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/60 bg-[#7B1E2B] px-5 py-2 text-sm font-semibold text-white hover:bg-[#611520]"
              >
                <QrCode className="h-4 w-4 text-[#F3D88C]" />
                View My QR Tickets
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm font-semibold ${
                isExpired
                  ? 'border-[#7B1E2B]/40 bg-[#7B1E2B]/10 text-[#7B1E2B]'
                  : 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#8A610C]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Clock className="h-4 w-4" />
                {isExpired ? 'Seat Hold Expired' : 'Seat Hold Timer'}
              </span>
              <span className="font-mono text-base font-bold">
                {mins}:{secs}
              </span>
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm">
              <p className="font-bold text-stone-900">{holdData.event.name}</p>
              <p className="mt-1 text-xs text-stone-500">
                Seats Held:{' '}
                <strong className="text-[#4A0E17]">
                  {holdData.seats.map((s) => s.seatLabel).join(', ')}
                </strong>
              </p>
              {payment && (
                <p className="mt-1 font-mono text-xs text-stone-500">
                  Order ID: {payment.razorpayOrderId}
                </p>
              )}
              <div className="mt-3 flex items-center justify-between border-t border-stone-200 pt-2.5">
                <span className="font-medium text-stone-600">Total Payable</span>
                <span className="text-xl font-extrabold text-[#4A0E17]">
                  ${holdData.booking.totalPrice.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-stone-200 bg-white p-3 text-xs text-stone-500">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#B8860B]" />
              <span>
                Test Mode payment signature is verified server-side via HMAC-SHA256
                before seats are marked <strong>BOOKED</strong> and QR tickets are issued.
              </span>
            </div>

            {loadingOrder ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="h-6 w-6 animate-spin text-[#7B1E2B]" />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={processing || isExpired || !payment}
                  onClick={() => handlePaymentOutcome('failure')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#7B1E2B]/35 bg-[#7B1E2B]/5 px-4 py-2.5 text-sm font-semibold text-[#7B1E2B] transition hover:bg-[#7B1E2B]/15 disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" />
                  Simulate Failure
                </button>
                <button
                  type="button"
                  disabled={processing || isExpired || !payment}
                  onClick={() => handlePaymentOutcome('success')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/60 bg-[#7B1E2B] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-[#7B1E2B]/20 transition hover:bg-[#611520] disabled:opacity-50"
                >
                  <CreditCard className="h-4 w-4 text-[#F3D88C]" />
                  {processing ? 'Verifying...' : 'Pay & Issue QR Tickets'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

