import type {
  Booking,
  BookingStatus,
  BookingWithEvent,
  CreateEventInput,
  Event,
  EventSearchFilters,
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
  updateStatus(id: number, status: BookingStatus): Booking | null;
}

