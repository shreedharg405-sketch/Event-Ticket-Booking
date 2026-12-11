import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestContext, type TestContext } from '../helpers/testApp';
import { ConflictError, ForbiddenError, ValidationError } from '../../src/domain/errors';

describe('BookingService & EventService Business Rules (Unit)', () => {
  let ctx: TestContext;
  let adminId: number;
  let userId: number;
  let anotherUserId: number;

  beforeEach(async () => {
    ctx = createTestContext();
    const admin = ctx.createAdminToken('admin@rules.com');
    adminId = admin.userId;

    const reg1 = await ctx.authService.register({
      name: 'Alice',
      email: 'alice@rules.com',
      password: 'Password123!'
    });
    userId = reg1.user.id;

    const reg2 = await ctx.authService.register({
      name: 'Bob',
      email: 'bob@rules.com',
      password: 'Password123!'
    });
    anotherUserId = reg2.user.id;
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('rejects duplicate event codes on create and update', () => {
    const futureDate = new Date(Date.now() + 7 * 86_400_000).toISOString();

    const ev1 = ctx.eventService.createEvent({
      eventCode: 'EVT-DUP-1',
      name: 'Tech Summit',
      venue: 'Expo Center',
      category: 'conference',
      dateTime: futureDate,
      ticketPrice: 100,
      seatsAvailable: 50
    });

    expect(() =>
      ctx.eventService.createEvent({
        eventCode: 'EVT-DUP-1',
        name: 'Duplicate Summit',
        venue: 'Hall B',
        category: 'conference',
        dateTime: futureDate,
        ticketPrice: 80,
        seatsAvailable: 30
      })
    ).toThrow(ConflictError);

    const ev2 = ctx.eventService.createEvent({
      eventCode: 'EVT-DUP-2',
      name: 'Jazz Fest',
      venue: 'Blue Note',
      category: 'concert',
      dateTime: futureDate,
      ticketPrice: 60,
      seatsAvailable: 40
    });

    // Updating ev2 to ev1's code must throw ConflictError
    expect(() =>
      ctx.eventService.updateEvent(ev2.id, { eventCode: 'EVT-DUP-1' })
    ).toThrow(ConflictError);

    // Updating ev1 keeping its own code must succeed
    const updated = ctx.eventService.updateEvent(ev1.id, {
      eventCode: 'EVT-DUP-1',
      name: 'Tech Summit Updated'
    });
    expect(updated.name).toBe('Tech Summit Updated');
  });

  it('enforces ticket count rules and preserves seatsAvailable on invalid booking', () => {
    const futureDate = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const event = ctx.eventService.createEvent({
      eventCode: 'EVT-SEATS',
      name: 'Indie Rock Live',
      venue: 'Arena',
      category: 'concert',
      dateTime: futureDate,
      ticketPrice: 45,
      seatsAvailable: 5
    });

    expect(() => ctx.bookingService.bookTickets(userId, event.id, 0)).toThrow(ValidationError);
    expect(() => ctx.bookingService.bookTickets(userId, event.id, -2)).toThrow(ValidationError);
    expect(() => ctx.bookingService.bookTickets(userId, event.id, 1.5)).toThrow(ValidationError);
    expect(() => ctx.bookingService.bookTickets(userId, event.id, 6)).toThrow(ValidationError);

    const unchanged = ctx.eventRepository.findById(event.id);
    expect(unchanged?.seatsAvailable).toBe(5);
  });

  it('prevents booking past events', () => {
    const pastDate = new Date(Date.now() - 3_600_000).toISOString();
    const pastEvent = ctx.eventService.createEvent({
      eventCode: 'EVT-PAST',
      name: 'Yesterday Show',
      venue: 'Old Theater',
      category: 'theatre',
      dateTime: pastDate,
      ticketPrice: 30,
      seatsAvailable: 20
    });

    expect(() => ctx.bookingService.bookTickets(userId, pastEvent.id, 1)).toThrow(ValidationError);
    expect(ctx.eventRepository.findById(pastEvent.id)?.seatsAvailable).toBe(20);
  });

  it('stores snapshot totalPrice and handles cancellation rules properly', () => {
    const futureDate = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const event = ctx.eventService.createEvent({
      eventCode: 'EVT-BOOK',
      name: 'Championship Finals',
      venue: 'National Stadium',
      category: 'sports',
      dateTime: futureDate,
      ticketPrice: 120,
      seatsAvailable: 10
    });

    const { booking, event: afterBook } = ctx.bookingService.bookTickets(userId, event.id, 3);
    expect(booking.tickets).toBe(3);
    expect(booking.totalPrice).toBe(360);
    expect(booking.status).toBe('confirmed');
    expect(afterBook.seatsAvailable).toBe(7);

    // Price change later should not affect existing booking's totalPrice
    ctx.eventService.updateEvent(event.id, { ticketPrice: 200 });
    const myBookings = ctx.bookingService.getUserBookings(userId);
    expect(myBookings[0].totalPrice).toBe(360);

    // Another user (even admin!) cannot cancel someone else's booking
    expect(() => ctx.bookingService.cancelBooking(anotherUserId, booking.id)).toThrow(ForbiddenError);
    expect(() => ctx.bookingService.cancelBooking(adminId, booking.id)).toThrow(ForbiddenError);

    // Owner cancels -> seats returned, status updated
    const cancelled = ctx.bookingService.cancelBooking(userId, booking.id);
    expect(cancelled.booking.status).toBe('cancelled');
    expect(cancelled.event.seatsAvailable).toBe(10);

    // Cannot cancel twice
    expect(() => ctx.bookingService.cancelBooking(userId, booking.id)).toThrow(ValidationError);
  });
});

