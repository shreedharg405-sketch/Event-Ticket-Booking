import { runInTransaction, type SqliteDatabase } from '../db/database';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../domain/errors';
import type { Booking, BookingWithEvent, Event, EventSeat } from '../domain/types';
import type {
  IBookingRepository,
  IEventRepository,
  ISeatRepository,
  ITicketRepository
} from '../repositories/interfaces';
import { validatePositiveWholeNumber } from '../utils/validators';

export interface BookingResult {
  booking: Booking;
  event: Event;
  seats?: EventSeat[];
  holdExpiresAt?: string;
}

export const SEAT_HOLD_DURATION_MS = 5 * 60 * 1000;

export class BookingService {
  constructor(
    private readonly db: SqliteDatabase,
    private readonly eventRepository: IEventRepository,
    private readonly bookingRepository: IBookingRepository,
    private readonly seatRepository: ISeatRepository,
    private readonly ticketRepository?: ITicketRepository
  ) {}

  holdSeats(userId: number, eventId: number, rawSeatIds: unknown): BookingResult {
    if (!Array.isArray(rawSeatIds) || rawSeatIds.length === 0) {
      throw new ValidationError('At least one seat must be selected');
    }

    const seatIds = Array.from(
      new Set(rawSeatIds.map((id) => validatePositiveWholeNumber(Number(id), 'seatId')))
    );
    if (seatIds.length !== rawSeatIds.length) {
      throw new ValidationError('Duplicate seat IDs are not allowed');
    }

    return runInTransaction(this.db, () => {
      const nowIso = new Date().toISOString();
      this.seatRepository.releaseExpiredHolds(nowIso);

      const event = this.eventRepository.findById(eventId);
      if (!event) {
        throw new NotFoundError('Event not found');
      }
      if (new Date(event.dateTime).getTime() <= Date.now()) {
        throw new ValidationError('Past or already started events cannot be booked');
      }

      const seats = this.seatRepository.findByIdsAndEvent(eventId, seatIds);
      if (seats.length !== seatIds.length) {
        throw new ValidationError('One or more selected seats do not belong to this event');
      }

      const unavailable = seats.filter((s) => s.status !== 'AVAILABLE');
      if (unavailable.length > 0) {
        throw new ConflictError(
          `Seat(s) ${unavailable.map((s) => s.seatLabel).join(', ')} are no longer available`
        );
      }

      const holdExpiresAt = new Date(Date.now() + SEAT_HOLD_DURATION_MS).toISOString();
      const totalPrice = Number((event.ticketPrice * seatIds.length).toFixed(2));

      const booking = this.bookingRepository.create({
        userId,
        eventId,
        tickets: seatIds.length,
        totalPrice,
        bookedAt: nowIso,
        status: 'pending_payment'
      });

      this.seatRepository.linkBookingSeats(booking.id, seatIds);
      this.seatRepository.holdSeats(seatIds, booking.id, holdExpiresAt);
      const updatedEvent = this.eventRepository.syncAvailableSeatsCount(eventId);
      const updatedSeats = this.seatRepository.findByBookingId(booking.id);

      return {
        booking,
        event: updatedEvent || event,
        seats: updatedSeats,
        holdExpiresAt
      };
    });
  }

  bookTickets(
    userId: number,
    eventId: number,
    tickets: unknown,
    rawSeatIds?: unknown
  ): BookingResult {
    const validTickets = validatePositiveWholeNumber(tickets, 'tickets');

    let requestedSeatIds: number[] | undefined;
    if (rawSeatIds !== undefined) {
      if (!Array.isArray(rawSeatIds) || rawSeatIds.length !== validTickets) {
        throw new ValidationError(
          'Selected seat count must match the requested number of tickets'
        );
      }
      requestedSeatIds = Array.from(
        new Set(rawSeatIds.map((id) => validatePositiveWholeNumber(Number(id), 'seatId')))
      );
      if (requestedSeatIds.length !== validTickets) {
        throw new ValidationError('Duplicate seat IDs are not allowed');
      }
    }

    return runInTransaction(this.db, () => {
      const nowIso = new Date().toISOString();
      this.seatRepository.releaseExpiredHolds(nowIso);

      const event = this.eventRepository.findById(eventId);
      if (!event) {
        throw new NotFoundError('Event not found');
      }

      if (new Date(event.dateTime).getTime() <= Date.now()) {
        throw new ValidationError('Past or already started events cannot be booked');
      }

      let targetSeatIds: number[];

      if (requestedSeatIds) {
        const matched = this.seatRepository.findByIdsAndEvent(eventId, requestedSeatIds);
        if (matched.length !== requestedSeatIds.length) {
          throw new ValidationError('One or more selected seats do not belong to this event');
        }
        const unavailable = matched.filter((s) => s.status !== 'AVAILABLE');
        if (unavailable.length > 0) {
          throw new ConflictError(
            `Seat(s) ${unavailable.map((s) => s.seatLabel).join(', ')} are not available`
          );
        }
        targetSeatIds = matched.map((s) => s.id);
      } else {
        const allAvailable = this.seatRepository
          .findByEventId(eventId)
          .filter((s) => s.status === 'AVAILABLE');

        if (validTickets > allAvailable.length) {
          throw new ValidationError(
            `Only ${allAvailable.length} seat(s) available for this event`
          );
        }
        targetSeatIds = allAvailable.slice(0, validTickets).map((s) => s.id);
      }

      const totalPrice = Number((event.ticketPrice * validTickets).toFixed(2));
      const booking = this.bookingRepository.create({
        userId,
        eventId,
        tickets: validTickets,
        totalPrice,
        bookedAt: nowIso,
        status: 'confirmed'
      });

      this.seatRepository.linkBookingSeats(booking.id, targetSeatIds);
      this.seatRepository.markSeatsBooked(targetSeatIds, booking.id);
      const updatedEvent = this.eventRepository.syncAvailableSeatsCount(eventId);
      const bookedSeats = this.seatRepository.findByBookingId(booking.id);

      return { booking, event: updatedEvent || event, seats: bookedSeats };
    });
  }

  getUserBookings(userId: number): BookingWithEvent[] {
    this.seatRepository.releaseExpiredHolds(new Date().toISOString());
    return this.bookingRepository.findByUserIdWithEvent(userId);
  }

  getBookingById(userId: number, role: string, bookingId: number): BookingWithEvent {
    this.seatRepository.releaseExpiredHolds(new Date().toISOString());
    const booking = this.bookingRepository.findByIdWithEvent(bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    if (role !== 'admin' && booking.userId !== userId) {
      throw new ForbiddenError('You do not have access to this booking');
    }
    return booking;
  }

  getAllBookings(): BookingWithEvent[] {
    this.seatRepository.releaseExpiredHolds(new Date().toISOString());
    return this.bookingRepository.findAllWithEvent();
  }

  cancelBooking(userId: number, bookingId: number): BookingResult {
    return runInTransaction(this.db, () => {
      const booking = this.bookingRepository.findById(bookingId);
      if (!booking) {
        throw new NotFoundError('Booking not found');
      }

      if (booking.userId !== userId) {
        throw new ForbiddenError('Only the user who made this booking can cancel it');
      }

      if (booking.status === 'cancelled') {
        throw new ValidationError('Booking has already been cancelled');
      }

      if (booking.status === 'expired') {
        throw new ValidationError('Expired bookings cannot be cancelled');
      }

      const event = this.eventRepository.findById(booking.eventId);
      if (!event) {
        throw new NotFoundError('Associated event not found');
      }

      if (new Date(event.dateTime).getTime() <= Date.now()) {
        throw new ValidationError('Cannot cancel a booking after the event has started');
      }

      const updatedBooking = this.bookingRepository.updateStatus(bookingId, 'cancelled');
      if (!updatedBooking) {
        throw new NotFoundError('Booking not found');
      }

      this.seatRepository.releaseSeatsByBookingId(bookingId);
      this.ticketRepository?.cancelByBookingId(bookingId);

      const updatedEvent = this.eventRepository.syncAvailableSeatsCount(event.id);
      if (!updatedEvent) {
        throw new NotFoundError('Associated event not found');
      }

      return { booking: updatedBooking, event: updatedEvent };
    });
  }
}
