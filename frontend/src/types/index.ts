export type UserRole = 'user' | 'admin' | 'validator';

export type BookingStatus = 'pending_payment' | 'confirmed' | 'cancelled' | 'expired';

export type SeatStatus = 'AVAILABLE' | 'HELD' | 'BOOKED';

export type PaymentStatus = 'CREATED' | 'AUTHORIZED' | 'CAPTURED' | 'FAILED' | 'REFUNDED';

export type TicketStatus = 'ACTIVE' | 'CANCELLED';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface EventItem {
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

export interface EventSeatItem {
  id: number;
  eventId: number;
  seatLabel: string;
  status: SeatStatus;
  bookingId: number | null;
  holdExpiresAt: string | null;
  heldByCurrentUser?: boolean;
}

export interface EventFormValues {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

export interface EventSearchParams {
  q?: string;
  name?: string;
  venue?: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  minPrice?: string;
  maxPrice?: string;
  includePast?: boolean;
}

export interface PaymentItem {
  id: number;
  bookingId: number;
  razorpayOrderId: string;
  paymentId: string | null;
  amountPaise: number;
  status: PaymentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface TicketItem {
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

export interface TicketWithEventItem extends TicketItem {
  event: EventItem;
  bookingStatus: BookingStatus;
}

export interface BookingItem {
  id: number;
  userId: number;
  eventId: number;
  tickets: number;
  totalPrice: number;
  bookedAt: string;
  status: BookingStatus;
  event: EventItem;
  seats?: EventSeatItem[];
  payment?: PaymentItem | null;
  ticketsList?: TicketItem[];
}

export interface AdminBookingsSummary {
  totalBookings: number;
  confirmedBookings: number;
  totalRevenue: number;
  totalTicketsSold: number;
}

export interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  text: string;
}
