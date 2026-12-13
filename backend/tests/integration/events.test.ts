import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createTestContext, type TestContext } from '../helpers/testApp';

describe('Events API (Integration)', () => {
  let ctx: TestContext;
  let adminToken: string;
  let userToken: string;

  const futureDays = (days: number) =>
    new Date(Date.now() + days * 86_400_000).toISOString();

  beforeEach(async () => {
    ctx = createTestContext();
    adminToken = ctx.createAdminToken().token;

    const reg = await request(ctx.app).post('/api/auth/register').send({
      name: 'Regular User',
      email: 'user@events.com',
      password: 'Password123!'
    });
    userToken = reg.body.token;
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('requires authentication for all event endpoints', async () => {
    const resList = await request(ctx.app).get('/api/events');
    expect(resList.status).toBe(401);

    const resCreate = await request(ctx.app).post('/api/events').send({});
    expect(resCreate.status).toBe(401);
  });

  it('allows Admin to create, update, and delete events, while blocking non-admins', async () => {
    const payload = {
      eventCode: 'CONF-101',
      name: 'AI DevCon',
      venue: 'Convention Center',
      category: 'conference',
      dateTime: futureDays(10),
      ticketPrice: 199,
      seatsAvailable: 250
    };

    // Regular user forbidden
    const forbiddenCreate = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${userToken}`)
      .send(payload);
    expect(forbiddenCreate.status).toBe(403);

    // Admin creates event
    const createRes = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload);
    expect(createRes.status).toBe(201);
    expect(createRes.body.event.eventCode).toBe('CONF-101');
    const eventId = createRes.body.event.id;

    // Duplicate eventCode rejected
    const dupRes = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...payload, name: 'Another Event' });
    expect(dupRes.status).toBe(409);

    // Regular user cannot update or delete
    const forbiddenUpdate = await request(ctx.app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Hacked Name' });
    expect(forbiddenUpdate.status).toBe(403);

    const forbiddenDelete = await request(ctx.app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(forbiddenDelete.status).toBe(403);

    // Admin updates event
    const updateRes = await request(ctx.app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'AI DevCon 2026', ticketPrice: 249 });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.event.name).toBe('AI DevCon 2026');
    expect(updateRes.body.event.ticketPrice).toBe(249);

    // Admin deletes event
    const deleteRes = await request(ctx.app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleteRes.status).toBe(200);

    const listAfter = await request(ctx.app)
      .get('/api/events')
      .set('Authorization', `Bearer ${userToken}`);
    expect(listAfter.body.events).toHaveLength(0);
  });

  it('lists only upcoming events on GET /api/events', async () => {
    await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'PAST-01',
        name: 'Past Concert',
        venue: 'Old Hall',
        category: 'concert',
        dateTime: futureDays(-2),
        ticketPrice: 50,
        seatsAvailable: 100
      });

    await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'UP-01',
        name: 'Future Concert',
        venue: 'New Arena',
        category: 'concert',
        dateTime: futureDays(5),
        ticketPrice: 75,
        seatsAvailable: 100
      });

    const res = await request(ctx.app)
      .get('/api/events')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.events[0].eventCode).toBe('UP-01');
  });

  it('supports searching events by name, venue, category, date range, and price range', async () => {
    const events = [
      {
        eventCode: 'SRCH-1',
        name: 'Neon Rock Festival',
        venue: 'Madison Square',
        category: 'concert',
        dateTime: futureDays(5),
        ticketPrice: 120,
        seatsAvailable: 80
      },
      {
        eventCode: 'SRCH-2',
        name: 'Cloud Architecture Conf',
        venue: 'Moscone West',
        category: 'conference',
        dateTime: futureDays(15),
        ticketPrice: 300,
        seatsAvailable: 150
      },
      {
        eventCode: 'SRCH-3',
        name: 'Hamlet Stage Play',
        venue: 'Royal Theatre',
        category: 'theatre',
        dateTime: futureDays(25),
        ticketPrice: 55,
        seatsAvailable: 60
      }
    ];

    for (const ev of events) {
      await request(ctx.app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(ev);
    }

    const byName = await request(ctx.app)
      .get('/api/events/search?name=neon')
      .set('Authorization', `Bearer ${userToken}`);
    expect(byName.status).toBe(200);
    expect(byName.body.events).toHaveLength(1);
    expect(byName.body.events[0].eventCode).toBe('SRCH-1');

    const byVenue = await request(ctx.app)
      .get('/api/events/search?venue=moscone')
      .set('Authorization', `Bearer ${userToken}`);
    expect(byVenue.body.events).toHaveLength(1);
    expect(byVenue.body.events[0].eventCode).toBe('SRCH-2');

    const byCategory = await request(ctx.app)
      .get('/api/events/search?category=theatre')
      .set('Authorization', `Bearer ${userToken}`);
    expect(byCategory.body.events).toHaveLength(1);
    expect(byCategory.body.events[0].eventCode).toBe('SRCH-3');

    const byPriceRange = await request(ctx.app)
      .get('/api/events/search?minPrice=100&maxPrice=200')
      .set('Authorization', `Bearer ${userToken}`);
    expect(byPriceRange.body.events).toHaveLength(1);
    expect(byPriceRange.body.events[0].eventCode).toBe('SRCH-1');

    const byDateRange = await request(ctx.app)
      .get(`/api/events/search?startDate=${encodeURIComponent(futureDays(10))}&endDate=${encodeURIComponent(futureDays(20))}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(byDateRange.body.events).toHaveLength(1);
    expect(byDateRange.body.events[0].eventCode).toBe('SRCH-2');

    const byKeyword = await request(ctx.app)
      .get('/api/events/search?q=royal')
      .set('Authorization', `Bearer ${userToken}`);
    expect(byKeyword.status).toBe(200);
    expect(byKeyword.body.events).toHaveLength(1);
    expect(byKeyword.body.events[0].eventCode).toBe('SRCH-3');
  });

  it('creates and updates VIP, Gold, and Standard event_seats matching sectionSeats inputs', async () => {
    const mismatchRes = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'SEC-ERR',
        name: 'Mismatch Gala',
        venue: 'Hall',
        category: 'concert',
        dateTime: futureDays(5),
        ticketPrice: 80,
        seatsAvailable: 20,
        sectionSeats: { vip: 4, gold: 6, standard: 5 }
      });
    expect(mismatchRes.status).toBe(400);

    const createRes = await request(ctx.app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'SEC-15',
        name: 'Sectioned Concert',
        venue: 'Grand Arena',
        category: 'concert',
        dateTime: futureDays(5),
        ticketPrice: 120,
        seatsAvailable: 15,
        sectionSeats: { vip: 4, gold: 6, standard: 5 }
      });
    expect(createRes.status).toBe(201);
    const createdId = createRes.body.event.id;

    const seatsRes = await request(ctx.app)
      .get(`/api/events/${createdId}/seats`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(seatsRes.status).toBe(200);
    expect(seatsRes.body.seats).toHaveLength(15);

    const vip = seatsRes.body.seats.filter((s: { tier?: string }) => s.tier === 'VIP');
    const gold = seatsRes.body.seats.filter((s: { tier?: string }) => s.tier === 'Gold');
    const standard = seatsRes.body.seats.filter(
      (s: { tier?: string }) => s.tier === 'Standard'
    );
    expect(vip.map((s: { seatLabel: string }) => s.seatLabel)).toEqual([
      'A1',
      'A2',
      'A3',
      'A4'
    ]);
    expect(gold.map((s: { seatLabel: string }) => s.seatLabel)).toEqual([
      'B1',
      'B2',
      'B3',
      'B4',
      'B5',
      'B6'
    ]);
    expect(standard.map((s: { seatLabel: string }) => s.seatLabel)).toEqual([
      'C1',
      'C2',
      'C3',
      'C4',
      'C5'
    ]);

    const updateRes = await request(ctx.app)
      .put(`/api/events/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        seatsAvailable: 10,
        sectionSeats: { vip: 2, gold: 4, standard: 4 }
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.event.seatsAvailable).toBe(10);

    const updatedSeatsRes = await request(ctx.app)
      .get(`/api/events/${createdId}/seats`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(updatedSeatsRes.body.seats).toHaveLength(10);
    expect(
      updatedSeatsRes.body.seats.filter((s: { tier?: string }) => s.tier === 'VIP')
    ).toHaveLength(2);
    expect(
      updatedSeatsRes.body.seats.filter((s: { tier?: string }) => s.tier === 'Gold')
    ).toHaveLength(4);
    expect(
      updatedSeatsRes.body.seats.filter((s: { tier?: string }) => s.tier === 'Standard')
    ).toHaveLength(4);
  });

  it('enforces category seat capacity limits (hall<=90, theatre<=200, conference<=300, concert<=400, sports<=400)', async () => {
    const cases = [
      { category: 'hall', bad: 91, ok: 90, code: 'LIM-HALL' },
      { category: 'theatre', bad: 201, ok: 200, code: 'LIM-THT' },
      { category: 'conference', bad: 301, ok: 300, code: 'LIM-CONF' },
      { category: 'concert', bad: 401, ok: 400, code: 'LIM-CON' },
      { category: 'sports', bad: 401, ok: 400, code: 'LIM-SPT' }
    ];

    for (const c of cases) {
      const overRes = await request(ctx.app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${c.code}-BAD`,
          name: `Over ${c.category}`,
          venue: 'Venue',
          category: c.category,
          dateTime: futureDays(5),
          ticketPrice: 50,
          seatsAvailable: c.bad
        });
      expect(overRes.status).toBe(400);

      const okRes = await request(ctx.app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${c.code}-OK`,
          name: `Valid ${c.category}`,
          venue: 'Venue',
          category: c.category,
          dateTime: futureDays(5),
          ticketPrice: 50,
          seatsAvailable: c.ok
        });
      expect(okRes.status).toBe(201);
      expect(okRes.body.event.seatsAvailable).toBe(c.ok);
    }
  });
});

