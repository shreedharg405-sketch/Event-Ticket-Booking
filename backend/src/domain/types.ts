export type UserRole = 'user' | 'admin' | 'validator';

export type BookingStatus = 'pending_payment' | 'confirmed' | 'cancelled' | 'expired';

export type SeatStatus = 'AVAILABLE' | 'HELD' | 'BOOKED';

export type SeatTier = 'VIP' | 'Gold' | 'Standard';

export interface SectionSeatsInput {
  vip: number;
  gold: number;
  standard: number;
}

export type PaymentStatus = 'CREATED' | 'AUTHORIZED' | 'CAPTURED' | 'FAILED' | 'REFUNDED';

export type TicketStatus = 'ACTIVE' | 'CANCELLED';

export type TicketPassMode = 'individual' | 'group';

export type TicketVerificationStatus = 'unverified' | 'verified' | 'revoked';

export type IdempotencyStatus = 'processing' | 'completed' | 'failed';

export interface IdempotencyRecord {
  id: string;
  userId: number | null;
  scopeKey: string;
  idempotencyKey: string;
  method: string;
  path: string;
  requestHash: string;
  status: IdempotencyStatus;
  responseStatus: number | null;
  responseBody: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface WebhookEventRecord {
  id: number;
  provider: string;
  eventId: string;
  eventType: string;
  payloadHash: string;
  status: string;
  createdAt: string;
}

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
  tier?: SeatTier | null;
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
  sectionSeats?: SectionSeatsInput;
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
  ticketMode?: TicketPassMode;
}

export interface Payment {
  id: number;
  bookingId: number;
  razorpayOrderId: string;
  paymentId: string | null;
  refundId?: string | null;
  refundedAt?: string | null;
  amountPaise: number;
  status: PaymentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface TicketSeatCheckIn {
  seatLabel: string;
  verifiedAt: string;
  gateId: string;
  verifiedByName: string | null;
}

export interface Ticket {
  id: number;
  bookingId: number;
  bookingSeatId: number;
  seatLabel: string;
  passType?: TicketPassMode;
  seatCount?: number;
  checkedInSeats?: string[];
  ticketCode: string;
  qrCodeDataUrl: string;
  qrToken?: string;
  qrTokenHash?: string | null;
  verificationStatus?: TicketVerificationStatus;
  verifiedAt?: string | null;
  verifiedGateId?: string | null;
  verifiedBy?: number | null;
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
