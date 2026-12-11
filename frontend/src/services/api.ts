import type {
  AuthResponse,
  BookingItem,
  EventFormValues,
  EventItem,
  EventSearchParams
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

  bookTickets(token: string, eventId: number, tickets: number) {
    return request<{ booking: BookingItem; event: EventItem }>(
      `/events/${eventId}/book`,
      {
        method: 'POST',
        body: JSON.stringify({ tickets })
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
  }
};

