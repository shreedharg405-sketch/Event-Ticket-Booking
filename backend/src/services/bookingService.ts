import { runInTransaction, type SqliteDatabase } from '../db/database';
import {
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../domain/errors';
import type { Booking, BookingWithEvent, Event } from '../domain/types';
import type { IBookingRepository, IEventRepository } from '../repositories/interfaces';
import { validatePositiveWholeNumber } from '../utils/validators';

export interface BookingResult {
  booking: Booking;
  event: Event;
}

export class BookingService {
  constructor(
    private readonly db: SqliteDatabase,
    private readonly eventRepository: IEventRepository,
    private readonly bookingRepository: IBookingRepository
  ) {}

  bookTickets(userId: number, eventId: number, tickets: unknown): BookingResult {
    const validTickets = validatePositiveWholeNumber(tickets, 'tickets');

    return runInTransaction(this.db, () => {
      const event = this.eventRepository.findById(eventId);
      if (!event) {
        throw new NotFoundError('Event not found');
      }

      if (new Date(event.dateTime).getTime() <= Date.now()) {
        throw new ValidationError('Past or already started events cannot be booked');
      }

      if (validTickets > event.seatsAvailable) {
        throw new ValidationError(
          `Only ${event.seatsAvailable} seat(s) available for this event`
        );
      }

      const updatedEvent = this.eventRepository.adjustSeats(eventId, -validTickets);
      if (!updatedEvent) {
        throw new ValidationError('Unable to reserve requested seats');
      }

      const totalPrice = Number((event.ticketPrice * validTickets).toFixed(2));
      const booking = this.bookingRepository.create({
        userId,
        eventId,
        tickets: validTickets,
        totalPrice,
        bookedAt: new Date().toISOString(),
        status: 'confirmed'
      });

      return { booking, event: updatedEvent };
    });
  }

  getUserBookings(userId: number): BookingWithEvent[] {
    return this.bookingRepository.findByUserIdWithEvent(userId);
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

      const updatedEvent = this.eventRepository.adjustSeats(event.id, booking.tickets);
      if (!updatedEvent) {
        throw new NotFoundError('Associated event not found');
      }

      return { booking: updatedBooking, event: updatedEvent };
    });
  }
}

