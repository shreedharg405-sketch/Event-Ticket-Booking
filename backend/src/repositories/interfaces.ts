import type {
  Booking,
  BookingStatus,
  BookingWithEvent,
  CreateEventInput,
  Event,
  EventSearchFilters,
  EventSeat,
  Payment,
  PaymentStatus,
  Ticket,
  TicketStatus,
  TicketWithEvent,
  UpdateEventInput,
  User,
  UserRole
} from '../domain/types';

export interface CreateUserRecord {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}

export interface IUserRepository {
  create(input: CreateUserRecord): User;
  findByEmail(email: string): User | null;
  findById(id: number): User | null;
}

export interface IEventRepository {
  create(input: CreateEventInput): Event;
  findById(id: number): Event | null;
  findByEventCode(eventCode: string): Event | null;
  findUpcoming(nowIso: string, includePast?: boolean): Event[];
  search(filters: EventSearchFilters, nowIso: string): Event[];
  update(id: number, input: UpdateEventInput): Event | null;
  delete(id: number): boolean;
  adjustSeats(id: number, delta: number): Event | null;
  syncAvailableSeatsCount(eventId: number): Event | null;
}

export interface ISeatRepository {
  createSeatsForEvent(eventId: number, count: number): EventSeat[];
  findByEventId(eventId: number): EventSeat[];
  findByIdsAndEvent(eventId: number, seatIds: number[]): EventSeat[];
  findByBookingId(bookingId: number): EventSeat[];
  holdSeats(seatIds: number[], bookingId: number, holdExpiresAt: string): void;
  markSeatsBooked(seatIds: number[], bookingId: number): void;
  releaseSeatsByBookingId(bookingId: number): number;
  releaseExpiredHolds(nowIso: string): number;
  linkBookingSeats(bookingId: number, seatIds: number[]): void;
}

export interface CreateBookingRecord {
  userId: number;
  eventId: number;
  tickets: number;
  totalPrice: number;
  bookedAt: string;
  status: BookingStatus;
}

export interface IBookingRepository {
  create(input: CreateBookingRecord): Booking;
  findById(id: number): Booking | null;
  findByUserIdWithEvent(userId: number): BookingWithEvent[];
  findAllWithEvent(): BookingWithEvent[];
  findByIdWithEvent(id: number): BookingWithEvent | null;
  updateStatus(id: number, status: BookingStatus): Booking | null;
}

export interface CreatePaymentRecord {
  bookingId: number;
  razorpayOrderId: string;
  amountPaise: number;
  status: PaymentStatus;
}

export interface IPaymentRepository {
  create(input: CreatePaymentRecord): Payment;
  findByBookingId(bookingId: number): Payment | null;
  findByOrderId(razorpayOrderId: string): Payment | null;
  updateStatus(id: number, status: PaymentStatus, paymentId?: string | null): Payment | null;
}

export interface CreateTicketRecord {
  bookingId: number;
  bookingSeatId: number;
  seatLabel: string;
  ticketCode: string;
  qrCodeDataUrl: string;
  status?: TicketStatus;
}

export interface ITicketRepository {
  create(input: CreateTicketRecord): Ticket;
  findById(id: number): Ticket | null;
  findByCode(ticketCode: string): Ticket | null;
  findByBookingId(bookingId: number): Ticket[];
  findByUserIdWithEvent(userId: number): TicketWithEvent[];
  findByIdWithEvent(id: number): TicketWithEvent | null;
  findByCodeWithEvent(ticketCode: string): TicketWithEvent | null;
  markCheckedIn(id: number, checkedInAt: string): Ticket | null;
  cancelByBookingId(bookingId: number): void;
}
