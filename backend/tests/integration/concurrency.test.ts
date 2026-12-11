import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createTestContext, type TestContext } from '../helpers/testApp';

describe('Concurrency & Seat Hold Rules (Integration)', () => {
  let ctx: TestContext;
  let adminToken: string;
  let aliceToken: string;
  let bobToken: string;
  let eventId: number;

  const futureDate = new Date(Date.now() + 7 * 86_400_000).toISOString();

  beforeEach(async () => {
    ctx = createTestContext();
    adminToken = ctx.createAdminToken().token;

    const regAlice = await request(ctx.app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@conc.com',
      password: 'Password123!'
    });
    aliceToken = regAlice.body.token;

    const regBob = await request(ctx.app).post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@conc.com',
      password: 'Password123!'
    });
    bobToken = regBob.body.token;

    const ev = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'CONC-01',
        name: 'Limited VIP Gala',
        venue: 'Grand Hall',
        category: 'concert',
        dateTime: futureDate,
        ticketPrice: 100,
        seatsAvailable: 5
      });
    eventId = ev.body.event.id;
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('allows only one user to hold the same seat when two users request simultaneously', async () => {
    const seatsRes = await request(ctx.app)
      .get(`/api/events/${eventId}/seats`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(seatsRes.status).toBe(200);
    expect(seatsRes.body.seats).toHaveLength(5);

    const targetSeatId = seatsRes.body.seats[0].id;

    const [resAlice, resBob] = await Promise.all([
      request(ctx.app)
        .post(`/api/events/${eventId}/hold-seats`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ seatIds: [targetSeatId] }),
      request(ctx.app)
        .post(`/api/events/${eventId}/hold-seats`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ seatIds: [targetSeatId] })
    ]);

    const statuses = [resAlice.status, resBob.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
  });

  it('prevents over-allocating inventory when two users simultaneously book 4 out of 5 seats', async () => {
    const [res1, res2] = await Promise.all([
      request(ctx.app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ tickets: 4 }),
      request(ctx.app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ tickets: 4 })
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]);

    const evAfter = await request(ctx.app)
      .get(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(evAfter.body.event.seatsAvailable).toBe(1);
  });

  it('rejects all-or-nothing seat hold if even one requested seat is unavailable', async () => {
    const seatsRes = await request(ctx.app)
      .get(`/api/events/${eventId}/seats`)
      .set('Authorization', `Bearer ${aliceToken}`);
    const [seat1, seat2, seat3] = seatsRes.body.seats;

    // Alice holds seat1
    const hold1 = await request(ctx.app)
      .post(`/api/events/${eventId}/hold-seats`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ seatIds: [seat1.id] });
    expect(hold1.status).toBe(201);

    // Bob requests [seat1, seat2, seat3] -> must fail completely and leave seat2 & seat3 AVAILABLE
    const hold2 = await request(ctx.app)
      .post(`/api/events/${eventId}/hold-seats`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ seatIds: [seat1.id, seat2.id, seat3.id] });
    expect(hold2.status).toBe(409);

    const seatsAfter = await request(ctx.app)
      .get(`/api/events/${eventId}/seats`)
      .set('Authorization', `Bearer ${bobToken}`);
    const s2 = seatsAfter.body.seats.find((s: { id: number }) => s.id === seat2.id);
    const s3 = seatsAfter.body.seats.find((s: { id: number }) => s.id === seat3.id);
    expect(s2.status).toBe('AVAILABLE');
    expect(s3.status).toBe('AVAILABLE');
  });

  it('releases expired seat holds automatically so other users can reserve them', async () => {
    const seatsRes = await request(ctx.app)
      .get(`/api/events/${eventId}/seats`)
      .set('Authorization', `Bearer ${aliceToken}`);
    const seatId = seatsRes.body.seats[0].id;

    const hold = await request(ctx.app)
      .post(`/api/events/${eventId}/hold-seats`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ seatIds: [seatId] });
    expect(hold.status).toBe(201);

    // Force hold expiration in DB
    ctx.db
      .prepare('UPDATE event_seats SET hold_expires_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 60_000).toISOString(), seatId);

    const bobHold = await request(ctx.app)
      .post(`/api/events/${eventId}/hold-seats`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ seatIds: [seatId] });
    expect(bobHold.status).toBe(201);
  });
});

