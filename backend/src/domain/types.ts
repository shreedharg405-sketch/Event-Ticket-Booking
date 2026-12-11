export type UserRole = 'user' | 'admin' | 'validator';

export type BookingStatus = 'pending_payment' | 'confirmed' | 'cancelled' | 'expired';

export type SeatStatus = 'AVAILABLE' | 'HELD' | 'BOOKED';

export type PaymentStatus = 'CREATED' | 'AUTHORIZED' | 'CAPTURED' | 'FAILED' | 'REFUNDED';

export type TicketStatus = 'ACTIVE' | 'CANCELLED';

export interface User {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  createdAt: string;
}

export interface PublicUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface AuthTokenPayload {
  userId: number;
  email: string;
  role: UserRole;
}

export interface Event {
  id: number;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
  totalSeats: number;
  createdAt: string;
  updatedAt: string;
}

export interface EventSeat {
  id: number;
  eventId: number;
  seatLabel: string;
  status: SeatStatus;
  bookingId: number | null;
  holdExpiresAt: string | null;
  heldByCurrentUser?: boolean;
}

export interface CreateEventInput {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

export type UpdateEventInput = Partial<CreateEventInput>;

export interface EventSearchFilters {
  q?: string;
  name?: string;
  venue?: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  minPrice?: number;
  maxPrice?: number;
  includePast?: boolean;
}

export interface Booking {
  id: number;
  userId: number;
  eventId: number;
  tickets: number;
  totalPrice: number;
  bookedAt: string;
  status: BookingStatus;
}

export interface Payment {
  id: number;
  bookingId: number;
  razorpayOrderId: string;
  paymentId: string | null;
  amountPaise: number;
  status: PaymentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Ticket {
  id: number;
  bookingId: number;
  bookingSeatId: number;
  seatLabel: string;
  ticketCode: string;
  qrCodeDataUrl: string;
  checkedInAt: string | null;
  status: TicketStatus;
  createdAt: string;
}

export interface TicketWithEvent extends Ticket {
  event: Event;
  bookingStatus: BookingStatus;
}

export interface BookingWithEvent extends Booking {
  event: Event;
  seats: EventSeat[];
  payment: Payment | null;
  ticketsList: Ticket[];
}
