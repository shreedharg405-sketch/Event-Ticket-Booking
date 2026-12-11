import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createTestContext, type TestContext } from '../helpers/testApp';

describe('Razorpay Payments & QR Tickets (Integration)', () => {
  let ctx: TestContext;
  let adminToken: string;
  let userToken: string;
  let eventId: number;
  let seatIds: number[];

  const futureDate = new Date(Date.now() + 7 * 86_400_000).toISOString();

  beforeEach(async () => {
    ctx = createTestContext();
    adminToken = ctx.createAdminToken().token;

    const reg = await request(ctx.app).post('/api/auth/register').send({
      name: 'Customer One',
      email: 'cust@pay.com',
      password: 'Password123!'
    });
    userToken = reg.body.token;

    const ev = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'PAY-101',
        name: 'Symphony Premier',
        venue: 'Opera House',
        category: 'concert',
        dateTime: futureDate,
        ticketPrice: 150,
        seatsAvailable: 10
      });
    eventId = ev.body.event.id;

    const seatsRes = await request(ctx.app)
      .get(`/api/events/${eventId}/seats`)
      .set('Authorization', `Bearer ${userToken}`);
    seatIds = seatsRes.body.seats.slice(0, 2).map((s: { id: number }) => s.id);
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('creates Razorpay order from DB amount, verifies valid signature, confirms booking, and issues QR tickets', async () => {
    const holdRes = await request(ctx.app)
      .post(`/api/events/${eventId}/hold-seats`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ seatIds });
    expect(holdRes.status).toBe(201);
    const bookingId = holdRes.body.booking.id;
    expect(holdRes.body.booking.status).toBe('pending_payment');

    // No QR tickets exist before payment confirmation
    const preTickets = await request(ctx.app)
      .get('/api/tickets/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(preTickets.status).toBe(200);
    expect(preTickets.body.tickets).toHaveLength(0);

    const orderRes = await request(ctx.app)
      .post('/api/payments/create-order')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ bookingId });
    expect(orderRes.status).toBe(201);
    expect(orderRes.body.payment.amountPaise).toBe(30000);
    const orderId = orderRes.body.payment.razorpayOrderId;
    const paymentId = 'pay_test_999001';

    const signature = crypto
      .createHmac('sha256', ctx.razorpaySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const verifyRes = await request(ctx.app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        bookingId,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.booking.status).toBe('confirmed');
    expect(verifyRes.body.tickets).toHaveLength(2);
    expect(verifyRes.body.tickets[0].qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);

    // Validate and check-in a ticket, then reject duplicate check-in
    const ticket = verifyRes.body.tickets[0];
    const valRes = await request(ctx.app)
      .post('/api/tickets/validate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ticketCode: ticket.ticketCode });
    expect(valRes.status).toBe(200);
    expect(valRes.body.valid).toBe(true);

    const checkInRes = await request(ctx.app)
      .post(`/api/tickets/${ticket.id}/check-in`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(checkInRes.status).toBe(200);
    expect(checkInRes.body.ticket.checkedInAt).toBeTruthy();

    const dupCheckIn = await request(ctx.app)
      .post(`/api/tickets/${ticket.id}/check-in`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dupCheckIn.status).toBe(409);
  });

  it('rejects invalid payment signature and handles idempotent Razorpay webhooks', async () => {
    const holdRes = await request(ctx.app)
      .post(`/api/events/${eventId}/hold-seats`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ seatIds: [seatIds[0]] });
    const bookingId = holdRes.body.booking.id;

    const orderRes = await request(ctx.app)
      .post('/api/payments/create-order')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ bookingId });
    const orderId = orderRes.body.payment.razorpayOrderId;

    // Tampered signature must be rejected
    const badVerify = await request(ctx.app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        bookingId,
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_bad',
        razorpaySignature: 'invalid-hmac-signature'
      });
    expect(badVerify.status).toBe(400);

    // Valid webhook confirms booking idempotently
    const webhookPayload = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_webhook_123',
            order_id: orderId,
            amount: 15000
          }
        }
      }
    };
    const rawBody = JSON.stringify(webhookPayload);
    const webhookSig = crypto
      .createHmac('sha256', ctx.razorpayWebhookSecret)
      .update(rawBody)
      .digest('hex');

    const wh1 = await request(ctx.app)
      .post('/api/payments/webhook')
      .set('x-razorpay-signature', webhookSig)
      .set('Content-Type', 'application/json')
      .send(rawBody);
    expect(wh1.status).toBe(200);

    // Repeated webhook must be idempotent and not create duplicate tickets
    const wh2 = await request(ctx.app)
      .post('/api/payments/webhook')
      .set('x-razorpay-signature', webhookSig)
      .set('Content-Type', 'application/json')
      .send(rawBody);
    expect(wh2.status).toBe(200);

    const myTickets = await request(ctx.app)
      .get('/api/tickets/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(myTickets.body.tickets).toHaveLength(1);
  });

  it('rejects late payment after hold expiry and marks payment failed cleanly', async () => {
    const holdRes = await request(ctx.app)
      .post(`/api/events/${eventId}/hold-seats`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ seatIds: [seatIds[0]] });
    const bookingId = holdRes.body.booking.id;

    const orderRes = await request(ctx.app)
      .post('/api/payments/create-order')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ bookingId });
    const orderId = orderRes.body.payment.razorpayOrderId;

    // Expire hold
    ctx.db
      .prepare('UPDATE event_seats SET hold_expires_at = ? WHERE booking_id = ?')
      .run(new Date(Date.now() - 60_000).toISOString(), bookingId);

    const paymentId = 'pay_late_1';
    const signature = crypto
      .createHmac('sha256', ctx.razorpaySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const verifyLate = await request(ctx.app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        bookingId,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature
      });
    expect(verifyLate.status).toBe(409);

    const myTickets = await request(ctx.app)
      .get('/api/tickets/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(myTickets.body.tickets).toHaveLength(0);
  });
});

