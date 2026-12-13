import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createTestContext, type TestContext } from '../helpers/testApp';
import { computeRequestHash } from '../../src/services/idempotencyService';
import { withRetry } from '../../src/utils/retry';

describe('Idempotency Hash, Retry & Recovery Unit Tests', () => {
  let ctx: TestContext;

  beforeEach(() => {
    ctx = createTestContext();
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('produces identical SHA-256 request hashes regardless of JSON key ordering', () => {
    const h1 = computeRequestHash({ tickets: 2, seatIds: [10, 11], meta: { b: 2, a: 1 } });
    const h2 = computeRequestHash({ meta: { a: 1, b: 2 }, seatIds: [10, 11], tickets: 2 });
    const h3 = computeRequestHash({ tickets: 3, seatIds: [10, 11], meta: { a: 1, b: 2 } });

    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('retries transient failures with exponential backoff and stops on non-retryable errors', async () => {
    let attempts = 0;
    const result = await withRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw new Error('ECONNRESET transient timeout');
        }
        return 'ok';
      },
      { maxAttempts: 4, baseDelayMs: 5, maxDelayMs: 20, shouldRetry: () => true }
    );
    expect(result).toBe('ok');
    expect(attempts).toBe(3);

    const nonRetryableFn = vi.fn(async () => {
      throw new Error('Validation error');
    });
    await expect(
      withRetry(nonRetryableFn, {
        maxAttempts: 4,
        baseDelayMs: 5,
        shouldRetry: () => false
      })
    ).rejects.toThrow('Validation error');
    expect(nonRetryableFn).toHaveBeenCalledTimes(1);
  });

  it('reconciles confirmed bookings that missed ticket issuance due to crash', async () => {
    const admin = ctx.createAdminToken();
    const user = ctx.userRepository.create({
      name: 'User Recover',
      email: 'recover@test.com',
      passwordHash: 'hash',
      role: 'user'
    });
    const event = ctx.eventRepository.create({
      eventCode: 'REC-01',
      name: 'Recovery Concert',
      venue: 'Hall',
      category: 'concert',
      dateTime: new Date(Date.now() + 86_400_000).toISOString(),
      ticketPrice: 100,
      seatsAvailable: 4
    });

    const hold = ctx.bookingService.holdSeats(user.id, event.id, [
      ctx.seatRepository.findByEventId(event.id)[0].id
    ]);
    // Simulate a booking marked confirmed in DB before tickets were generated
    ctx.seatRepository.markSeatsBooked(
      hold.seats!.map((s) => s.id),
      hold.booking.id
    );
    ctx.bookingRepository.updateStatus(hold.booking.id, 'confirmed');
    expect(ctx.ticketRepository.findByBookingId(hold.booking.id)).toHaveLength(0);

    const reconciled = await ctx.recoveryService.reconcileConfirmedBookingsWithoutTickets();
    expect(reconciled).toBe(1);
    expect(ctx.ticketRepository.findByBookingId(hold.booking.id)).toHaveLength(1);
    expect(admin.userId).toBeGreaterThan(0);
  });
});

