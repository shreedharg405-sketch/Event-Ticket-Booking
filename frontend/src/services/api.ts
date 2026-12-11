import type {
  AdminBookingsSummary,
  AuthResponse,
  BookingItem,
  EventFormValues,
  EventItem,
  EventSearchParams,
  EventSeatItem,
  PaymentItem,
  TicketItem,
  TicketWithEventItem
} from '../types';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined)
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }

  return data as T;
}

export const api = {
  register(payload: { name: string; email: string; password: string }) {
    return request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  login(payload: { email: string; password: string }) {
    return request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  getEvents(token: string, includePast = false) {
    const query = includePast ? '?includePast=true' : '';
    return request<{ events: EventItem[] }>(`/events${query}`, {}, token);
  },

  searchEvents(token: string, params: EventSearchParams) {
    const query = new URLSearchParams();
    if (params.q) query.set('q', params.q);
    if (params.name) query.set('name', params.name);
    if (params.venue) query.set('venue', params.venue);
    if (params.category) query.set('category', params.category);
    if (params.startDate) query.set('startDate', params.startDate);
    if (params.endDate) query.set('endDate', params.endDate);
    if (params.minPrice) query.set('minPrice', params.minPrice);
    if (params.maxPrice) query.set('maxPrice', params.maxPrice);
    if (params.includePast) query.set('includePast', 'true');

    const qs = query.toString();
    return request<{ events: EventItem[] }>(
      `/events/search${qs ? `?${qs}` : ''}`,
      {},
      token
    );
  },

  getEventSeats(token: string, eventId: number) {
    return request<{ seats: EventSeatItem[] }>(`/events/${eventId}/seats`, {}, token);
  },

  holdSeats(token: string, eventId: number, seatIds: number[]) {
    return request<{
      booking: BookingItem;
      event: EventItem;
      seats: EventSeatItem[];
      holdExpiresAt: string;
    }>(
      `/events/${eventId}/hold-seats`,
      {
        method: 'POST',
        body: JSON.stringify({ seatIds })
      },
      token
    );
  },

  createEvent(token: string, payload: EventFormValues) {
    return request<{ event: EventItem }>(
      '/events',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      },
      token
    );
  },

  updateEvent(token: string, id: number, payload: Partial<EventFormValues>) {
    return request<{ event: EventItem }>(
      `/events/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload)
      },
      token
    );
  },

  deleteEvent(token: string, id: number) {
    return request<{ message: string }>(
      `/events/${id}`,
      {
        method: 'DELETE'
      },
      token
    );
  },

  addSeats(token: string, id: number, seats: number) {
    return request<{ event: EventItem }>(
      `/events/${id}/add-seats`,
      {
        method: 'POST',
        body: JSON.stringify({ seats })
      },
      token
    );
  },

  bookTickets(token: string, eventId: number, tickets: number, seatIds?: number[]) {
    return request<{ booking: BookingItem; event: EventItem; tickets: TicketItem[] }>(
      `/events/${eventId}/book`,
      {
        method: 'POST',
        body: JSON.stringify(seatIds ? { tickets, seatIds } : { tickets })
      },
      token
    );
  },

  createPaymentOrder(token: string, bookingId: number) {
    return request<{
      payment: PaymentItem;
      keyId: string;
      currency: string;
      mode: 'test_sandbox' | 'razorpay_live_test';
    }>(
      '/payments/create-order',
      {
        method: 'POST',
        body: JSON.stringify({ bookingId })
      },
      token
    );
  },

  verifyPayment(
    token: string,
    payload: {
      bookingId: number;
      razorpayOrderId: string;
      razorpayPaymentId: string;
      razorpaySignature: string;
    }
  ) {
    return request<{
      booking: BookingItem;
      payment: PaymentItem;
      tickets: TicketItem[];
    }>(
      '/payments/verify',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      },
      token
    );
  },

  simulateTestPayment(
    token: string,
    payload: {
      bookingId: number;
      razorpayOrderId: string;
      outcome: 'success' | 'failure';
    }
  ) {
    return request<{
      booking?: BookingItem;
      payment?: PaymentItem;
      tickets?: TicketItem[];
      failed?: boolean;
      message?: string;
    }>(
      '/payments/simulate-test',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      },
      token
    );
  },

  getMyBookings(token: string) {
    return request<{ bookings: BookingItem[] }>('/bookings/me', {}, token);
  },

  cancelBooking(token: string, bookingId: number) {
    return request<{ booking: BookingItem; event: EventItem }>(
      `/bookings/${bookingId}/cancel`,
      {
        method: 'POST'
      },
      token
    );
  },

  getMyTickets(token: string) {
    return request<{ tickets: TicketWithEventItem[] }>('/tickets/me', {}, token);
  },

  validateTicket(token: string, ticketCode: string) {
    return request<{
      valid: boolean;
      reason?: string;
      ticket: TicketWithEventItem;
    }>(
      '/tickets/validate',
      {
        method: 'POST',
        body: JSON.stringify({ ticketCode })
      },
      token
    );
  },

  checkInTicket(token: string, ticketId: number) {
    return request<{ ticket: TicketWithEventItem }>(
      `/tickets/${ticketId}/check-in`,
      {
        method: 'POST'
      },
      token
    );
  },

  getAdminBookings(token: string) {
    return request<{ summary: AdminBookingsSummary; bookings: BookingItem[] }>(
      '/admin/bookings',
      {},
      token
    );
  }
};
