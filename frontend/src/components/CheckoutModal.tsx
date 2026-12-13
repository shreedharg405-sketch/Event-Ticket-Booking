import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  QrCode,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Ticket,
  Users,
  Wallet,
  X,
  XCircle
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBackNavigation } from '../hooks/useBackNavigation';
import { api } from '../services/api';
import type {
  BookingItem,
  EventItem,
  EventSeatItem,
  PaymentItem,
  TicketItem,
  TicketPassMode
} from '../types';

type PaymentMethod = 'upi' | 'card' | 'netbanking' | 'wallet';

interface CheckoutModalProps {
  holdData: {
    booking: BookingItem;
    event: EventItem;
    seats: EventSeatItem[];
    holdExpiresAt: string;
  };
  onClose: () => void;
  onCancelCheckout?: () => void;
  onSuccess: () => void;
  onViewTickets: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  holdData,
  onClose,
  onCancelCheckout,
  onSuccess,
  onViewTickets,
  onNotify
}) => {
  const { token } = useAuth();
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [payment, setPayment] = useState<PaymentItem | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmedTickets, setConfirmedTickets] = useState<TicketItem[] | null>(
    null
  );

  const handleCloseOrCancel = async () => {
    if (confirmedTickets) {
      onClose();
      return;
    }
    if (cancelling || processing) return;
    setCancelling(true);
    try {
      if (token) {
        await api.cancelBooking(token, holdData.booking.id);
      }
    } catch {
      // Hold may already be released or expired; still return to seat selection.
    } finally {
      setCancelling(false);
    }
    if (onCancelCheckout) {
      onCancelCheckout();
    } else {
      onClose();
    }
  };

  useBackNavigation(true, () => {
    void handleCloseOrCancel();
  });
  const [flippedTicketIds, setFlippedTicketIds] = useState<Record<number, boolean>>(
    {}
  );

  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>('upi');
  const [ticketMode, setTicketMode] = useState<TicketPassMode>('individual');
  const hasMultipleSeats = holdData.seats.length > 1;
  const effectiveTicketMode: TicketPassMode = hasMultipleSeats ? ticketMode : 'individual';
  const [upiId, setUpiId] = useState('success@razorpay');
  const [cardNumber, setCardNumber] = useState('4111 1111 1111 1111');
  const [cardExpiry, setCardExpiry] = useState('12/28');
  const [cardCvv, setCardCvv] = useState('123');
  const [bankName, setBankName] = useState('HDFC Bank');
  const [walletProvider, setWalletProvider] = useState('PhonePe Wallet');

  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(
      0,
      Math.floor((new Date(holdData.holdExpiresAt).getTime() - Date.now()) / 1000)
    )
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = Math.max(
        0,
        Math.floor(
          (new Date(holdData.holdExpiresAt).getTime() - Date.now()) / 1000
        )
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
            err instanceof Error
              ? err.message
              : 'Failed to initialize Razorpay order'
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

  const paymentSummaryLabel = () => {
    if (selectedMethod === 'upi') return `UPI (${upiId || 'success@razorpay'})`;
    if (selectedMethod === 'card') {
      const last4 = cardNumber.replace(/\s+/g, '').slice(-4) || '1111';
      return `Card ending •••• ${last4}`;
    }
    if (selectedMethod === 'netbanking') return `NetBanking (${bankName})`;
    return `Wallet (${walletProvider})`;
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedMethod === 'upi' && !upiId.includes('@')) {
      onNotify('error', 'Please enter a valid UPI ID (e.g., name@upi)');
      return;
    }
    if (
      selectedMethod === 'card' &&
      cardNumber.replace(/\s+/g, '').length < 12
    ) {
      onNotify('error', 'Please enter a valid test card number');
      return;
    }
    await handlePaymentOutcome('success');
  };

  const handlePaymentOutcome = async (outcome: 'success' | 'failure') => {
    if (!token || !payment) return;
    setProcessing(true);
    try {
      const result = await api.simulateTestPayment(token, {
        bookingId: holdData.booking.id,
        razorpayOrderId: payment.razorpayOrderId,
        outcome,
        ticketMode: effectiveTicketMode
      });

      if (outcome === 'failure' || result.failed) {
        onNotify(
          'error',
          result.message || 'Payment failed and seats were released'
        );
        onSuccess();
        if (onCancelCheckout) {
          onCancelCheckout();
        } else {
          onClose();
        }
        return;
      }

      setConfirmedTickets(result.tickets || []);
      onNotify(
        'success',
        effectiveTicketMode === 'group'
          ? `Paid via ${paymentSummaryLabel()}! Group QR pass issued for ${holdData.seats.length} seats.`
          : `Paid via ${paymentSummaryLabel()}! Digital QR tickets issued.`
      );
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

  const methodOptions: {
    id: PaymentMethod;
    label: string;
    sub: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'upi',
      label: 'UPI',
      sub: 'GPay, PhonePe, Paytm',
      icon: <Smartphone className="h-4 w-4" />
    },
    {
      id: 'card',
      label: 'Card',
      sub: 'Credit / Debit Card',
      icon: <CreditCard className="h-4 w-4" />
    },
    {
      id: 'netbanking',
      label: 'NetBanking',
      sub: 'All Indian Banks',
      icon: <Building2 className="h-4 w-4" />
    },
    {
      id: 'wallet',
      label: 'Wallets',
      sub: 'PhonePe, Amazon Pay',
      icon: <Wallet className="h-4 w-4" />
    }
  ];

  const toggleTicketFlip = (ticketId: number) => {
    setFlippedTicketIds((prev) => ({ ...prev, [ticketId]: !prev[ticketId] }));
  };

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={prefersReducedMotion ? undefined : { opacity: 0 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 sm:p-4 backdrop-blur-sm"
    >
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.26, ease: 'easeOut' }}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#D4AF37]/60 bg-white p-5 shadow-2xl sm:p-6"
      >
        <div className="mb-4 flex items-start justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#B8860B]">
              Razorpay Test Checkout
            </span>
            <h2 className="mt-0.5 text-xl font-bold text-[#4A0E17]">
              {confirmedTickets
                ? 'Booking Confirmed!'
                : 'Select Payment Method'}
            </h2>
          </div>
          <button
            type="button"
            disabled={cancelling || processing}
            onClick={() => {
              void handleCloseOrCancel();
            }}
            aria-label="Close checkout"
            className="rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700 disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <AnimatePresence mode="wait">
          {confirmedTickets ? (
            <motion.div
              key="payment-success"
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.35, ease: 'easeOut' }}
              className="space-y-4"
            >
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  type: 'spring',
                  stiffness: 280,
                  damping: 20,
                  delay: prefersReducedMotion ? 0 : 0.05
                }}
                className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 shadow-sm"
              >
                <motion.div
                  initial={prefersReducedMotion ? false : { scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 16 }}
                >
                  <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600" />
                </motion.div>
                <div className="text-sm">
                  <p className="inline-flex items-center gap-1.5 font-bold">
                    Payment Verified &amp; Seats Booked
                    <Sparkles className="h-3.5 w-3.5 text-[#B8860B]" />
                  </p>
                  <p className="text-xs text-emerald-700">
                    Paid via <strong>{paymentSummaryLabel()}</strong>.{' '}
                    {confirmedTickets.length === 1 &&
                    (confirmedTickets[0].passType === 'group' ||
                      (confirmedTickets[0].seatCount ?? 1) > 1)
                      ? `1 Group QR pass issued covering ${
                          confirmedTickets[0].seatCount ?? holdData.seats.length
                        } seats. Tap the pass to flip.`
                      : `${confirmedTickets.length} QR ticket(s) issued. Tap a pass to flip.`}
                  </p>
                </div>
              </motion.div>

              <div
                className={`grid gap-3 ${
                  confirmedTickets.length === 1
                    ? 'mx-auto max-w-xs grid-cols-1'
                    : 'grid-cols-1 sm:grid-cols-2'
                }`}
              >
                {confirmedTickets.map((t, idx) => {
                  const isFlipped = Boolean(flippedTicketIds[t.id]);
                  const isGroupPass =
                    t.passType === 'group' || (t.seatCount ?? 1) > 1;
                  const seatBadgeText = isGroupPass
                    ? `Group (${t.seatCount ?? holdData.seats.length} Seats): ${t.seatLabel}`
                    : `Seat ${t.seatLabel}`;
                  return (
                    <motion.div
                      key={t.id}
                      initial={
                        prefersReducedMotion ? false : { opacity: 0, y: 18, rotateX: -12 }
                      }
                      animate={{
                        opacity: 1,
                        y: 0,
                        rotateX: 0,
                        rotateY: prefersReducedMotion ? 0 : isFlipped ? 180 : 0
                      }}
                      transition={{
                        duration: prefersReducedMotion ? 0 : 0.45,
                        delay: prefersReducedMotion ? 0 : idx * 0.08
                      }}
                      style={{ transformStyle: 'preserve-3d' }}
                      onClick={() => toggleTicketFlip(t.id)}
                      role="button"
                      tabIndex={0}
                      aria-label={`Digital QR ticket for ${
                        isGroupPass ? `Group Seats ${t.seatLabel}` : `Seat ${t.seatLabel}`
                      }, click to flip`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleTicketFlip(t.id);
                        }
                      }}
                      className="cursor-pointer rounded-xl border border-[#D4AF37]/60 bg-gradient-to-b from-stone-50 to-white p-3.5 text-center shadow-sm transition hover:border-[#7B1E2B]"
                    >
                      {!isFlipped ? (
                        <div className="flex flex-col items-center">
                          <img
                            src={t.qrCodeDataUrl}
                            alt={`QR for ${seatBadgeText}`}
                            className="h-28 w-28 rounded-lg border border-stone-200 bg-white p-1 shadow-inner"
                          />
                          {isGroupPass && (
                            <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/60 bg-[#D4AF37]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#8A610C]">
                              <Users className="h-3 w-3" />
                              Group QR Pass
                            </span>
                          )}
                          <span className="mt-2 rounded-full bg-[#7B1E2B] px-2.5 py-0.5 text-xs font-bold text-white">
                            {seatBadgeText}
                          </span>
                          <span className="mt-1 font-mono text-[10px] text-stone-500">
                            {t.ticketCode}
                          </span>
                          <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#8A610C]">
                            <RotateCw className="h-2.5 w-2.5" />
                            Tap for pass details
                          </span>
                        </div>
                      ) : (
                        <div
                          style={{
                            transform: prefersReducedMotion ? undefined : 'rotateY(180deg)'
                          }}
                          className="flex min-h-[168px] flex-col items-center justify-center space-y-1.5 text-xs"
                        >
                          <span className="rounded-full border border-[#D4AF37]/60 bg-[#D4AF37]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#8A610C]">
                            {isGroupPass ? 'Verified Group Pass' : 'Verified Digital Pass'}
                          </span>
                          <p className="font-bold text-[#4A0E17]">{holdData.event.name}</p>
                          <p className="text-[11px] text-stone-600">
                            {holdData.event.venue}
                          </p>
                          <p className="font-bold text-stone-900">
                            {seatBadgeText} &middot; {t.status}
                          </p>
                          <p className="font-mono text-[10px] text-stone-500">
                            {t.ticketCode}
                          </p>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#7B1E2B]">
                            <RotateCw className="h-2.5 w-2.5" />
                            Tap to view QR
                          </span>
                        </div>
                      )}
                    </motion.div>
                  );
                })}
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
            </motion.div>
          ) : (
            <motion.form
              key="payment-form"
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0 }}
              onSubmit={handlePaySubmit}
              className="space-y-4"
            >
            <div
              className={`flex items-center justify-between rounded-xl border px-4 py-2 text-xs font-semibold sm:text-sm ${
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

            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-stone-900">
                    {holdData.event.name}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Seats:{' '}
                    <strong className="text-[#4A0E17]">
                      {holdData.seats.map((s) => s.seatLabel).join(', ')}
                    </strong>
                  </p>
                </div>
                <span className="text-lg font-extrabold text-[#4A0E17]">
                  ${holdData.booking.totalPrice.toFixed(2)}
                </span>
              </div>
              {payment && (
                <p className="mt-1.5 font-mono text-[11px] text-stone-400">
                  Order: {payment.razorpayOrderId}
                </p>
              )}
            </div>

            {/* QR Pass Format: Single Tickets vs Group Ticket */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">
                QR Pass Option
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  aria-pressed={effectiveTicketMode === 'individual'}
                  onClick={() => setTicketMode('individual')}
                  className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                    effectiveTicketMode === 'individual'
                      ? 'border-[#D4AF37] bg-[#7B1E2B] text-white shadow-sm'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-[#7B1E2B]/50'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      effectiveTicketMode === 'individual'
                        ? 'bg-white/15 text-[#F3D88C]'
                        : 'bg-stone-100 text-[#7B1E2B]'
                    }`}
                  >
                    <Ticket className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold">Single Tickets</p>
                    <p
                      className={`truncate text-[10px] ${
                        effectiveTicketMode === 'individual'
                          ? 'text-[#F3D88C]'
                          : 'text-stone-400'
                      }`}
                    >
                      {holdData.seats.length} separate QR{' '}
                      {holdData.seats.length === 1 ? 'pass' : 'passes'}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={!hasMultipleSeats}
                  aria-pressed={effectiveTicketMode === 'group'}
                  onClick={() => setTicketMode('group')}
                  className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    effectiveTicketMode === 'group'
                      ? 'border-[#D4AF37] bg-[#7B1E2B] text-white shadow-sm'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-[#7B1E2B]/50'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      effectiveTicketMode === 'group'
                        ? 'bg-white/15 text-[#F3D88C]'
                        : 'bg-stone-100 text-[#7B1E2B]'
                    }`}
                  >
                    <Users className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold">Group Ticket (1 QR)</p>
                    <p
                      className={`truncate text-[10px] ${
                        effectiveTicketMode === 'group'
                          ? 'text-[#F3D88C]'
                          : 'text-stone-400'
                      }`}
                    >
                      {hasMultipleSeats
                        ? `1 shared QR for all ${holdData.seats.length} seats`
                        : 'Requires 2+ seats'}
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">
                Choose Payment Option
              </p>
              <div className="grid grid-cols-2 gap-2">
                {methodOptions.map((m) => {
                  const active = selectedMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMethod(m.id)}
                      className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                        active
                          ? 'border-[#D4AF37] bg-[#7B1E2B] text-white shadow-sm'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-[#7B1E2B]/50'
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          active
                            ? 'bg-white/15 text-[#F3D88C]'
                            : 'bg-stone-100 text-[#7B1E2B]'
                        }`}
                      >
                        {m.icon}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold">{m.label}</p>
                        <p
                          className={`truncate text-[10px] ${
                            active ? 'text-[#F3D88C]' : 'text-stone-400'
                          }`}
                        >
                          {m.sub}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Method-specific details */}
            <div className="rounded-xl border border-[#D4AF37]/40 bg-stone-50/70 p-3.5">
              {selectedMethod === 'upi' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    UPI ID / VPA (Test Mode)
                  </label>
                  <input
                    type="text"
                    required
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="yourname@okaxis"
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
                  />
                </div>
              )}

              {selectedMethod === 'card' && (
                <div className="space-y-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-stone-600">
                      Test Card Number
                    </label>
                    <input
                      type="text"
                      required
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      placeholder="4111 1111 1111 1111"
                      className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-stone-600">
                        Expiry
                      </label>
                      <input
                        type="text"
                        required
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(e.target.value)}
                        placeholder="12/28"
                        className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-stone-600">
                        CVV
                      </label>
                      <input
                        type="password"
                        required
                        maxLength={4}
                        value={cardCvv}
                        onChange={(e) => setCardCvv(e.target.value)}
                        placeholder="123"
                        className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {selectedMethod === 'netbanking' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    Select Bank
                  </label>
                  <select
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
                  >
                    <option value="HDFC Bank">HDFC Bank</option>
                    <option value="ICICI Bank">ICICI Bank</option>
                    <option value="State Bank of India">
                      State Bank of India
                    </option>
                    <option value="Axis Bank">Axis Bank</option>
                    <option value="Kotak Mahindra Bank">
                      Kotak Mahindra Bank
                    </option>
                  </select>
                </div>
              )}

              {selectedMethod === 'wallet' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    Select Digital Wallet
                  </label>
                  <select
                    value={walletProvider}
                    onChange={(e) => setWalletProvider(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#7B1E2B] focus:outline-none"
                  >
                    <option value="PhonePe Wallet">PhonePe Wallet</option>
                    <option value="Paytm Wallet">Paytm Wallet</option>
                    <option value="Amazon Pay">Amazon Pay</option>
                    <option value="Mobikwik">Mobikwik</option>
                  </select>
                </div>
              )}
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-stone-200 bg-white p-3 text-xs text-stone-500">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#B8860B]" />
              <span>
                Secured by Razorpay Test Mode. Payment signature is verified on
                the backend before issuing QR tickets.
              </span>
            </div>

            {loadingOrder ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="h-6 w-6 animate-spin text-[#7B1E2B]" />
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="submit"
                  disabled={processing || cancelling || isExpired || !payment}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/60 bg-[#7B1E2B] px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-[#7B1E2B]/20 transition hover:bg-[#611520] disabled:opacity-50"
                >
                  <CreditCard className="h-4 w-4 text-[#F3D88C]" />
                  {processing
                    ? 'Verifying Payment...'
                    : `Pay $${holdData.booking.totalPrice.toFixed(2)} via ${selectedMethod.toUpperCase()}`}
                </button>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={processing || cancelling}
                    onClick={() => {
                      void handleCloseOrCancel();
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37]/50 bg-[#F5F2EA] px-3 py-2 text-xs font-semibold text-[#7B1E2B] transition hover:border-[#7B1E2B] hover:bg-[#7B1E2B]/10 disabled:opacity-50"
                  >
                    {cancelling ? 'Returning...' : 'Cancel & Edit Seats'}
                  </button>
                  <button
                    type="button"
                    disabled={processing || cancelling || isExpired || !payment}
                    onClick={() => handlePaymentOutcome('failure')}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-600 transition hover:border-[#7B1E2B]/40 hover:text-[#7B1E2B] disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Test Payment Failure
                  </button>
                </div>
              </div>
            )}
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
};
