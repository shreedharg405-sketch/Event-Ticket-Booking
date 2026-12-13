import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createTestContext, type TestContext } from '../helpers/testApp';

describe('Idempotency & Server Reliability (Integration)', () => {
  let ctx: TestContext;
  let adminToken: string;
  let userToken: string;
  let userId: number;
  let eventId: number;
  let seatIds: number[];

  const futureDate = new Date(Date.now() + 10 * 86_400_000).toISOString();

  beforeEach(async () => {
    ctx = createTestContext();
    adminToken = ctx.createAdminToken().token;

    const reg = await request(ctx.app)
      .post('/api/auth/register')
      .set('Idempotency-Key', 'idem-register-cust-1')
      .send({
        name: 'Idem Customer',
        email: 'idem@test.com',
        password: 'Password123!'
      });
    expect(reg.status).toBe(201);
    userToken = reg.body.token;
    userId = reg.body.user.id;

    const ev = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'IDEM-2026-01',
        name: 'Reliability Symphony',
        venue: 'Grand Hall',
        category: 'concert',
        dateTime: futureDate,
        ticketPrice: 120,
        seatsAvailable: 6
      });
    eventId = ev.body.event.id;

    const seatsRes = await request(ctx.app)
      .get(`/api/events/${eventId}/seats`)
      .set('Authorization', `Bearer ${userToken}`);
    seatIds = seatsRes.body.seats.map((s: { id: number }) => s.id);
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('replays POST /api/auth/register when retried with same Idempotency-Key and rejects mismatch with 409', async () => {
    const retry = await request(ctx.app)
      .post('/api/auth/register')
      .set('Idempotency-Key', 'idem-register-cust-1')
      .send({
        name: 'Idem Customer',
        email: 'idem@test.com',
        password: 'Password123!'
      });
    expect(retry.status).toBe(201);
    expect(retry.body.user.id).toBe(userId);

    const mismatch = await request(ctx.app)
      .post('/api/auth/register')
      .set('Idempotency-Key', 'idem-register-cust-1')
      .send({
        name: 'Different Person',
        email: 'other@test.com',
        password: 'Password123!'
      });
    expect(mismatch.status).toBe(409);
  });

  it('creates exactly one booking on repeated POST /api/events/:id/book retries and rejects payload mismatch with 409', async () => {
    const key = 'idem-book-2-tickets';

    const r1 = await request(ctx.app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', key)
      .send({ tickets: 2 });
    expect(r1.status).toBe(201);
    expect(r1.body.booking.tickets).toBe(2);
    expect(r1.body.event.seatsAvailable).toBe(4);

    // Retry 2 & Retry 3 return original booking without deducting seats again
    const r2 = await request(ctx.app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', key)
      .send({ tickets: 2 });
    expect(r2.status).toBe(201);
    expect(r2.body.booking.id).toBe(r1.body.booking.id);

    const r3 = await request(ctx.app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', key)
      .send({ tickets: 2 });
    expect(r3.status).toBe(201);
    expect(r3.body.booking.id).toBe(r1.body.booking.id);

    const evRes = await request(ctx.app)
      .get(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(evRes.body.event.seatsAvailable).toBe(4);

    // Same key with different payload -> 409 Conflict
    const conflict = await request(ctx.app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', key)
      .send({ tickets: 3 });
    expect(conflict.status).toBe(409);
  });

  it('prevents duplicate seat additions on POST /api/events/:id/add-seats retries', async () => {
    const key = 'idem-add-seats-4';
    const a1 = await request(ctx.app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', key)
      .send({ seats: 4 });
    expect(a1.status).toBe(200);
    expect(a1.body.event.seatsAvailable).toBe(10);

    const a2 = await request(ctx.app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', key)
      .send({ seats: 4 });
    expect(a2.status).toBe(200);
    expect(a2.body.event.seatsAvailable).toBe(10);
  });

  it('prevents duplicate bookings under concurrent identical requests and prevents overselling under concurrent different requests', async () => {
    const [c1, c2] = await Promise.all([
      request(ctx.app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('Idempotency-Key', 'idem-concurrent-same')
        .send({ tickets: 2 }),
      request(ctx.app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('Idempotency-Key', 'idem-concurrent-same')
        .send({ tickets: 2 })
    ]);

    const statuses = [c1.status, c2.status];
    expect(statuses).toContain(201);
    expect(statuses.every((s) => s === 201 || s === 409)).toBe(true);

    const myBookings1 = await request(ctx.app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(myBookings1.body.bookings).toHaveLength(1);

    // Remaining seats = 4. Two concurrent different requests for 3 seats each -> only 1 succeeds
    const [d1, d2] = await Promise.all([
      request(ctx.app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('Idempotency-Key', 'idem-race-a')
        .send({ tickets: 3 }),
      request(ctx.app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('Idempotency-Key', 'idem-race-b')
        .send({ tickets: 3 })
    ]);
    const raceStatuses = [d1.status, d2.status].sort();
    expect(raceStatuses).toEqual([201, 400]);

    const evRes = await request(ctx.app)
      .get(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(evRes.body.event.seatsAvailable).toBe(1);
  });

  it('handles idempotent Razorpay order creation, verification, /api/webhooks/razorpay deduplication, cancellation, and refund', async () => {
    const holdRes = await request(ctx.app)
      .post(`/api/events/${eventId}/hold-seats`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'idem-hold-1')
      .send({ seatIds: [seatIds[0], seatIds[1]] });
    expect(holdRes.status).toBe(201);
    const bookingId = holdRes.body.booking.id;

    // Retrying hold with same key returns same pending booking
    const holdRetry = await request(ctx.app)
      .post(`/api/events/${eventId}/hold-seats`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'idem-hold-1')
      .send({ seatIds: [seatIds[0], seatIds[1]] });
    expect(holdRetry.status).toBe(201);
    expect(holdRetry.body.booking.id).toBe(bookingId);

    // Idempotent order creation
    const order1 = await request(ctx.app)
      .post('/api/payments/create-order')
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'idem-order-1')
      .send({ bookingId });
    const order2 = await request(ctx.app)
      .post('/api/payments/create-order')
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'idem-order-1')
      .send({ bookingId });
    expect(order1.status).toBe(201);
    expect(order2.status).toBe(201);
    expect(order2.body.payment.razorpayOrderId).toBe(
      order1.body.payment.razorpayOrderId
    );

    const orderId = order1.body.payment.razorpayOrderId;
    const paymentId = 'pay_idem_001';
    const sig = crypto
      .createHmac('sha256', ctx.razorpaySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    // Duplicate verify does not duplicate payment records or tickets
    const v1 = await request(ctx.app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'idem-verify-1')
      .send({
        bookingId,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: sig
      });
    const v2 = await request(ctx.app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'idem-verify-1')
      .send({
        bookingId,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: sig
      });
    expect(v1.status).toBe(200);
    expect(v2.status).toBe(200);
    expect(v1.body.tickets).toHaveLength(2);
    expect(v2.body.tickets).toHaveLength(2);

    // Duplicate Razorpay webhook via /api/webhooks/razorpay with x-razorpay-event-id is processed once
    const whBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: { id: paymentId, order_id: orderId, amount: 24000 }
        }
      }
    });
    const whSig = crypto
      .createHmac('sha256', ctx.razorpayWebhookSecret)
      .update(whBody)
      .digest('hex');

    const w1 = await request(ctx.app)
      .post('/api/webhooks/razorpay')
      .set('x-razorpay-signature', whSig)
      .set('x-razorpay-event-id', 'evt_rzp_unique_1')
      .set('Content-Type', 'application/json')
      .send(whBody);
    const w2 = await request(ctx.app)
      .post('/api/webhooks/razorpay')
      .set('x-razorpay-signature', whSig)
      .set('x-razorpay-event-id', 'evt_rzp_unique_1')
      .set('Content-Type', 'application/json')
      .send(whBody);
    expect(w1.status).toBe(200);
    expect(w2.status).toBe(200);
    expect(w2.body.idempotent).toBe(true);

    // Duplicate cancellation returns seats once and replays original response
    const cancel1 = await request(ctx.app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'idem-cancel-1');
    const cancel2 = await request(ctx.app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'idem-cancel-1');
    expect(cancel1.status).toBe(200);
    expect(cancel2.status).toBe(200);
    expect(cancel2.body.event.seatsAvailable).toBe(6);

    // Duplicate refund processes once and transitions payment to REFUNDED
    const refund1 = await request(ctx.app)
      .post('/api/payments/refund')
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'idem-refund-1')
      .send({ bookingId });
    const refund2 = await request(ctx.app)
      .post('/api/payments/refund')
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'idem-refund-1')
      .send({ bookingId });
    expect(refund1.status).toBe(200);
    expect(refund1.body.payment.status).toBe('REFUNDED');
    expect(refund2.status).toBe(200);
    expect(refund2.body.payment.status).toBe('REFUNDED');
  });

  it('recovers interrupted processing idempotency keys safely on retry and verifies /api/health DB status', async () => {
    const health = await request(ctx.app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.database).toBe('ok');

    // Simulate an abandoned in-flight 'processing' record from a crashed server
    const staleCreatedAt = new Date(Date.now() - 120_000).toISOString();
    const requestHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ tickets: 1 }))
      .digest('hex');

    ctx.db
      .prepare(
        `INSERT INTO idempotency_keys (id, user_id, scope_key, idempotency_key, method, path, request_hash, status, created_at, updated_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'processing', ?, ?, ?)`
      )
      .run(
        'stale-uuid-1',
        userId,
        `user:${userId}`,
        'idem-abandoned-1',
        'POST',
        `/api/events/${eventId}/book`,
        requestHash,
        staleCreatedAt,
        staleCreatedAt,
        new Date(Date.now() + 86_400_000).toISOString()
      );

    // Recovery service sweeps stale 'processing' records, allowing safe client retry
    const recovered = ctx.recoveryService.recoverStaleProcessingKeys(60_000);
    expect(recovered).toBeGreaterThanOrEqual(1);

    const retryAfterCrash = await request(ctx.app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'idem-abandoned-1')
      .send({ tickets: 1 });
    expect(retryAfterCrash.status).toBe(201);
    expect(retryAfterCrash.body.booking.tickets).toBe(1);
  });
});

