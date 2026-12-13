import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider } from '../src/context/AuthContext';
import { CheckoutModal } from '../src/components/CheckoutModal';
import { api } from '../src/services/api';
import type { EventItem, EventSeatItem } from '../src/types';

const EVENT: EventItem = {
  id: 1,
  eventCode: 'CON-2026-01',
  name: 'Midnight Resonance Symphony',
  venue: 'Grand Philharmonic Hall',
  category: 'concert',
  dateTime: '2027-01-15T19:00:00.000Z',
  ticketPrice: 100,
  seatsAvailable: 18,
  totalSeats: 20,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
};

const TWO_SEATS: EventSeatItem[] = [
  {
    id: 1,
    eventId: 1,
    seatLabel: 'A1',
    status: 'HELD',
    bookingId: 42,
    holdExpiresAt: '2027-01-15T18:05:00.000Z',
    heldByCurrentUser: true
  },
  {
    id: 2,
    eventId: 1,
    seatLabel: 'A2',
    status: 'HELD',
    bookingId: 42,
    holdExpiresAt: '2027-01-15T18:05:00.000Z',
    heldByCurrentUser: true
  }
];

describe('CheckoutModal — Single vs Group Ticket Pass Option', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    localStorage.setItem('eventpulse_token', 'test-jwt');
    localStorage.setItem(
      'eventpulse_user',
      JSON.stringify({
        id: 7,
        name: 'Alex Morgan',
        email: 'user@eventtb.com',
        role: 'user',
        createdAt: '2026-01-01T00:00:00.000Z'
      })
    );
  });

  it('allows selecting Group Ticket (1 QR) for multiple seats and displays the shared QR pass', async () => {
    vi.spyOn(api, 'createPaymentOrder').mockResolvedValueOnce({
      payment: {
        id: 10,
        bookingId: 42,
        razorpayOrderId: 'order_rzp_group123',
        paymentId: null,
        amountPaise: 20000,
        status: 'CREATED',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z'
      },
      keyId: 'rzp_test',
      currency: 'INR',
      mode: 'test_sandbox'
    });

    const simSpy = vi.spyOn(api, 'simulateTestPayment').mockResolvedValueOnce({
      booking: {
        id: 42,
        userId: 7,
        eventId: 1,
        tickets: 2,
        totalPrice: 200,
        bookedAt: '2026-01-01T00:00:00.000Z',
        status: 'confirmed',
        event: EVENT
      },
      tickets: [
        {
          id: 99,
          bookingId: 42,
          bookingSeatId: 1,
          seatLabel: 'A1, A2',
          passType: 'group',
          seatCount: 2,
          ticketCode: 'TKT-GRP-CON-2026-01-ABCD1234',
          qrCodeDataUrl: 'data:image/png;base64,AAA',
          checkedInAt: null,
          status: 'ACTIVE',
          createdAt: '2026-01-01T00:00:00.000Z'
        }
      ]
    });

    render(
      <AuthProvider>
        <CheckoutModal
          holdData={{
            booking: {
              id: 42,
              userId: 7,
              eventId: 1,
              tickets: 2,
              totalPrice: 200,
              bookedAt: '2026-01-01T00:00:00.000Z',
              status: 'pending_payment',
              event: EVENT
            },
            event: EVENT,
            seats: TWO_SEATS,
            holdExpiresAt: new Date(Date.now() + 300_000).toISOString()
          }}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          onViewTickets={vi.fn()}
          onNotify={vi.fn()}
        />
      </AuthProvider>
    );

    const groupBtn = await screen.findByRole('button', { name: /Group Ticket \(1 QR\)/i });
    expect(groupBtn).toBeEnabled();
    fireEvent.click(groupBtn);
    expect(groupBtn).toHaveAttribute('aria-pressed', 'true');

    const payBtn = await screen.findByRole('button', { name: /Pay \$200\.00/i });
    fireEvent.click(payBtn);

    await waitFor(() => {
      expect(simSpy).toHaveBeenCalledWith('test-jwt', {
        bookingId: 42,
        razorpayOrderId: 'order_rzp_group123',
        outcome: 'success',
        ticketMode: 'group'
      });
    });

    expect(await screen.findByText('Group QR Pass')).toBeInTheDocument();
    expect(screen.getByText('Group (2 Seats): A1, A2')).toBeInTheDocument();
  });

  it('releases the pending hold and returns to seat selection when payment is cancelled', async () => {
    vi.spyOn(api, 'createPaymentOrder').mockResolvedValueOnce({
      payment: {
        id: 11,
        bookingId: 42,
        razorpayOrderId: 'order_rzp_cancel',
        paymentId: null,
        amountPaise: 20000,
        status: 'CREATED',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z'
      },
      keyId: 'rzp_test',
      currency: 'INR',
      mode: 'test_sandbox'
    });

    const cancelSpy = vi.spyOn(api, 'cancelBooking').mockResolvedValueOnce({
      booking: {
        id: 42,
        userId: 7,
        eventId: 1,
        tickets: 2,
        totalPrice: 200,
        bookedAt: '2026-01-01T00:00:00.000Z',
        status: 'cancelled',
        event: EVENT
      },
      event: EVENT
    });

    const onClose = vi.fn();
    const onCancelCheckout = vi.fn();

    render(
      <AuthProvider>
        <CheckoutModal
          holdData={{
            booking: {
              id: 42,
              userId: 7,
              eventId: 1,
              tickets: 2,
              totalPrice: 200,
              bookedAt: '2026-01-01T00:00:00.000Z',
              status: 'pending_payment',
              event: EVENT
            },
            event: EVENT,
            seats: TWO_SEATS,
            holdExpiresAt: new Date(Date.now() + 300_000).toISOString()
          }}
          onClose={onClose}
          onCancelCheckout={onCancelCheckout}
          onSuccess={vi.fn()}
          onViewTickets={vi.fn()}
          onNotify={vi.fn()}
        />
      </AuthProvider>
    );

    const cancelBtn = await screen.findByRole('button', { name: /Cancel & Edit Seats/i });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith('test-jwt', 42);
      expect(onCancelCheckout).toHaveBeenCalledTimes(1);
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});

