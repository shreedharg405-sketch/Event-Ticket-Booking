import { Hono } from 'hono';
import {
  getQrSigningSecret,
  getRazorpayConfig,
  requireAuth,
  type AppVariables
} from '../context';
import {
  generateQrDataUrl,
  hmacSha256Hex,
  randomHex,
  safeHexEqual,
  sha256Hex,
  signQrToken
} from '../crypto';
import {
  mapEventRow,
  mapPaymentRow,
  mapTicketRow,
  releaseExpiredHolds,
  syncAvailableSeatsCount
} from '../dbHelpers';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type TicketPassMode,
  type WorkerEnv
} from '../types';
import { validatePositiveWholeNumber } from '../validators';

function parseId(raw: string | undefined, label: string): number {
  const n = Number(raw);
  if (!raw || !Number.isInteger(n) || n < 1) {
    throw new ValidationError(`Invalid ${label} parameter`);
  }
  return n;
}

async function issueTicketsForConfirmedBooking(
  db: D1Database,
  bookingId: number,
  qrSecret: string,
  requestedMode?: TicketPassMode
) {
  const existing = await db
    .prepare('SELECT * FROM tickets WHERE booking_id = ? ORDER BY id ASC')
    .bind(bookingId)
    .all<Record<string, unknown>>();
  if ((existing.results ?? []).length > 0) {
    return (existing.results ?? []).map(mapTicketRow);
  }

  const booking = await db
    .prepare('SELECT * FROM bookings WHERE id = ?')
    .bind(bookingId)
    .first<Record<string, unknown>>();
  if (!booking) throw new NotFoundError('Booking not found');
  if (String(booking.status) !== 'confirmed') {
    throw new ValidationError('QR tickets can only be issued for confirmed bookings');
  }

  const eventRow = await db
    .prepare('SELECT * FROM events WHERE id = ?')
    .bind(Number(booking.event_id))
    .first<Record<string, unknown>>();
  if (!eventRow) throw new NotFoundError('Event not found');
  const eventCode = String(eventRow.event_code);

  const seatsRes = await db
    .prepare('SELECT * FROM event_seats WHERE booking_id = ? ORDER BY id ASC')
    .bind(bookingId)
    .all<Record<string, unknown>>();
  const seats = seatsRes.results ?? [];
  if (seats.length === 0) {
    throw new ValidationError('No seats linked to this booking');
  }

  const effectiveMode: TicketPassMode =
    (requestedMode ?? (String(booking.ticket_mode) as TicketPassMode)) === 'group' &&
    seats.length > 1
      ? 'group'
      : 'individual';

  const now = new Date().toISOString();
  const passesToCreate =
    effectiveMode === 'group'
      ? [
          {
            bookingSeatId: Number(seats[0].id),
            seatLabel: seats.map((s) => String(s.seat_label)).join(', '),
            passType: 'group' as const,
            seatCount: seats.length,
            ticketCode: `TKT-GRP-${eventCode}-${randomHex(4).toUpperCase()}`
          }
        ]
      : seats.map((seat) => ({
          bookingSeatId: Number(seat.id),
          seatLabel: String(seat.seat_label),
          passType: 'individual' as const,
          seatCount: 1,
          ticketCode: `TKT-${eventCode}-${randomHex(4).toUpperCase()}`
        }));

  const createdTickets = [];
  for (const item of passesToCreate) {
    const nonce = randomHex(12);
    const qrToken = await signQrToken(
      {
        ticketCode: item.ticketCode,
        eventId: Number(booking.event_id),
        nonce
      },
      qrSecret
    );
    const qrTokenHash = await sha256Hex(qrToken);
    const qrCodeDataUrl = await generateQrDataUrl(qrToken);

    const ins = await db
      .prepare(
        `INSERT INTO tickets
          (booking_id, booking_seat_id, seat_label, pass_type, seat_count, ticket_code, qr_token_hash, qr_code_data_url, verification_status, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'unverified', 'ACTIVE', ?)`
      )
      .bind(
        bookingId,
        item.bookingSeatId,
        item.seatLabel,
        item.passType,
        item.seatCount,
        item.ticketCode,
        qrTokenHash,
        qrCodeDataUrl,
        now
      )
      .run();

    const row = await db
      .prepare('SELECT * FROM tickets WHERE id = ?')
      .bind(Number(ins.meta.last_row_id))
      .first<Record<string, unknown>>();
    if (row) {
      createdTickets.push({ ...mapTicketRow(row), qrToken });
    }
  }

  return createdTickets;
}

async function confirmBookingAndPayment(
  db: D1Database,
  paymentIdPk: number,
  bookingId: number,
  razorpayPaymentId: string,
  ticketMode: TicketPassMode
) {
  const nowIso = new Date().toISOString();
  const bookingRow = await db
    .prepare('SELECT * FROM bookings WHERE id = ?')
    .bind(bookingId)
    .first<Record<string, unknown>>();
  if (!bookingRow) throw new NotFoundError('Booking not found');

  const paymentRow = await db
    .prepare('SELECT * FROM payments WHERE id = ?')
    .bind(paymentIdPk)
    .first<Record<string, unknown>>();
  if (!paymentRow) throw new NotFoundError('Payment record not found');

  if (String(bookingRow.status) === 'confirmed' && String(paymentRow.status) === 'CAPTURED') {
    const evRow = await db
      .prepare('SELECT * FROM events WHERE id = ?')
      .bind(Number(bookingRow.event_id))
      .first<Record<string, unknown>>();
    return {
      booking: {
        id: Number(bookingRow.id),
        userId: Number(bookingRow.user_id),
        eventId: Number(bookingRow.event_id),
        tickets: Number(bookingRow.tickets),
        totalPrice: Number(bookingRow.total_price),
        bookedAt: String(bookingRow.booked_at),
        status: String(bookingRow.status),
        ticketMode: String(bookingRow.ticket_mode) as TicketPassMode,
        ...(evRow ? { event: mapEventRow(evRow) } : {})
      },
      payment: mapPaymentRow(paymentRow)
    };
  }

  const seatsRes = await db
    .prepare('SELECT * FROM event_seats WHERE booking_id = ?')
    .bind(bookingId)
    .all<Record<string, unknown>>();
  const seats = seatsRes.results ?? [];

  const holdExpired =
    String(bookingRow.status) === 'expired' ||
    String(bookingRow.status) === 'cancelled' ||
    seats.length === 0 ||
    seats.some(
      (s) =>
        String(s.status) !== 'HELD' ||
        Number(s.booking_id) !== bookingId ||
        !s.hold_expires_at ||
        String(s.hold_expires_at) <= nowIso
    );

  if (holdExpired) {
    await db.batch([
      db
        .prepare(
          `UPDATE event_seats SET status = 'AVAILABLE', booking_id = NULL, hold_expires_at = NULL WHERE booking_id = ?`
        )
        .bind(bookingId),
      db
        .prepare(
          `UPDATE bookings SET status = 'expired' WHERE id = ? AND status = 'pending_payment'`
        )
        .bind(bookingId),
      db
        .prepare(
          `UPDATE payments SET status = 'FAILED', payment_id = ?, updated_at = ? WHERE id = ?`
        )
        .bind(razorpayPaymentId, nowIso, paymentIdPk)
    ]);
    await syncAvailableSeatsCount(db, Number(bookingRow.event_id));
    throw new ConflictError(
      'Seat hold expired before payment completed; payment rejected for refund reconciliation'
    );
  }

  await db.batch([
    db
      .prepare(
        `UPDATE event_seats SET status = 'BOOKED', hold_expires_at = NULL WHERE booking_id = ?`
      )
      .bind(bookingId),
    db
      .prepare(`UPDATE bookings SET status = 'confirmed', ticket_mode = ? WHERE id = ?`)
      .bind(ticketMode, bookingId),
    db
      .prepare(
        `UPDATE payments SET status = 'CAPTURED', payment_id = ?, updated_at = ? WHERE id = ?`
      )
      .bind(razorpayPaymentId, nowIso, paymentIdPk)
  ]);

  await syncAvailableSeatsCount(db, Number(bookingRow.event_id));

  const [updatedBookingRow, updatedPaymentRow, evRow] = await Promise.all([
    db.prepare('SELECT * FROM bookings WHERE id = ?').bind(bookingId).first<Record<string, unknown>>(),
    db
      .prepare('SELECT * FROM payments WHERE id = ?')
      .bind(paymentIdPk)
      .first<Record<string, unknown>>(),
    db
      .prepare('SELECT * FROM events WHERE id = ?')
      .bind(Number(bookingRow.event_id))
      .first<Record<string, unknown>>()
  ]);

  return {
    booking: {
      id: Number(updatedBookingRow!.id),
      userId: Number(updatedBookingRow!.user_id),
      eventId: Number(updatedBookingRow!.event_id),
      tickets: Number(updatedBookingRow!.tickets),
      totalPrice: Number(updatedBookingRow!.total_price),
      bookedAt: String(updatedBookingRow!.booked_at),
      status: String(updatedBookingRow!.status),
      ticketMode: String(updatedBookingRow!.ticket_mode) as TicketPassMode,
      ...(evRow ? { event: mapEventRow(evRow) } : {})
    },
    payment: mapPaymentRow(updatedPaymentRow!)
  };
}

export function createBookingRoutes() {
  const router = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();
  router.use('*', requireAuth);

  router.get('/me', async (c) => {
    const auth = c.get('auth')!;
    await releaseExpiredHolds(c.env.DB);
    const rows = await c.env.DB.prepare(
      `SELECT b.*, e.event_code, e.name AS e_name, e.venue, e.category, e.date_time, e.ticket_price,
              e.seats_available, e.total_seats, e.created_at AS e_created_at, e.updated_at AS e_updated_at,
              p.status AS payment_status
       FROM bookings b
       JOIN events e ON b.event_id = e.id
       LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.user_id = ?
       ORDER BY b.booked_at DESC, b.id DESC`
    )
      .bind(auth.userId)
      .all<Record<string, unknown>>();

    const bookings = (rows.results ?? []).map((r) => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      eventId: Number(r.event_id),
      tickets: Number(r.tickets),
      totalPrice: Number(r.total_price),
      bookedAt: String(r.booked_at),
      status: String(r.status),
      ticketMode: (r.ticket_mode ? String(r.ticket_mode) : 'individual') as TicketPassMode,
      ...(r.payment_status ? { paymentStatus: String(r.payment_status) } : {}),
      event: mapEventRow({
        id: r.event_id,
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

    return c.json({ bookings }, 200);
  });

  router.post('/:id/cancel', async (c) => {
    const bookingId = parseId(c.req.param('id'), 'booking ID');
    const auth = c.get('auth')!;

    const bRow = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?')
      .bind(bookingId)
      .first<Record<string, unknown>>();
    if (!bRow) throw new NotFoundError('Booking not found');
    if (Number(bRow.user_id) !== auth.userId) {
      throw new ForbiddenError('Only the user who made this booking can cancel it');
    }
    if (String(bRow.status) === 'cancelled') {
      throw new ValidationError('Booking has already been cancelled');
    }
    if (String(bRow.status) === 'expired') {
      throw new ValidationError('Expired bookings cannot be cancelled');
    }

    const evRow = await c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
      .bind(Number(bRow.event_id))
      .first<Record<string, unknown>>();
    if (!evRow) throw new NotFoundError('Associated event not found');
    if (new Date(String(evRow.date_time)).getTime() <= Date.now()) {
      throw new ValidationError('Cannot cancel a booking after the event has started');
    }

    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`).bind(bookingId),
      c.env.DB.prepare(
        `UPDATE event_seats SET status = 'AVAILABLE', booking_id = NULL, hold_expires_at = NULL WHERE booking_id = ?`
      ).bind(bookingId),
      c.env.DB.prepare(`UPDATE tickets SET status = 'CANCELLED' WHERE booking_id = ?`).bind(
        bookingId
      )
    ]);

    await syncAvailableSeatsCount(c.env.DB, Number(bRow.event_id));
    const [updatedB, updatedEv] = await Promise.all([
      c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?')
        .bind(bookingId)
        .first<Record<string, unknown>>(),
      c.env.DB.prepare('SELECT * FROM events WHERE id = ?')
        .bind(Number(bRow.event_id))
        .first<Record<string, unknown>>()
    ]);

    return c.json(
      {
        booking: {
          id: Number(updatedB!.id),
          userId: Number(updatedB!.user_id),
          eventId: Number(updatedB!.event_id),
          tickets: Number(updatedB!.tickets),
          totalPrice: Number(updatedB!.total_price),
          bookedAt: String(updatedB!.booked_at),
          status: String(updatedB!.status),
          ticketMode: String(updatedB!.ticket_mode) as TicketPassMode
        },
        event: mapEventRow(updatedEv!)
      },
      200
    );
  });

  return router;
}

export function createPaymentRoutes() {
  const router = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();

  router.post('/create-order', requireAuth, async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const bookingId = validatePositiveWholeNumber(Number(body.bookingId), 'bookingId');
    const auth = c.get('auth')!;
    await releaseExpiredHolds(c.env.DB);

    const bRow = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?')
      .bind(bookingId)
      .first<Record<string, unknown>>();
    if (!bRow) throw new NotFoundError('Booking not found');
    if (Number(bRow.user_id) !== auth.userId) throw new ForbiddenError('You do not own this booking');
    if (String(bRow.status) !== 'pending_payment') {
      throw new ValidationError(`Cannot create order for booking in status ${String(bRow.status)}`);
    }

    const rzp = getRazorpayConfig(c.env);
    const existing = await c.env.DB.prepare(
      `SELECT * FROM payments WHERE booking_id = ? ORDER BY id DESC LIMIT 1`
    )
      .bind(bookingId)
      .first<Record<string, unknown>>();
    if (existing && String(existing.status) === 'CREATED') {
      return c.json(
        {
          payment: mapPaymentRow(existing),
          keyId: rzp.keyId,
          currency: 'INR',
          mode: 'test_sandbox' as const
        },
        201
      );
    }

    const amountPaise = Math.round(Number(bRow.total_price) * 100);
    const orderId = `order_rzp_${randomHex(8)}`;
    const now = new Date().toISOString();

    const ins = await c.env.DB.prepare(
      `INSERT INTO payments (booking_id, razorpay_order_id, amount_paise, status, created_at, updated_at)
       VALUES (?, ?, ?, 'CREATED', ?, ?)`
    )
      .bind(bookingId, orderId, amountPaise, now, now)
      .run();

    const row = await c.env.DB.prepare('SELECT * FROM payments WHERE id = ?')
      .bind(Number(ins.meta.last_row_id))
      .first<Record<string, unknown>>();

    return c.json(
      {
        payment: mapPaymentRow(row!),
        keyId: rzp.keyId,
        currency: 'INR',
        mode: 'test_sandbox' as const
      },
      201
    );
  });

  router.post('/verify', requireAuth, async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const bookingId = validatePositiveWholeNumber(Number(body.bookingId), 'bookingId');
    const razorpayOrderId = String(body.razorpayOrderId || '');
    const razorpayPaymentId = String(body.razorpayPaymentId || '');
    const razorpaySignature = String(body.razorpaySignature || '');
    const ticketMode: TicketPassMode = body.ticketMode === 'group' ? 'group' : 'individual';
    const auth = c.get('auth')!;

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      throw new ValidationError('Missing Razorpay payment verification fields');
    }

    const payment = await c.env.DB.prepare('SELECT * FROM payments WHERE razorpay_order_id = ?')
      .bind(razorpayOrderId)
      .first<Record<string, unknown>>();
    if (!payment || Number(payment.booking_id) !== bookingId) {
      throw new NotFoundError('Payment order not found for this booking');
    }

    const booking = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?')
      .bind(bookingId)
      .first<Record<string, unknown>>();
    if (!booking) throw new NotFoundError('Booking not found');
    if (Number(booking.user_id) !== auth.userId) throw new ForbiddenError('You do not own this booking');

    const rzp = getRazorpayConfig(c.env);
    const expectedSig = await hmacSha256Hex(
      rzp.keySecret,
      `${razorpayOrderId}|${razorpayPaymentId}`
    );
    if (!safeHexEqual(expectedSig, razorpaySignature)) {
      throw new ValidationError('Invalid Razorpay payment signature');
    }

    const confirmed = await confirmBookingAndPayment(
      c.env.DB,
      Number(payment.id),
      bookingId,
      razorpayPaymentId,
      ticketMode
    );
    const tickets = await issueTicketsForConfirmedBooking(
      c.env.DB,
      bookingId,
      getQrSigningSecret(c.env),
      ticketMode
    );

    return c.json({ ...confirmed, tickets }, 200);
  });

  router.post('/simulate-test', requireAuth, async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const bookingId = validatePositiveWholeNumber(Number(body.bookingId), 'bookingId');
    const razorpayOrderId = String(body.razorpayOrderId || '');
    const outcome = body.outcome === 'failure' ? 'failure' : 'success';
    const ticketMode: TicketPassMode = body.ticketMode === 'group' ? 'group' : 'individual';
    const auth = c.get('auth')!;

    const booking = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?')
      .bind(bookingId)
      .first<Record<string, unknown>>();
    if (!booking) throw new NotFoundError('Booking not found');
    if (Number(booking.user_id) !== auth.userId) throw new ForbiddenError('You do not own this booking');

    const payment = await c.env.DB.prepare('SELECT * FROM payments WHERE razorpay_order_id = ?')
      .bind(razorpayOrderId)
      .first<Record<string, unknown>>();
    if (!payment || Number(payment.booking_id) !== bookingId) {
      throw new NotFoundError('Payment order not found');
    }

    if (outcome === 'failure') {
      const now = new Date().toISOString();
      await c.env.DB.batch([
        c.env.DB.prepare(
          `UPDATE payments SET status = 'FAILED', updated_at = ? WHERE id = ?`
        ).bind(now, Number(payment.id)),
        c.env.DB.prepare(
          `UPDATE event_seats SET status = 'AVAILABLE', booking_id = NULL, hold_expires_at = NULL WHERE booking_id = ?`
        ).bind(bookingId),
        c.env.DB.prepare(
          `UPDATE bookings SET status = 'expired' WHERE id = ? AND status = 'pending_payment'`
        ).bind(bookingId)
      ]);
      await syncAvailableSeatsCount(c.env.DB, Number(booking.event_id));
      return c.json({ failed: true, message: 'Payment failed and seats were released' }, 200);
    }

    const razorpayPaymentId = `pay_test_${randomHex(7)}`;
    const confirmed = await confirmBookingAndPayment(
      c.env.DB,
      Number(payment.id),
      bookingId,
      razorpayPaymentId,
      ticketMode
    );
    const tickets = await issueTicketsForConfirmedBooking(
      c.env.DB,
      bookingId,
      getQrSigningSecret(c.env),
      ticketMode
    );

    return c.json({ ...confirmed, tickets }, 200);
  });

  router.post('/refund', requireAuth, async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const bookingId = validatePositiveWholeNumber(Number(body.bookingId), 'bookingId');
    const auth = c.get('auth')!;

    const bRow = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?')
      .bind(bookingId)
      .first<Record<string, unknown>>();
    if (!bRow) throw new NotFoundError('Booking not found');
    if (auth.role !== 'admin' && Number(bRow.user_id) !== auth.userId) {
      throw new ForbiddenError('You do not have access to refund this booking');
    }

    const pRow = await c.env.DB.prepare('SELECT * FROM payments WHERE booking_id = ?')
      .bind(bookingId)
      .first<Record<string, unknown>>();
    if (!pRow) throw new NotFoundError('No payment record found for this booking');

    if (String(pRow.status) === 'REFUNDED') {
      return c.json(
        {
          booking: {
            id: Number(bRow.id),
            userId: Number(bRow.user_id),
            eventId: Number(bRow.event_id),
            tickets: Number(bRow.tickets),
            totalPrice: Number(bRow.total_price),
            bookedAt: String(bRow.booked_at),
            status: String(bRow.status)
          },
          payment: mapPaymentRow(pRow),
          idempotent: true
        },
        200
      );
    }

    if (String(pRow.status) !== 'CAPTURED') {
      throw new ConflictError(`Cannot refund payment in status ${String(pRow.status)}`);
    }

    const now = new Date().toISOString();
    const refundId = `rfnd_${randomHex(6)}`;
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE event_seats SET status = 'AVAILABLE', booking_id = NULL, hold_expires_at = NULL WHERE booking_id = ?`
      ).bind(bookingId),
      c.env.DB.prepare(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`).bind(bookingId),
      c.env.DB.prepare(`UPDATE tickets SET status = 'CANCELLED' WHERE booking_id = ?`).bind(
        bookingId
      ),
      c.env.DB.prepare(
        `UPDATE payments SET status = 'REFUNDED', refund_id = ?, refunded_at = ?, updated_at = ? WHERE id = ?`
      ).bind(refundId, now, now, Number(pRow.id))
    ]);

    await syncAvailableSeatsCount(c.env.DB, Number(bRow.event_id));
    const [updatedB, updatedP] = await Promise.all([
      c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?')
        .bind(bookingId)
        .first<Record<string, unknown>>(),
      c.env.DB.prepare('SELECT * FROM payments WHERE id = ?')
        .bind(Number(pRow.id))
        .first<Record<string, unknown>>()
    ]);

    return c.json(
      {
        booking: {
          id: Number(updatedB!.id),
          userId: Number(updatedB!.user_id),
          eventId: Number(updatedB!.event_id),
          tickets: Number(updatedB!.tickets),
          totalPrice: Number(updatedB!.total_price),
          bookedAt: String(updatedB!.booked_at),
          status: String(updatedB!.status)
        },
        payment: mapPaymentRow(updatedP!)
      },
      200
    );
  });

  return router;
}
