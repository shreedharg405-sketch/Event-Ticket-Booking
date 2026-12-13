import { Hono } from 'hono';
import { requireAdmin, requireAuth, type AppVariables } from '../context';
import { randomHex } from '../crypto';
import {
  insertTieredSeats,
  mapEventRow,
  mapSeatRow,
  releaseExpiredHolds,
  syncAvailableSeatsCount
} from '../dbHelpers';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  type WorkerEnv
} from '../types';
import {
  assertCategorySeatLimit,
  validateNonEmptyString,
  validateNonNegativeNumber,
  validateNonNegativeWholeNumber,
  validatePositiveWholeNumber,
  validateSectionSeats
} from '../validators';

const SEAT_HOLD_DURATION_MS = 5 * 60 * 1000;

function parseId(raw: string | undefined, label: string): number {
  const n = Number(raw);
  if (!raw || !Number.isInteger(n) || n < 1) {
    throw new ValidationError(`Invalid ${label} parameter`);
  }
  return n;
}

export function createEventRoutes() {
  const router = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();

  router.use('*', requireAuth);

  router.get('/', async (c) => {
    const includePast = c.req.query('includePast') === 'true';
    const nowIso = new Date().toISOString();
    await releaseExpiredHolds(c.env.DB, nowIso);

    const rows = includePast
      ? await c.env.DB.prepare('SELECT * FROM events ORDER BY date_time ASC').all<
          Record<string, unknown>
        >()
      : await c.env.DB.prepare(
          'SELECT * FROM events WHERE date_time >= ? ORDER BY date_time ASC'
        )
          .bind(nowIso)
          .all<Record<string, unknown>>();

    return c.json({ events: (rows.results ?? []).map(mapEventRow) }, 200);
  });

  router.get('/search', async (c) => {
    const nowIso = new Date().toISOString();
    await releaseExpiredHolds(c.env.DB, nowIso);

    const conditions: string[] = [];
    const params: unknown[] = [];

    const includePast = c.req.query('includePast') === 'true';
    if (!includePast) {
      conditions.push('date_time >= ?');
      params.push(nowIso);
    }

    const q = c.req.query('q')?.trim().toLowerCase();
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        '(LOWER(name) LIKE ? OR LOWER(venue) LIKE ? OR LOWER(category) LIKE ? OR LOWER(event_code) LIKE ?)'
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    const name = c.req.query('name')?.trim().toLowerCase();
    if (name) {
      conditions.push('LOWER(name) LIKE ?');
      params.push(`%${name}%`);
    }

    const venue = c.req.query('venue')?.trim().toLowerCase();
    if (venue) {
      conditions.push('LOWER(venue) LIKE ?');
      params.push(`%${venue}%`);
    }

    const category = c.req.query('category')?.trim().toLowerCase();
    if (category) {
      conditions.push('LOWER(category) = ?');
      params.push(category);
    }

    const startDate = c.req.query('startDate')?.trim();
    if (startDate) {
      const parsed = new Date(startDate);
      if (!Number.isNaN(parsed.getTime())) {
        conditions.push('date_time >= ?');
        params.push(parsed.toISOString());
      }
    }

    const endDate = c.req.query('endDate')?.trim();
    if (endDate) {
      const normalized = endDate.length <= 10 ? `${endDate}T23:59:59.999Z` : endDate;
      const parsed = new Date(normalized);
      if (!Number.isNaN(parsed.getTime())) {
        conditions.push('date_time <= ?');
        params.push(parsed.toISOString());
      }
    }

    const minPrice = c.req.query('minPrice');
    if (minPrice !== undefined && minPrice !== '') {
      const n = Number(minPrice);
      if (Number.isFinite(n)) {
        conditions.push('ticket_price >= ?');
        params.push(n);
      }
    }

    const maxPrice = c.req.query('maxPrice');
    if (maxPrice !== undefined && maxPrice !== '') {
      const n = Number(maxPrice);
      if (Number.isFinite(n)) {
        conditions.push('ticket_price <= ?');
        params.push(n);
      }
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await c.env.DB.prepare(
      `SELECT * FROM events ${whereClause} ORDER BY date_time ASC`
    )
      .bind(...params)
      .all<Record<string, unknown>>();

    return c.json({ events: (rows.results ?? []).map(mapEventRow) }, 200);
  });

  router.get('/:id', async (c) => {
    const id = parseId(c.req.param('id'), 'event ID');
    await releaseExpiredHolds(c.env.DB);
    const row = await c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
      .bind(id)
      .first<Record<string, unknown>>();
    if (!row) throw new NotFoundError('Event not found');
    return c.json({ event: mapEventRow(row) }, 200);
  });

  router.get('/:id/seats', async (c) => {
    const id = parseId(c.req.param('id'), 'event ID');
    await releaseExpiredHolds(c.env.DB);

    const ev = await c.env.DB.prepare('SELECT id, total_seats, seats_available FROM events WHERE id = ?')
      .bind(id)
      .first<{ id: number; total_seats: number; seats_available: number }>();
    if (!ev) throw new NotFoundError('Event not found');

    const seatsResult = await c.env.DB.prepare(
      `SELECT s.*, b.user_id AS booking_user_id
       FROM event_seats s
       LEFT JOIN bookings b ON s.booking_id = b.id
       WHERE s.event_id = ?
       ORDER BY s.id ASC`
    )
      .bind(id)
      .all<Record<string, unknown>>();

    let seats = seatsResult.results ?? [];
    if (seats.length === 0 && ev.seats_available > 0) {
      await insertTieredSeats(c.env.DB, id, ev.seats_available);
      const reloaded = await c.env.DB.prepare(
        `SELECT s.*, b.user_id AS booking_user_id
         FROM event_seats s
         LEFT JOIN bookings b ON s.booking_id = b.id
         WHERE s.event_id = ?
         ORDER BY s.id ASC`
      )
        .bind(id)
        .all<Record<string, unknown>>();
      seats = reloaded.results ?? [];
    }

    const userId = c.get('auth')!.userId;
    return c.json({ seats: seats.map((r) => mapSeatRow(r, userId)) }, 200);
  });

  router.post('/', requireAdmin, async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const eventCode = validateNonEmptyString(body.eventCode, 'eventCode').toUpperCase();
    const name = validateNonEmptyString(body.name, 'name');
    const venue = validateNonEmptyString(body.venue, 'venue');
    const category = validateNonEmptyString(body.category, 'category').toLowerCase();
    const rawDate = validateNonEmptyString(body.dateTime, 'dateTime');
    const parsedDate = new Date(rawDate);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new ValidationError('dateTime must be a valid ISO date string');
    }
    const ticketPrice = validateNonNegativeNumber(body.ticketPrice, 'ticketPrice');
    const seatsAvailable = validateNonNegativeWholeNumber(
      body.seatsAvailable,
      'seatsAvailable'
    );
    assertCategorySeatLimit(category, seatsAvailable);
    const sectionSeats = validateSectionSeats(body.sectionSeats, seatsAvailable);

    const dup = await c.env.DB.prepare('SELECT id FROM events WHERE UPPER(event_code) = ?')
      .bind(eventCode)
      .first();
    if (dup) throw new ConflictError('An event with this event code already exists');

    const now = new Date().toISOString();
    const res = await c.env.DB.prepare(
      `INSERT INTO events
        (event_code, name, venue, category, date_time, ticket_price, seats_available, total_seats, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        eventCode,
        name,
        venue,
        category,
        parsedDate.toISOString(),
        ticketPrice,
        seatsAvailable,
        seatsAvailable,
        now,
        now
      )
      .run();

    const eventId = Number(res.meta.last_row_id);
    if (seatsAvailable > 0) {
      await insertTieredSeats(c.env.DB, eventId, seatsAvailable, sectionSeats);
    }

    const created = await c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
      .bind(eventId)
      .first<Record<string, unknown>>();
    return c.json({ event: mapEventRow(created!) }, 201);
  });

  router.put('/:id', requireAdmin, async (c) => {
    const id = parseId(c.req.param('id'), 'event ID');
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

    const existing = await c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
      .bind(id)
      .first<Record<string, unknown>>();
    if (!existing) throw new NotFoundError('Event not found');

    const nextCode =
      body.eventCode !== undefined
        ? validateNonEmptyString(body.eventCode, 'eventCode').toUpperCase()
        : String(existing.event_code);
    if (nextCode !== String(existing.event_code)) {
      const dup = await c.env.DB.prepare(
        'SELECT id FROM events WHERE UPPER(event_code) = ? AND id != ?'
      )
        .bind(nextCode, id)
        .first();
      if (dup) throw new ConflictError('An event with this event code already exists');
    }

    const nextName =
      body.name !== undefined ? validateNonEmptyString(body.name, 'name') : String(existing.name);
    const nextVenue =
      body.venue !== undefined
        ? validateNonEmptyString(body.venue, 'venue')
        : String(existing.venue);
    const nextCategory =
      body.category !== undefined
        ? validateNonEmptyString(body.category, 'category').toLowerCase()
        : String(existing.category).toLowerCase();

    let nextDate = String(existing.date_time);
    if (body.dateTime !== undefined) {
      const rawDate = validateNonEmptyString(body.dateTime, 'dateTime');
      const d = new Date(rawDate);
      if (Number.isNaN(d.getTime())) {
        throw new ValidationError('dateTime must be a valid ISO date string');
      }
      nextDate = d.toISOString();
    }

    const nextPrice =
      body.ticketPrice !== undefined
        ? validateNonNegativeNumber(body.ticketPrice, 'ticketPrice')
        : Number(existing.ticket_price);
    const nextSeatsCount =
      body.seatsAvailable !== undefined
        ? validateNonNegativeWholeNumber(body.seatsAvailable, 'seatsAvailable')
        : Number(existing.seats_available);

    assertCategorySeatLimit(nextCategory, nextSeatsCount);
    const sectionSeats =
      body.sectionSeats !== undefined
        ? validateSectionSeats(body.sectionSeats, nextSeatsCount)
        : undefined;

    const now = new Date().toISOString();
    if (body.seatsAvailable !== undefined || sectionSeats !== undefined) {
      const locked = await c.env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM event_seats WHERE event_id = ? AND status IN ('HELD', 'BOOKED')`
      )
        .bind(id)
        .first<{ cnt: number }>();

      if (Number(locked?.cnt ?? 0) === 0) {
        await c.env.DB.prepare('DELETE FROM event_seats WHERE event_id = ?').bind(id).run();
        await insertTieredSeats(c.env.DB, id, nextSeatsCount, sectionSeats);
      }
    }

    await c.env.DB.prepare(
      `UPDATE events
       SET event_code = ?, name = ?, venue = ?, category = ?, date_time = ?, ticket_price = ?, seats_available = ?, total_seats = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        nextCode,
        nextName,
        nextVenue,
        nextCategory,
        nextDate,
        nextPrice,
        nextSeatsCount,
        nextSeatsCount,
        now,
        id
      )
      .run();

    await syncAvailableSeatsCount(c.env.DB, id);
    const updated = await c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
      .bind(id)
      .first<Record<string, unknown>>();
    return c.json({ event: mapEventRow(updated!) }, 200);
  });

  router.delete('/:id', requireAdmin, async (c) => {
    const id = parseId(c.req.param('id'), 'event ID');
    const existing = await c.env.DB.prepare('SELECT id FROM events WHERE id = ?').bind(id).first();
    if (!existing) throw new NotFoundError('Event not found');
    await c.env.DB.prepare('DELETE FROM events WHERE id = ?').bind(id).run();
    return c.json({ message: 'Event deleted successfully' }, 200);
  });

  router.post('/:id/add-seats', requireAdmin, async (c) => {
    const id = parseId(c.req.param('id'), 'event ID');
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const countToAdd = validatePositiveWholeNumber(body.seats, 'seats');

    const ev = await c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
      .bind(id)
      .first<Record<string, unknown>>();
    if (!ev) throw new NotFoundError('Event not found');

    const totalRow = await c.env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM event_seats WHERE event_id = ?'
    )
      .bind(id)
      .first<{ cnt: number }>();
    const existingTotal = Number(totalRow?.cnt ?? ev.total_seats ?? 0);
    assertCategorySeatLimit(String(ev.category), existingTotal + countToAdd);

    await insertTieredSeats(c.env.DB, id, countToAdd, undefined, existingTotal);
    await syncAvailableSeatsCount(c.env.DB, id);

    const updated = await c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
      .bind(id)
      .first<Record<string, unknown>>();
    return c.json({ event: mapEventRow(updated!) }, 200);
  });

  router.post('/:id/hold-seats', async (c) => {
    const eventId = parseId(c.req.param('id'), 'event ID');
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const rawSeatIds = body.seatIds;
    if (!Array.isArray(rawSeatIds) || rawSeatIds.length === 0) {
      throw new ValidationError('At least one seat must be selected');
    }

    const seatIds = Array.from(
      new Set(rawSeatIds.map((sid) => validatePositiveWholeNumber(Number(sid), 'seatId')))
    );
    if (seatIds.length !== rawSeatIds.length) {
      throw new ValidationError('Duplicate seat IDs are not allowed');
    }

    const nowIso = new Date().toISOString();
    await releaseExpiredHolds(c.env.DB, nowIso);

    const evRow = await c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
      .bind(eventId)
      .first<Record<string, unknown>>();
    if (!evRow) throw new NotFoundError('Event not found');
    const event = mapEventRow(evRow);
    if (new Date(event.dateTime).getTime() <= Date.now()) {
      throw new ValidationError('Past or already started events cannot be booked');
    }

    const placeholders = seatIds.map(() => '?').join(', ');
    const foundSeats = await c.env.DB.prepare(
      `SELECT id, seat_label, status FROM event_seats WHERE event_id = ? AND id IN (${placeholders})`
    )
      .bind(eventId, ...seatIds)
      .all<{ id: number; seat_label: string; status: string }>();

    if ((foundSeats.results ?? []).length !== seatIds.length) {
      throw new ValidationError('One or more selected seats do not belong to this event');
    }

    const unavailable = (foundSeats.results ?? []).filter((s) => s.status !== 'AVAILABLE');
    if (unavailable.length > 0) {
      throw new ConflictError(
        `Seat(s) ${unavailable.map((s) => s.seat_label).join(', ')} are no longer available`
      );
    }

    const userId = c.get('auth')!.userId;
    const holdExpiresAt = new Date(Date.now() + SEAT_HOLD_DURATION_MS).toISOString();
    const totalPrice = Number((event.ticketPrice * seatIds.length).toFixed(2));

    const bookingRes = await c.env.DB.prepare(
      `INSERT INTO bookings (user_id, event_id, tickets, total_price, booked_at, status, ticket_mode)
       VALUES (?, ?, ?, ?, ?, 'pending_payment', 'individual')`
    )
      .bind(userId, eventId, seatIds.length, totalPrice, nowIso)
      .run();

    const bookingId = Number(bookingRes.meta.last_row_id);

    // Atomic conditional claim across all selected seats
    const claimRes = await c.env.DB.prepare(
      `UPDATE event_seats
       SET status = 'HELD', booking_id = ?, hold_expires_at = ?
       WHERE event_id = ? AND status = 'AVAILABLE' AND id IN (${placeholders})`
    )
      .bind(bookingId, holdExpiresAt, eventId, ...seatIds)
      .run();

    if (Number(claimRes.meta.changes ?? 0) !== seatIds.length) {
      // Rollback any partial seats and remove orphaned pending booking
      await c.env.DB.batch([
        c.env.DB.prepare(
          `UPDATE event_seats SET status = 'AVAILABLE', booking_id = NULL, hold_expires_at = NULL WHERE booking_id = ?`
        ).bind(bookingId),
        c.env.DB.prepare('DELETE FROM bookings WHERE id = ?').bind(bookingId)
      ]);
      throw new ConflictError('One or more selected seats are no longer available');
    }

    const linkStmts = seatIds.map((sid) =>
      c.env.DB.prepare('INSERT INTO booking_seats (booking_id, event_seat_id) VALUES (?, ?)').bind(
        bookingId,
        sid
      )
    );
    await c.env.DB.batch(linkStmts);
    await syncAvailableSeatsCount(c.env.DB, eventId);

    const [updatedEv, heldSeats] = await Promise.all([
      c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
        .bind(eventId)
        .first<Record<string, unknown>>(),
      c.env.DB.prepare(
        `SELECT s.*, b.user_id AS booking_user_id
         FROM event_seats s
         LEFT JOIN bookings b ON s.booking_id = b.id
         WHERE s.booking_id = ?
         ORDER BY s.id ASC`
      )
        .bind(bookingId)
        .all<Record<string, unknown>>()
    ]);

    return c.json(
      {
        booking: {
          id: bookingId,
          userId,
          eventId,
          tickets: seatIds.length,
          totalPrice,
          bookedAt: nowIso,
          status: 'pending_payment' as const,
          ticketMode: 'individual' as const
        },
        event: mapEventRow(updatedEv || evRow),
        seats: (heldSeats.results ?? []).map((r) => mapSeatRow(r, userId)),
        holdExpiresAt
      },
      201
    );
  });

  // Fallback direct booking endpoint
  router.post('/:id/book', async (c) => {
    const eventId = parseId(c.req.param('id'), 'event ID');
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const validTickets = validatePositiveWholeNumber(body.tickets, 'tickets');
    const nowIso = new Date().toISOString();
    await releaseExpiredHolds(c.env.DB, nowIso);

    const evRow = await c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
      .bind(eventId)
      .first<Record<string, unknown>>();
    if (!evRow) throw new NotFoundError('Event not found');
    const event = mapEventRow(evRow);
    if (new Date(event.dateTime).getTime() <= Date.now()) {
      throw new ValidationError('Past or already started events cannot be booked');
    }

    const availRows = await c.env.DB.prepare(
      `SELECT id FROM event_seats WHERE event_id = ? AND status = 'AVAILABLE' ORDER BY id ASC LIMIT ?`
    )
      .bind(eventId, validTickets)
      .all<{ id: number }>();

    const seatIds = (availRows.results ?? []).map((r) => r.id);
    if (seatIds.length < validTickets) {
      throw new ValidationError('Not enough available seats for this booking');
    }

    const userId = c.get('auth')!.userId;
    const totalPrice = Number((event.ticketPrice * validTickets).toFixed(2));
    const bookingRes = await c.env.DB.prepare(
      `INSERT INTO bookings (user_id, event_id, tickets, total_price, booked_at, status, ticket_mode)
       VALUES (?, ?, ?, ?, ?, 'confirmed', 'individual')`
    )
      .bind(userId, eventId, validTickets, totalPrice, nowIso)
      .run();
    const bookingId = Number(bookingRes.meta.last_row_id);

    const placeholders = seatIds.map(() => '?').join(', ');
    await c.env.DB.prepare(
      `UPDATE event_seats SET status = 'BOOKED', booking_id = ? WHERE id IN (${placeholders})`
    )
      .bind(bookingId, ...seatIds)
      .run();

    await syncAvailableSeatsCount(c.env.DB, eventId);
    const updatedEv = await c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
      .bind(eventId)
      .first<Record<string, unknown>>();

    return c.json(
      {
        booking: {
          id: bookingId,
          userId,
          eventId,
          tickets: validTickets,
          totalPrice,
          bookedAt: nowIso,
          status: 'confirmed',
          ticketMode: 'individual',
          event: mapEventRow(updatedEv || evRow),
          ticketRef: randomHex(4).toUpperCase()
        },
        event: mapEventRow(updatedEv || evRow),
        tickets: []
      },
      201
    );
  });

  return router;
}
