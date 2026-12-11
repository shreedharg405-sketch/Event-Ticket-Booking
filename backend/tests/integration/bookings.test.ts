import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createTestContext, type TestContext } from '../helpers/testApp';

describe('Bookings API (Integration)', () => {
  let ctx: TestContext;
  let adminToken: string;
  let aliceToken: string;
  let bobToken: string;
  let upcomingEventId: number;

  const futureDays = (days: number) =>
    new Date(Date.now() + days * 86_400_000).toISOString();

  beforeEach(async () => {
    ctx = createTestContext();
    adminToken = ctx.createAdminToken().token;

    const regAlice = await request(ctx.app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@book.com',
      password: 'Password123!'
    });
    aliceToken = regAlice.body.token;

    const regBob = await request(ctx.app).post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@book.com',
      password: 'Password123!'
    });
    bobToken = regBob.body.token;

    const evRes = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'LIVE-99',
        name: 'World Tour Live',
        venue: 'O2 Arena',
        category: 'concert',
        dateTime: futureDays(7),
        ticketPrice: 80,
        seatsAvailable: 10
      });
    upcomingEventId = evRes.body.event.id;
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('books tickets, deducts seats, records booking details, and returns them in GET /api/bookings/me', async () => {
    const bookRes = await request(ctx.app)
      .post(`/api/events/${upcomingEventId}/book`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ tickets: 4 });

    expect(bookRes.status).toBe(201);
    expect(bookRes.body.booking).toMatchObject({
      eventId: upcomingEventId,
      tickets: 4,
      totalPrice: 320,
      status: 'confirmed'
    });
    expect(bookRes.body.booking.bookedAt).toBeDefined();
    expect(bookRes.body.event.seatsAvailable).toBe(6);

    const meRes = await request(ctx.app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.bookings).toHaveLength(1);
    expect(meRes.body.bookings[0].event.eventCode).toBe('LIVE-99');

    // Bob's bookings should be empty
    const bobMe = await request(ctx.app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${bobToken}`);
    expect(bobMe.body.bookings).toHaveLength(0);
  });

  it('rejects invalid ticket counts or overbooking without changing seatsAvailable', async () => {
    const zeroRes = await request(ctx.app)
      .post(`/api/events/${upcomingEventId}/book`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ tickets: 0 });
    expect(zeroRes.status).toBe(400);

    const floatRes = await request(ctx.app)
      .post(`/api/events/${upcomingEventId}/book`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ tickets: 2.5 });
    expect(floatRes.status).toBe(400);

    const overRes = await request(ctx.app)
      .post(`/api/events/${upcomingEventId}/book`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ tickets: 11 });
    expect(overRes.status).toBe(400);

    const listRes = await request(ctx.app)
      .get('/api/events')
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(listRes.body.events[0].seatsAvailable).toBe(10);
  });

  it('allows Admin only to add seats via POST /api/events/:id/add-seats', async () => {
    const userAdd = await request(ctx.app)
      .post(`/api/events/${upcomingEventId}/add-seats`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ seats: 20 });
    expect(userAdd.status).toBe(403);

    const invalidSeats = await request(ctx.app)
      .post(`/api/events/${upcomingEventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 0 });
    expect(invalidSeats.status).toBe(400);

    const adminAdd = await request(ctx.app)
      .post(`/api/events/${upcomingEventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 50 });
    expect(adminAdd.status).toBe(200);
    expect(adminAdd.body.event.seatsAvailable).toBe(60);
  });

  it('enforces cancellation ownership, restores seats, and blocks double or past cancellations', async () => {
    const bookRes = await request(ctx.app)
      .post(`/api/events/${upcomingEventId}/book`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ tickets: 3 });
    const bookingId = bookRes.body.booking.id;

    // Bob cannot cancel Alice's booking
    const bobCancel = await request(ctx.app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${bobToken}`);
    expect(bobCancel.status).toBe(403);

    // Alice cancels successfully
    const aliceCancel = await request(ctx.app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(aliceCancel.status).toBe(200);
    expect(aliceCancel.body.booking.status).toBe('cancelled');
    expect(aliceCancel.body.event.seatsAvailable).toBe(10);

    // Double cancellation rejected
    const secondCancel = await request(ctx.app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(secondCancel.status).toBe(400);

    // Create a booking directly and then move event to the past -> cannot cancel
    const rebook = await request(ctx.app)
      .post(`/api/events/${upcomingEventId}/book`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ tickets: 2 });

    await request(ctx.app)
      .put(`/api/events/${upcomingEventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ dateTime: futureDays(-1) });

    const pastCancel = await request(ctx.app)
      .post(`/api/bookings/${rebook.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(pastCancel.status).toBe(400);
  });
});

