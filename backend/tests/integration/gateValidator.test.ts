import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createTestContext, type TestContext } from '../helpers/testApp';

describe('Gate Ticket Validator API — Camera QR Validation & Concurrency (Integration)', () => {
  let ctx: TestContext;
  let adminToken: string;
  let validatorToken: string;
  let validator2Token: string;
  let customerToken: string;
  let eventId: number;
  let otherEventId: number;
  let seatIds: number[];

  // Within the active 2-hour gate check-in window before event start
  const futureDate = new Date(Date.now() + 60 * 60_000).toISOString();

  function signUserJwt(userId: number, email: string, role: 'user' | 'admin' | 'validator') {
    return jwt.sign({ userId, email, role }, 'test-jwt-secret-key', {
      expiresIn: '1h'
    });
  }

  async function createPaidBookingWithQrToken(targetEventId = eventId, seatIndex = 0) {
    const seatsRes = await request(ctx.app)
      .get(`/api/events/${targetEventId}/seats`)
      .set('Authorization', `Bearer ${customerToken}`);
    const targetSeatId = seatsRes.body.seats[seatIndex].id;

    const holdRes = await request(ctx.app)
      .post(`/api/events/${targetEventId}/hold-seats`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ seatIds: [targetSeatId] });
    expect(holdRes.status).toBe(201);
    const bookingId = holdRes.body.booking.id;

    const orderRes = await request(ctx.app)
      .post('/api/payments/create-order')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ bookingId });
    const orderId = orderRes.body.payment.razorpayOrderId;
    const paymentId = `pay_gate_${crypto.randomBytes(4).toString('hex')}`;
    const signature = crypto
      .createHmac('sha256', ctx.razorpaySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const verifyRes = await request(ctx.app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        bookingId,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature
      });
    expect(verifyRes.status).toBe(200);
    return {
      bookingId,
      ticket: verifyRes.body.tickets[0] as {
        id: number;
        ticketCode: string;
        seatLabel: string;
        qrToken: string;
      }
    };
  }

  beforeEach(async () => {
    ctx = createTestContext();
    adminToken = ctx.createAdminToken().token;

    const val1 = ctx.userRepository.create({
      name: 'Gate Operator North',
      email: 'gate1@test.com',
      passwordHash: 'hash',
      role: 'validator'
    });
    validatorToken = signUserJwt(val1.id, val1.email, 'validator');

    const val2 = ctx.userRepository.create({
      name: 'Gate Operator East',
      email: 'gate2@test.com',
      passwordHash: 'hash',
      role: 'validator'
    });
    validator2Token = signUserJwt(val2.id, val2.email, 'validator');

    const regCust = await request(ctx.app).post('/api/auth/register').send({
      name: 'Attendee Maya',
      email: 'maya@test.com',
      password: 'Password123!'
    });
    customerToken = regCust.body.token;

    const ev1 = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'GATE-2026-01',
        name: 'Midnight Resonance Symphony',
        venue: 'Grand Hall',
        category: 'concert',
        dateTime: futureDate,
        ticketPrice: 120,
        seatsAvailable: 10
      });
    eventId = ev1.body.event.id;

    const ev2 = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'GATE-2026-02',
        name: 'Tech Innovation Summit',
        venue: 'Expo Center',
        category: 'conference',
        dateTime: futureDate,
        ticketPrice: 90,
        seatsAvailable: 5
      });
    otherEventId = ev2.body.event.id;

    const seatsRes = await request(ctx.app)
      .get(`/api/events/${eventId}/seats`)
      .set('Authorization', `Bearer ${customerToken}`);
    seatIds = seatsRes.body.seats.map((s: { id: number }) => s.id);
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('1 & 2. validates a valid signed QR ticket on first scan and denies duplicate entry as ALREADY_USED on second scan', async () => {
    const { ticket } = await createPaidBookingWithQrToken(eventId, 0);
    expect(ticket.qrToken).toBeTruthy();

    // Verify DB stores qr_token_hash and does NOT expose plaintext user details inside qrToken
    const rawRow = ctx.db
      .prepare('SELECT qr_token_hash, verification_status FROM tickets WHERE id = ?')
      .get(ticket.id) as { qr_token_hash: string; verification_status: string };
    expect(rawRow.qr_token_hash).toHaveLength(64);
    expect(rawRow.verification_status).toBe('unverified');
    expect(ticket.qrToken).not.toContain('maya@test.com');

    // First scan succeeds
    const scan1 = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validatorToken}`)
      .send({ qrToken: ticket.qrToken, gateId: 'GATE-01' });

    expect(scan1.status).toBe(200);
    expect(scan1.body).toMatchObject({
      status: 'VALID',
      entryAllowed: true,
      ticketId: ticket.ticketCode,
      eventName: 'Midnight Resonance Symphony',
      seatLabel: ticket.seatLabel,
      attendeeName: 'Attendee Maya'
    });
    expect(scan1.body.verifiedAt).toBeTruthy();
    expect(scan1.body.ticketCategory).toBeTruthy();

    // Second scan by another gate rejects as ALREADY_USED with original gate & timestamp
    const scan2 = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validator2Token}`)
      .send({ qrToken: ticket.qrToken, gateId: 'GATE-02' });

    expect(scan2.status).toBe(200);
    expect(scan2.body).toMatchObject({
      status: 'ALREADY_USED',
      entryAllowed: false,
      ticketId: ticket.ticketCode,
      eventName: 'Midnight Resonance Symphony',
      previouslyVerifiedAt: scan1.body.verifiedAt,
      previousGateId: 'GATE-01'
    });
  });

  it('3 & 7. rejects tampered, unknown, and wrong-event QR tokens as INVALID', async () => {
    const { ticket } = await createPaidBookingWithQrToken(eventId, 1);

    // Forged / tampered token
    const tampered = `${ticket.qrToken.slice(0, -4)}AAAA`;
    const badRes = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validatorToken}`)
      .send({ qrToken: tampered, gateId: 'GATE-01' });
    expect(badRes.status).toBe(200);
    expect(badRes.body.status).toBe('INVALID');
    expect(badRes.body.entryAllowed).toBe(false);

    // Random gibberish QR string
    const randomRes = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validatorToken}`)
      .send({ qrToken: 'not-a-valid-qr-payload', gateId: 'GATE-01' });
    expect(randomRes.status).toBe(200);
    expect(randomRes.body.status).toBe('INVALID');
    expect(randomRes.body.entryAllowed).toBe(false);

    // Ticket belonging to eventId scanned at a gate locked to otherEventId
    const wrongEventRes = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validatorToken}`)
      .send({ qrToken: ticket.qrToken, gateId: 'GATE-01', eventId: otherEventId });
    expect(wrongEventRes.status).toBe(200);
    expect(wrongEventRes.body.status).toBe('INVALID');
    expect(wrongEventRes.body.entryAllowed).toBe(false);
    expect(wrongEventRes.body.reason).toMatch(/different event/i);
  });

  it('4, 5 & 6. rejects cancelled bookings, unpaid pending bookings, and refunded tickets', async () => {
    // 4. Cancelled booking
    const cancelledCase = await createPaidBookingWithQrToken(eventId, 2);
    const cancelRes = await request(ctx.app)
      .post(`/api/bookings/${cancelledCase.bookingId}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(cancelRes.status).toBe(200);

    const scanCancelled = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validatorToken}`)
      .send({ qrToken: cancelledCase.ticket.qrToken, gateId: 'GATE-01' });
    expect(scanCancelled.status).toBe(200);
    expect(scanCancelled.body.status).toBe('INVALID');
    expect(scanCancelled.body.entryAllowed).toBe(false);

    // 5. Unpaid ticket (simulate a ticket row whose booking is still pending_payment)
    const unpaidCase = await createPaidBookingWithQrToken(eventId, 3);
    ctx.db
      .prepare("UPDATE bookings SET status = 'pending_payment' WHERE id = ?")
      .run(unpaidCase.bookingId);
    const scanUnpaid = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validatorToken}`)
      .send({ qrToken: unpaidCase.ticket.qrToken, gateId: 'GATE-01' });
    expect(scanUnpaid.status).toBe(200);
    expect(scanUnpaid.body.status).toBe('INVALID');
    expect(scanUnpaid.body.entryAllowed).toBe(false);

    // 6. Refunded ticket
    const refundedCase = await createPaidBookingWithQrToken(eventId, 4);
    const refundRes = await request(ctx.app)
      .post('/api/payments/refund')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ bookingId: refundedCase.bookingId });
    expect(refundRes.status).toBe(200);

    const scanRefunded = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validatorToken}`)
      .send({ qrToken: refundedCase.ticket.qrToken, gateId: 'GATE-01' });
    expect(scanRefunded.status).toBe(200);
    expect(scanRefunded.body.status).toBe('INVALID');
    expect(scanRefunded.body.entryAllowed).toBe(false);
  });

  it('8 & 9. guarantees exactly one VALID entry when two gate scanners scan the same ticket concurrently and handles network retries idempotently', async () => {
    const { ticket } = await createPaidBookingWithQrToken(eventId, 5);

    // Two different gate scanners race simultaneously
    const [r1, r2] = await Promise.all([
      request(ctx.app)
        .post('/api/gate/validate')
        .set('Authorization', `Bearer ${validatorToken}`)
        .send({ qrToken: ticket.qrToken, gateId: 'GATE-A' }),
      request(ctx.app)
        .post('/api/gate/validate')
        .set('Authorization', `Bearer ${validator2Token}`)
        .send({ qrToken: ticket.qrToken, gateId: 'GATE-B' })
    ]);

    const statuses = [r1.body.status, r2.body.status].sort();
    expect(statuses).toEqual(['ALREADY_USED', 'VALID']);
    expect([r1.body.entryAllowed, r2.body.entryAllowed].filter(Boolean)).toHaveLength(1);

    // Scanner retry using Idempotency-Key returns cached original response cleanly without altering verification record
    const freshTicket = await createPaidBookingWithQrToken(eventId, 6);
    const retry1 = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validatorToken}`)
      .set('Idempotency-Key', 'gate-retry-1')
      .send({ qrToken: freshTicket.ticket.qrToken, gateId: 'GATE-03' });
    const retry2 = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validatorToken}`)
      .set('Idempotency-Key', 'gate-retry-1')
      .send({ qrToken: freshTicket.ticket.qrToken, gateId: 'GATE-03' });

    expect(retry1.status).toBe(200);
    expect(retry1.body.status).toBe('VALID');
    expect(retry2.status).toBe(200);
    expect(retry2.body.status).toBe('VALID');
    expect(retry2.body.verifiedAt).toBe(retry1.body.verifiedAt);

    // Any subsequent fresh scan is STILL denied as ALREADY_USED
    const subsequent = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validator2Token}`)
      .send({ qrToken: freshTicket.ticket.qrToken, gateId: 'GATE-04' });
    expect(subsequent.body.status).toBe('ALREADY_USED');
    expect(subsequent.body.entryAllowed).toBe(false);
    expect(seatIds.length).toBeGreaterThan(0);
  });

  it('10. blocks unauthenticated requests (401) and non-validator customers (403)', async () => {
    const { ticket } = await createPaidBookingWithQrToken(eventId, 7);

    const noAuth = await request(ctx.app)
      .post('/api/gate/validate')
      .send({ qrToken: ticket.qrToken, gateId: 'GATE-01' });
    expect(noAuth.status).toBe(401);

    const custAuth = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ qrToken: ticket.qrToken, gateId: 'GATE-01' });
    expect(custAuth.status).toBe(403);
  });

  it('11. rejects tickets scanned more than 2 hours before event start (e.g. next month) and accepts once within 2 hours', async () => {
    const nextMonthRes = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'GATE-NEXT-MONTH',
        name: 'Next Month Gala',
        venue: 'Grand Hall',
        category: 'concert',
        dateTime: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        ticketPrice: 150,
        seatsAvailable: 5
      });
    expect(nextMonthRes.status).toBe(201);
    const nextMonthEventId = nextMonthRes.body.event.id;

    const { ticket } = await createPaidBookingWithQrToken(nextMonthEventId, 0);

    const earlyScan = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validatorToken}`)
      .send({ qrToken: ticket.qrToken, gateId: 'GATE-01' });
    expect(earlyScan.status).toBe(200);
    expect(earlyScan.body.status).toBe('INVALID');
    expect(earlyScan.body.entryAllowed).toBe(false);
    expect(earlyScan.body.reason).toMatch(/2 hours before/i);

    // Verify ticket was NOT consumed by the early scan
    const row = ctx.db
      .prepare('SELECT verification_status FROM tickets WHERE id = ?')
      .get(ticket.id) as { verification_status: string };
    expect(row.verification_status).toBe('unverified');

    // Move event to 90 minutes from now (inside 2-hour gate window) -> VALID
    ctx.db
      .prepare('UPDATE events SET date_time = ? WHERE id = ?')
      .run(new Date(Date.now() + 90 * 60_000).toISOString(), nextMonthEventId);

    const validScan = await request(ctx.app)
      .post('/api/gate/validate')
      .set('Authorization', `Bearer ${validatorToken}`)
      .send({ qrToken: ticket.qrToken, gateId: 'GATE-01' });
    expect(validScan.status).toBe(200);
    expect(validScan.body.status).toBe('VALID');
    expect(validScan.body.entryAllowed).toBe(true);
  });
});

