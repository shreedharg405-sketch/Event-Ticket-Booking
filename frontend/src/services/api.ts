import type {
  AdminBookingsSummary,
  AuthResponse,
  BookingItem,
  EventFormValues,
  EventItem,
  EventSearchParams,
  EventSeatItem,
  GateValidationResult,
  PaymentItem,
  TicketItem,
  TicketPassMode,
  TicketWithEventItem,
  User
} from '../types';

function resolveApiBase(): string {
  const configured = import.meta.env.VITE_API_URL?.trim();
  if (!configured) return '/api';
  const normalized = configured.replace(/\/+$/, '');
  return normalized.endsWith('/api') ? normalized : `${normalized}/api`;
}

const API_BASE = resolveApiBase();

export function createIdempotencyKey(prefix = 'idem'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function request<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {},
  token?: string | null
): Promise<T> {
  const { idempotencyKey, ...fetchOptions } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(fetchOptions.headers as Record<string, string> | undefined)
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...fetchOptions,
    headers
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('eventpulse:unauthorized'));
    }
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }

  return data as T;
}

export const api = {
  register(
    payload: { name: string; email: string; password: string },
    idempotencyKey = createIdempotencyKey('register')
  ) {
    return request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
      idempotencyKey
    });
  },

  login(payload: { email: string; password: string }) {
    return request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  forgotPassword(email: string) {
    return request<{
      message: string;
      deliveryMode?: 'smtp' | 'sandbox';
      devCode?: string;
    }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email })
    });
  },

  resetPassword(payload: { email: string; code: string; newPassword: string }) {
    return request<{ message: string }>('/auth/reset-password', {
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

  holdSeats(
    token: string,
    eventId: number,
    seatIds: number[],
    idempotencyKey = createIdempotencyKey('hold')
  ) {
    return request<{
      booking: BookingItem;
      event: EventItem;
      seats: EventSeatItem[];
      holdExpiresAt: string;
    }>(
      `/events/${eventId}/hold-seats`,
      {
        method: 'POST',
        body: JSON.stringify({ seatIds }),
        idempotencyKey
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

  addSeats(
    token: string,
    id: number,
    seats: number,
    idempotencyKey = createIdempotencyKey('add_seats')
  ) {
    return request<{ event: EventItem }>(
      `/events/${id}/add-seats`,
      {
        method: 'POST',
        body: JSON.stringify({ seats }),
        idempotencyKey
      },
      token
    );
  },

  bookTickets(
    token: string,
    eventId: number,
    tickets: number,
    seatIds?: number[],
    idempotencyKey = createIdempotencyKey('book')
  ) {
    return request<{ booking: BookingItem; event: EventItem; tickets: TicketItem[] }>(
      `/events/${eventId}/book`,
      {
        method: 'POST',
        body: JSON.stringify(seatIds ? { tickets, seatIds } : { tickets }),
        idempotencyKey
      },
      token
    );
  },

  createPaymentOrder(
    token: string,
    bookingId: number,
    idempotencyKey = createIdempotencyKey('order')
  ) {
    return request<{
      payment: PaymentItem;
      keyId: string;
      currency: string;
      mode: 'test_sandbox' | 'razorpay_live_test';
    }>(
      '/payments/create-order',
      {
        method: 'POST',
        body: JSON.stringify({ bookingId }),
        idempotencyKey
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
      ticketMode?: TicketPassMode;
    },
    idempotencyKey = createIdempotencyKey('verify')
  ) {
    return request<{
      booking: BookingItem;
      payment: PaymentItem;
      tickets: TicketItem[];
    }>(
      '/payments/verify',
      {
        method: 'POST',
        body: JSON.stringify(payload),
        idempotencyKey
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
      ticketMode?: TicketPassMode;
    },
    idempotencyKey = createIdempotencyKey('sim_pay')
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
        body: JSON.stringify(payload),
        idempotencyKey
      },
      token
    );
  },

  refundPayment(
    token: string,
    bookingId: number,
    idempotencyKey = createIdempotencyKey('refund')
  ) {
    return request<{
      booking: BookingItem;
      payment: PaymentItem;
      idempotent?: boolean;
    }>(
      '/payments/refund',
      {
        method: 'POST',
        body: JSON.stringify({ bookingId }),
        idempotencyKey
      },
      token
    );
  },

  getMyBookings(token: string) {
    return request<{ bookings: BookingItem[] }>('/bookings/me', {}, token);
  },

  cancelBooking(
    token: string,
    bookingId: number,
    idempotencyKey = createIdempotencyKey('cancel')
  ) {
    return request<{ booking: BookingItem; event: EventItem }>(
      `/bookings/${bookingId}/cancel`,
      {
        method: 'POST',
        idempotencyKey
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

  validateGateQr(
    token: string,
    payload: { qrToken: string; gateId: string; eventId?: number },
    idempotencyKey = createIdempotencyKey('gate')
  ) {
    return request<GateValidationResult>(
      '/gate/validate',
      {
        method: 'POST',
        body: JSON.stringify(payload),
        idempotencyKey
      },
      token
    );
  },

  admitGroupSeats(
    token: string,
    payload: { qrToken: string; gateId: string; seatLabels: string[]; eventId?: number },
    idempotencyKey = createIdempotencyKey('gate_group')
  ) {
    return request<GateValidationResult>(
      '/gate/validate/group-admit',
      {
        method: 'POST',
        body: JSON.stringify(payload),
        idempotencyKey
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
  },

  getValidators(token: string) {
    return request<{ validators: User[] }>('/admin/validators', {}, token);
  },

  createValidator(
    token: string,
    payload: { name: string; email: string; password: string }
  ) {
    return request<{ validator: User }>(
      '/admin/validators',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      },
      token
    );
  },

  deleteValidator(token: string, id: number) {
    return request<{ message: string }>(
      `/admin/validators/${id}`,
      {
        method: 'DELETE'
      },
      token
    );
  }
};
