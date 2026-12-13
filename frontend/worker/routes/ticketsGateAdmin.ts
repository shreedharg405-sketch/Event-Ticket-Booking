import { Hono } from 'hono';
import {
  getQrSigningSecret,
  requireAdmin,
  requireAuth,
  requireValidatorOrAdmin,
  type AppVariables
} from '../context';
import { hashPassword, verifyQrToken } from '../crypto';
import { mapEventRow, mapTicketRow, mapUserRow } from '../dbHelpers';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  type TicketPassMode,
  type WorkerEnv
} from '../types';
import { validateEmail, validateNonEmptyString, validatePassword } from '../validators';

const GATE_OPEN_BEFORE_EVENT_MS = 2 * 60 * 60 * 1000;

function parseId(raw: string | undefined, label: string): number {
  const n = Number(raw);
  if (!raw || !Number.isInteger(n) || n < 1) {
    throw new ValidationError(`Invalid ${label} parameter`);
  }
  return n;
}

function resolveSeatCategory(seatLabel: string): string {
  const prefix = /^[A-Za-z]+/.exec(seatLabel.trim())?.[0]?.toUpperCase() || '';
  if (prefix === 'A') return 'VIP';
  if (prefix === 'B' || prefix === 'C') return 'Gold';
  return 'Standard';
}

function parseGroupSeatLabels(seatLabel: string): string[] {
  return seatLabel
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function createTicketRoutes() {
  const router = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();
  router.use('*', requireAuth);

  router.get('/me', async (c) => {
    const auth = c.get('auth')!;
    const rows = await c.env.DB.prepare(
      `SELECT t.*, b.user_id, b.status AS booking_status,
              e.id AS e_id, e.event_code, e.name AS e_name, e.venue, e.category, e.date_time,
              e.ticket_price, e.seats_available, e.total_seats, e.created_at AS e_created_at, e.updated_at AS e_updated_at
       FROM tickets t
       JOIN bookings b ON t.booking_id = b.id
       JOIN events e ON b.event_id = e.id
       WHERE b.user_id = ?
       ORDER BY t.created_at DESC, t.id DESC`
    )
      .bind(auth.userId)
      .all<Record<string, unknown>>();

    const tickets = (rows.results ?? []).map((r) => ({
      ...mapTicketRow(r),
      event: mapEventRow({
        id: r.e_id,
        event_code: r.event_code,
        name: r.e_name,
        venue: r.venue,
        category: r.category,
        date_time: r.date_time,
        ticket_price: r.ticket_price,
        seats_available: r.seats_available,
        total_seats: r.total_seats,
        created_at: r.e_created_at,
        updated_at: r.e_updated_at
      })
    }));

    return c.json({ tickets }, 200);
  });

  router.post('/validate', requireValidatorOrAdmin, async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const ticketCode = String(body.ticketCode || '').trim();
    if (!ticketCode) throw new ValidationError('ticketCode is required');

    const r = await c.env.DB.prepare(
      `SELECT t.*, b.status AS booking_status, e.id AS e_id, e.event_code, e.name AS e_name, e.venue,
              e.category, e.date_time, e.ticket_price, e.seats_available, e.total_seats,
              e.created_at AS e_created_at, e.updated_at AS e_updated_at
       FROM tickets t
       JOIN bookings b ON t.booking_id = b.id
       JOIN events e ON b.event_id = e.id
       WHERE t.ticket_code = ?`
    )
      .bind(ticketCode)
      .first<Record<string, unknown>>();

    if (!r) throw new NotFoundError('Ticket not found');

    const ticket = {
      ...mapTicketRow(r),
      event: mapEventRow({
        id: r.e_id,
        event_code: r.event_code,
        name: r.e_name,
        venue: r.venue,
        category: r.category,
        date_time: r.date_time,
        ticket_price: r.ticket_price,
        seats_available: r.seats_available,
        total_seats: r.total_seats,
        created_at: r.e_created_at,
        updated_at: r.e_updated_at
      })
    };

    if (ticket.status === 'CANCELLED' || String(r.booking_status) === 'cancelled') {
      return c.json({ valid: false, reason: 'Ticket has been cancelled', ticket }, 200);
    }
    if (ticket.checkedInAt || ticket.verificationStatus === 'verified') {
      return c.json({ valid: false, reason: 'Ticket has already been checked in', ticket }, 200);
    }

    const msUntilStart = Date.parse(String(r.date_time)) - Date.now();
    if (msUntilStart > GATE_OPEN_BEFORE_EVENT_MS) {
      const openTime = new Date(Date.parse(String(r.date_time)) - GATE_OPEN_BEFORE_EVENT_MS);
      return c.json(
        {
          valid: false,
          reason: `Entry opens 2 hours before event start (${openTime.toLocaleString()})`,
          ticket
        },
        200
      );
    }

    return c.json({ valid: true, ticket }, 200);
  });

  router.post('/:id/check-in', requireValidatorOrAdmin, async (c) => {
    const id = parseId(c.req.param('id'), 'ticket ID');
    const now = new Date().toISOString();
    const res = await c.env.DB.prepare(
      `UPDATE tickets
       SET verification_status = 'verified', verified_at = ?, checked_in_at = ?
       WHERE id = ? AND status = 'ACTIVE' AND verification_status = 'unverified'`
    )
      .bind(now, now, id)
      .run();

    if (Number(res.meta.changes ?? 0) === 0) {
      throw new ConflictError('Ticket cannot be checked in (already verified or cancelled)');
    }

    const r = await c.env.DB.prepare('SELECT * FROM tickets WHERE id = ?')
      .bind(id)
      .first<Record<string, unknown>>();
    return c.json({ ticket: mapTicketRow(r!) }, 200);
  });

  return router;
}

export function createGateRoutes() {
  const router = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();
  router.use('*', requireAuth, requireValidatorOrAdmin);

  async function lookupGateTicket(db: D1Database, ticketCode: string) {
    return db
      .prepare(
        `SELECT t.*, b.status AS booking_status, b.user_id AS booking_user_id,
                e.id AS event_id, e.name AS event_name, e.date_time AS event_date_time,
                u.name AS attendee_name, p.status AS payment_status,
                vb.name AS verified_by_name
         FROM tickets t
         JOIN bookings b ON t.booking_id = b.id
         JOIN events e ON b.event_id = e.id
         JOIN users u ON b.user_id = u.id
         LEFT JOIN payments p ON p.booking_id = b.id
         LEFT JOIN users vb ON t.verified_by = vb.id
         WHERE t.ticket_code = ?`
      )
      .bind(ticketCode)
      .first<Record<string, unknown>>();
  }

  async function checkEligibility(
    db: D1Database,
    qrToken: string,
    qrSecret: string,
    expectedEventId?: number
  ) {
    const decoded = await verifyQrToken(qrToken, qrSecret);
    if (!decoded) {
      return {
        ok: false as const,
        result: {
          status: 'INVALID' as const,
          entryAllowed: false as const,
          reason: 'Invalid or tampered QR ticket signature'
        }
      };
    }

    const lookup = await lookupGateTicket(db, decoded.ticketCode);
    if (!lookup) {
      return {
        ok: false as const,
        result: { status: 'INVALID' as const, entryAllowed: false as const, reason: 'Unknown ticket record' }
      };
    }

    if (lookup.qr_token_hash && String(lookup.qr_token_hash) !== decoded.tokenHash) {
      return {
        ok: false as const,
        result: {
          status: 'INVALID' as const,
          entryAllowed: false as const,
          reason: 'QR token mismatch or revoked'
        }
      };
    }

    if (expectedEventId !== undefined && Number(lookup.event_id) !== expectedEventId) {
      return {
        ok: false as const,
        result: {
          status: 'INVALID' as const,
          entryAllowed: false as const,
          reason: 'Ticket belongs to a different event'
        }
      };
    }

    if (String(lookup.payment_status) === 'REFUNDED') {
      return {
        ok: false as const,
        result: {
          status: 'INVALID' as const,
          entryAllowed: false as const,
          reason: 'Ticket payment has been refunded'
        }
      };
    }

    if (String(lookup.status) === 'CANCELLED' || String(lookup.booking_status) === 'cancelled') {
      return {
        ok: false as const,
        result: {
          status: 'INVALID' as const,
          entryAllowed: false as const,
          reason: 'Ticket has been cancelled'
        }
      };
    }

    if (String(lookup.verification_status) === 'revoked') {
      return {
        ok: false as const,
        result: { status: 'INVALID' as const, entryAllowed: false as const, reason: 'Ticket has been revoked' }
      };
    }

    if (
      String(lookup.booking_status) !== 'confirmed' ||
      (lookup.payment_status !== null && String(lookup.payment_status) !== 'CAPTURED')
    ) {
      return {
        ok: false as const,
        result: {
          status: 'INVALID' as const,
          entryAllowed: false as const,
          reason: 'Booking payment is incomplete or unpaid'
        }
      };
    }

    const eventStartMs = Date.parse(String(lookup.event_date_time));
    const msUntilStart = eventStartMs - Date.now();
    if (msUntilStart > GATE_OPEN_BEFORE_EVENT_MS) {
      const openDate = new Date(eventStartMs - GATE_OPEN_BEFORE_EVENT_MS);
      return {
        ok: false as const,
        result: {
          status: 'INVALID' as const,
          entryAllowed: false as const,
          reason: `Ticket not valid yet — entry opens 2 hours before event start (${openDate.toLocaleString()})`
        }
      };
    }

    return { ok: true as const, lookup };
  }

  router.post('/validate', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const qrToken = typeof body.qrToken === 'string' ? body.qrToken : '';
    if (!qrToken.trim()) throw new ValidationError('qrToken is required');

    const gateId = typeof body.gateId === 'string' && body.gateId.trim() ? body.gateId.trim() : 'GATE-01';
    const expectedEventId =
      body.eventId !== undefined && body.eventId !== null && body.eventId !== ''
        ? Number(body.eventId)
        : undefined;

    const auth = c.get('auth')!;
    const check = await checkEligibility(
      c.env.DB,
      qrToken,
      getQrSigningSecret(c.env),
      expectedEventId
    );
    if (!check.ok) {
      return c.json(check.result, 200);
    }

    const { lookup } = check;
    const ticketIdNum = Number(lookup.id);
    const ticketCode = String(lookup.ticket_code);
    const passType = (lookup.pass_type ? String(lookup.pass_type) : 'individual') as TicketPassMode;
    const seatLabel = String(lookup.seat_label);
    const seatCount = Number(lookup.seat_count ?? 1);
    const eventName = String(lookup.event_name);
    const attendeeName = String(lookup.attendee_name);

    if (passType === 'group' && seatCount > 1) {
      const allSeats = parseGroupSeatLabels(seatLabel);
      const checkedRes = await c.env.DB.prepare(
        `SELECT seat_label, verified_at, verified_gate_id, verified_by
         FROM ticket_seat_checkins WHERE ticket_id = ? ORDER BY id ASC`
      )
        .bind(ticketIdNum)
        .all<Record<string, unknown>>();

      const checkedInSeats = (checkedRes.results ?? []).map((r) => ({
        seatLabel: String(r.seat_label),
        verifiedAt: String(r.verified_at),
        verifiedGateId: String(r.verified_gate_id),
        verifiedBy: r.verified_by != null ? Number(r.verified_by) : null
      }));
      const checkedSet = new Set(checkedInSeats.map((s) => s.seatLabel));
      const remainingSeats = allSeats.filter((s) => !checkedSet.has(s));

      if (String(lookup.verification_status) === 'verified' || remainingSeats.length === 0) {
        return c.json(
          {
            status: 'ALREADY_USED' as const,
            entryAllowed: false,
            ticketId: ticketCode,
            eventName,
            seatLabel,
            passType,
            seatCount,
            allSeats,
            checkedInSeats,
            previouslyVerifiedAt: lookup.verified_at ? String(lookup.verified_at) : null,
            previousGateId: lookup.verified_gate_id ? String(lookup.verified_gate_id) : null,
            verifiedByName: lookup.verified_by_name ? String(lookup.verified_by_name) : null,
            reason: `All ${allSeats.length} members in this Group Pass have already entered`
          },
          200
        );
      }

      return c.json(
        {
          status: 'GROUP_CHECKIN' as const,
          entryAllowed: false,
          ticketId: ticketCode,
          eventName,
          seatLabel,
          passType: 'group' as const,
          seatCount,
          attendeeName,
          ticketCategory: resolveSeatCategory(allSeats[0] || seatLabel),
          allSeats,
          checkedInSeats,
          remainingSeats,
          gateId
        },
        200
      );
    }

    const now = new Date().toISOString();
    const atomicRes = await c.env.DB.prepare(
      `UPDATE tickets
       SET verification_status = 'verified', verified_at = ?, verified_gate_id = ?, verified_by = ?, checked_in_at = ?
       WHERE id = ? AND verification_status = 'unverified'`
    )
      .bind(now, gateId, auth.userId, now, ticketIdNum)
      .run();

    if (Number(atomicRes.meta.changes ?? 0) === 0) {
      const latest = await lookupGateTicket(c.env.DB, ticketCode);
      return c.json(
        {
          status: 'ALREADY_USED' as const,
          entryAllowed: false,
          ticketId: ticketCode,
          eventName,
          seatLabel,
          passType,
          seatCount,
          previouslyVerifiedAt: latest?.verified_at ? String(latest.verified_at) : null,
          previousGateId: latest?.verified_gate_id ? String(latest.verified_gate_id) : null,
          verifiedByName: latest?.verified_by_name ? String(latest.verified_by_name) : null,
          reason: 'Ticket has already been scanned for entry'
        },
        200
      );
    }

    return c.json(
      {
        status: 'VALID' as const,
        entryAllowed: true,
        ticketId: ticketCode,
        eventName,
        seatLabel,
        passType,
        seatCount,
        attendeeName,
        ticketCategory: resolveSeatCategory(seatLabel),
        verifiedAt: now,
        gateId
      },
      200
    );
  });

  router.post('/validate/group-admit', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const qrToken = typeof body.qrToken === 'string' ? body.qrToken : '';
    const seatLabels = Array.isArray(body.seatLabels)
      ? body.seatLabels.map((s) => String(s).trim()).filter(Boolean)
      : [];
    if (!qrToken.trim()) throw new ValidationError('qrToken is required');
    if (seatLabels.length === 0) throw new ValidationError('seatLabels array is required');

    const gateId = typeof body.gateId === 'string' && body.gateId.trim() ? body.gateId.trim() : 'GATE-01';
    const expectedEventId =
      body.eventId !== undefined && body.eventId !== null && body.eventId !== ''
        ? Number(body.eventId)
        : undefined;

    const auth = c.get('auth')!;
    const check = await checkEligibility(
      c.env.DB,
      qrToken,
      getQrSigningSecret(c.env),
      expectedEventId
    );
    if (!check.ok) {
      return c.json(check.result, 200);
    }

    const { lookup } = check;
    const ticketIdNum = Number(lookup.id);
    const ticketCode = String(lookup.ticket_code);
    const allSeats = parseGroupSeatLabels(String(lookup.seat_label));
    const validSelected = seatLabels.filter((s) => allSeats.includes(s));
    if (validSelected.length === 0) {
      throw new ValidationError('Selected seat labels do not belong to this group pass');
    }

    const now = new Date().toISOString();
    const stmts = validSelected.map((label) =>
      c.env.DB.prepare(
        `INSERT OR IGNORE INTO ticket_seat_checkins (ticket_id, seat_label, verified_at, verified_gate_id, verified_by)
         VALUES (?, ?, ?, ?, ?)`
      ).bind(ticketIdNum, label, now, gateId, auth.userId)
    );
    await c.env.DB.batch(stmts);

    const allCheckedRes = await c.env.DB.prepare(
      `SELECT seat_label FROM ticket_seat_checkins WHERE ticket_id = ?`
    )
      .bind(ticketIdNum)
      .all<{ seat_label: string }>();
    const checkedSet = new Set((allCheckedRes.results ?? []).map((r) => r.seat_label));
    const remainingSeats = allSeats.filter((s) => !checkedSet.has(s));

    if (remainingSeats.length === 0) {
      await c.env.DB.prepare(
        `UPDATE tickets SET verification_status = 'verified', verified_at = ?, verified_gate_id = ?, verified_by = ?, checked_in_at = ?
         WHERE id = ?`
      )
        .bind(now, gateId, auth.userId, now, ticketIdNum)
        .run();
    }

    return c.json(
      {
        status: 'VALID' as const,
        entryAllowed: true,
        ticketId: ticketCode,
        eventName: String(lookup.event_name),
        seatLabel: validSelected.join(', '),
        passType: 'group' as const,
        seatCount: allSeats.length,
        admittedSeats: validSelected,
        checkedInCount: checkedSet.size,
        remainingCount: remainingSeats.length,
        remainingSeats,
        attendeeName: String(lookup.attendee_name),
        ticketCategory: resolveSeatCategory(validSelected[0]),
        verifiedAt: now,
        gateId
      },
      200
    );
  });

  return router;
}

export function createAdminRoutes() {
  const router = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();
  router.use('*', requireAuth, requireAdmin);

  router.get('/bookings', async (c) => {
    const rows = await c.env.DB.prepare(
      `SELECT b.*, u.name AS u_name, u.email AS u_email,
              e.id AS e_id, e.event_code, e.name AS e_name, e.venue, e.category, e.date_time,
              e.ticket_price, e.seats_available, e.total_seats, e.created_at AS e_created_at, e.updated_at AS e_updated_at
       FROM bookings b
       JOIN users u ON b.user_id = u.id
       JOIN events e ON b.event_id = e.id
       ORDER BY b.booked_at DESC, b.id DESC`
    ).all<Record<string, unknown>>();

    const bookings = (rows.results ?? []).map((r) => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      eventId: Number(r.event_id),
      tickets: Number(r.tickets),
      totalPrice: Number(r.total_price),
      bookedAt: String(r.booked_at),
      status: String(r.status),
      userName: String(r.u_name),
      userEmail: String(r.u_email),
      event: mapEventRow({
        id: r.e_id,
        event_code: r.event_code,
        name: r.e_name,
        venue: r.venue,
        category: r.category,
        date_time: r.date_time,
        ticket_price: r.ticket_price,
        seats_available: r.seats_available,
        total_seats: r.total_seats,
        created_at: r.e_created_at,
        updated_at: r.e_updated_at
      })
    }));

    const confirmed = bookings.filter((b) => b.status === 'confirmed');
    const totalRevenue = Number(
      confirmed.reduce((acc, b) => acc + b.totalPrice, 0).toFixed(2)
    );
    const totalTicketsSold = confirmed.reduce((acc, b) => acc + b.tickets, 0);

    return c.json(
      {
        summary: {
          totalBookings: bookings.length,
          confirmedBookings: confirmed.length,
          totalRevenue,
          totalTicketsSold
        },
        bookings
      },
      200
    );
  });

  router.get('/validators', async (c) => {
    const rows = await c.env.DB.prepare(
      `SELECT id, name, email, role, created_at FROM users WHERE role = 'validator' ORDER BY id ASC`
    ).all<Record<string, unknown>>();
    return c.json({ validators: (rows.results ?? []).map(mapUserRow) }, 200);
  });

  router.post('/validators', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const name = validateNonEmptyString(body.name, 'name');
    const email = validateEmail(body.email);
    const password = validatePassword(body.password);

    const existing = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?')
      .bind(email)
      .first();
    if (existing) throw new ConflictError('An account with this email already exists');

    const passwordHash = await hashPassword(password);
    const now = new Date().toISOString();
    const res = await c.env.DB.prepare(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'validator', ?)`
    )
      .bind(name, email, passwordHash, now)
      .run();

    const row = await c.env.DB.prepare(
      'SELECT id, name, email, role, created_at FROM users WHERE id = ?'
    )
      .bind(Number(res.meta.last_row_id))
      .first<Record<string, unknown>>();
    return c.json({ validator: mapUserRow(row!) }, 201);
  });

  router.delete('/validators/:id', async (c) => {
    const id = parseId(c.req.param('id'), 'validator ID');
    const user = await c.env.DB.prepare('SELECT id, role FROM users WHERE id = ?')
      .bind(id)
      .first<{ id: number; role: string }>();
    if (!user || user.role !== 'validator') {
      throw new NotFoundError('Validator account not found');
    }
    await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
    return c.json({ message: 'Validator account removed' }, 200);
  });

  return router;
}
