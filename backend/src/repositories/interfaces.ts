import type {
  Booking,
  BookingStatus,
  BookingWithEvent,
  CreateEventInput,
  Event,
  EventSearchFilters,
  EventSeat,
  IdempotencyRecord,
  Payment,
  PaymentStatus,
  Ticket,
  TicketPassMode,
  TicketSeatCheckIn,
  TicketStatus,
  TicketWithEvent,
  UpdateEventInput,
  User,
  UserRole,
  WebhookEventRecord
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
  findByRole?(role: UserRole): User[];
  updatePasswordHash?(userId: number, passwordHash: string): void;
  deleteById?(id: number): boolean;
}

export interface PasswordResetCodeRecord {
  id: number;
  userId: number;
  email: string;
  codeHash: string;
  expiresAt: string;
  usedAt: string | null;
  attempts: number;
  createdAt: string;
}

export interface IPasswordResetRepository {
  invalidateUnusedForUser(userId: number): void;
  create(input: {
    userId: number;
    email: string;
    codeHash: string;
    expiresAt: string;
  }): PasswordResetCodeRecord;
  findLatestActiveByEmail(email: string): PasswordResetCodeRecord | null;
  incrementAttempts(id: number): void;
  markUsed(id: number): void;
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
  updateTicketMode?(id: number, ticketMode: TicketPassMode): void;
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
  findByPaymentId(paymentId: string): Payment | null;
  updateStatus(id: number, status: PaymentStatus, paymentId?: string | null): Payment | null;
  markRefunded(id: number, refundId: string, refundedAt: string): Payment | null;
}

export interface ClaimIdempotencyInput {
  id: string;
  userId: number | null;
  scopeKey: string;
  idempotencyKey: string;
  method: string;
  path: string;
  requestHash: string;
  expiresAt: string;
}

export type ClaimIdempotencyResult =
  | { claimed: true; record: IdempotencyRecord }
  | { claimed: false; existing: IdempotencyRecord };

export interface IIdempotencyRepository {
  findByScopeAndKey(
    scopeKey: string,
    method: string,
    path: string,
    idempotencyKey: string
  ): IdempotencyRecord | null;
  tryClaim(input: ClaimIdempotencyInput): ClaimIdempotencyResult;
  markCompleted(id: string, responseStatus: number, responseBody: string): void;
  markFailed(id: string, responseStatus: number, responseBody: string): void;
  deleteById(id: string): void;
  recoverStaleProcessing(staleBeforeIso: string): number;
  deleteExpired(nowIso: string): number;
}

export interface RegisterWebhookEventInput {
  provider: string;
  eventId: string;
  eventType: string;
  payloadHash: string;
}

export type RegisterWebhookEventResult =
  | { isNew: true; record: WebhookEventRecord }
  | { isNew: false; existing: WebhookEventRecord };

export interface IWebhookEventRepository {
  tryRegisterEvent(input: RegisterWebhookEventInput): RegisterWebhookEventResult;
  findByEventId(provider: string, eventId: string): WebhookEventRecord | null;
}

export interface CreateTicketRecord {
  bookingId: number;
  bookingSeatId: number;
  seatLabel: string;
  passType?: TicketPassMode;
  seatCount?: number;
  ticketCode: string;
  qrTokenHash?: string | null;
  qrCodeDataUrl: string;
  status?: TicketStatus;
}

export interface GateTicketLookup {
  id: number;
  bookingId: number;
  bookingStatus: BookingStatus;
  eventId: number;
  eventName: string;
  eventCode: string;
  eventCategory: string;
  eventVenue: string;
  eventDateTime: string;
  seatLabel: string;
  passType: TicketPassMode;
  seatCount: number;
  ticketCode: string;
  qrTokenHash: string | null;
  verificationStatus: 'unverified' | 'verified' | 'revoked';
  verifiedAt: string | null;
  verifiedGateId: string | null;
  verifiedBy: number | null;
  verifiedByName: string | null;
  status: TicketStatus;
  attendeeName: string;
  paymentStatus: PaymentStatus | null;
}

export interface AtomicGateVerifyInput {
  ticketId: number;
  verifiedAt: string;
  gateId: string;
  verifiedBy: number;
}

export interface ITicketRepository {
  create(input: CreateTicketRecord): Ticket;
  findById(id: number): Ticket | null;
  findByCode(ticketCode: string): Ticket | null;
  findByBookingId(bookingId: number): Ticket[];
  findByUserIdWithEvent(userId: number): TicketWithEvent[];
  findByIdWithEvent(id: number): TicketWithEvent | null;
  findByCodeWithEvent(ticketCode: string): TicketWithEvent | null;
  findGateLookupByTicketCode(ticketCode: string): GateTicketLookup | null;
  atomicVerifyTicketForGate(input: AtomicGateVerifyInput): Ticket | null;
  getSeatCheckInsByTicketId(ticketId: number): TicketSeatCheckIn[];
  recordGroupSeatCheckIns(input: {
    ticketId: number;
    seatLabels: string[];
    verifiedAt: string;
    gateId: string;
    verifiedBy: number;
    totalSeatCount: number;
  }): { insertedSeats: string[]; totalCheckedIn: number };
  markCheckedIn(id: number, checkedInAt: string): Ticket | null;
  cancelByBookingId(bookingId: number): void;
}
