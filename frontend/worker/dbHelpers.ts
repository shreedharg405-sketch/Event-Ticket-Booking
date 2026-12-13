import { hashPassword } from './crypto';
import type { SeatStatus, SeatTier, TicketPassMode, UserRole } from './types';
import { generateSeatLabel, type SectionSeatsInput } from './validators';

export function mapUserRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    name: String(row.name),
    email: String(row.email),
    role: String(row.role) as UserRole,
    createdAt: String(row.created_at)
  };
}

export function mapEventRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    eventCode: String(row.event_code),
    name: String(row.name),
    venue: String(row.venue),
    category: String(row.category),
    dateTime: String(row.date_time),
    ticketPrice: Number(row.ticket_price),
    seatsAvailable: Number(row.seats_available),
    totalSeats: Number(row.total_seats ?? row.seats_available),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function mapSeatRow(row: Record<string, unknown>, currentUserId?: number) {
  const bookingUserId = row.booking_user_id != null ? Number(row.booking_user_id) : null;
  const tierVal = row.tier ? (String(row.tier) as SeatTier) : undefined;
  return {
    id: Number(row.id),
    eventId: Number(row.event_id),
    seatLabel: String(row.seat_label),
    ...(tierVal ? { tier: tierVal } : {}),
    status: String(row.status) as SeatStatus,
    bookingId: row.booking_id != null ? Number(row.booking_id) : null,
    holdExpiresAt: row.hold_expires_at != null ? String(row.hold_expires_at) : null,
    ...(currentUserId !== undefined && bookingUserId !== null
      ? { heldByCurrentUser: bookingUserId === currentUserId }
      : {})
  };
}

export function mapPaymentRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    bookingId: Number(row.booking_id),
    razorpayOrderId: String(row.razorpay_order_id),
    paymentId: row.payment_id != null ? String(row.payment_id) : null,
    refundId: row.refund_id != null ? String(row.refund_id) : null,
    refundedAt: row.refunded_at != null ? String(row.refunded_at) : null,
    amountPaise: Number(row.amount_paise),
    status: String(row.status),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function mapTicketRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    bookingId: Number(row.booking_id),
    bookingSeatId: Number(row.booking_seat_id),
    seatLabel: String(row.seat_label),
    passType: (row.pass_type ? String(row.pass_type) : 'individual') as TicketPassMode,
    seatCount: row.seat_count != null ? Number(row.seat_count) : 1,
    ticketCode: String(row.ticket_code),
    qrCodeDataUrl: String(row.qr_code_data_url),
    verificationStatus: (row.verification_status
      ? String(row.verification_status)
      : row.checked_in_at
      ? 'verified'
      : 'unverified') as 'unverified' | 'verified' | 'revoked',
    verifiedAt: row.verified_at != null ? String(row.verified_at) : null,
    verifiedGateId: row.verified_gate_id != null ? String(row.verified_gate_id) : null,
    checkedInAt: row.checked_in_at != null ? String(row.checked_in_at) : null,
    status: String(row.status) as 'ACTIVE' | 'CANCELLED',
    createdAt: String(row.created_at)
  };
}

export async function syncAvailableSeatsCount(db: D1Database, eventId: number): Promise<void> {
  const countRow = await db
    .prepare(
      `SELECT
        SUM(CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END) AS avail,
        COUNT(*) AS total
       FROM event_seats WHERE event_id = ?`
    )
    .bind(eventId)
    .first<{ avail: number | null; total: number | null }>();
  const avail = Number(countRow?.avail ?? 0);
  const total = Number(countRow?.total ?? 0);
  await db
    .prepare('UPDATE events SET seats_available = ?, total_seats = ?, updated_at = ? WHERE id = ?')
    .bind(avail, total, new Date().toISOString(), eventId)
    .run();
}

export async function releaseExpiredHolds(db: D1Database, nowIso = new Date().toISOString()): Promise<void> {
  const expired = await db
    .prepare(
      `SELECT DISTINCT booking_id, event_id FROM event_seats
       WHERE status = 'HELD' AND hold_expires_at IS NOT NULL AND hold_expires_at <= ?`
    )
    .bind(nowIso)
    .all<{ booking_id: number | null; event_id: number }>();

  const rows = expired.results ?? [];
  if (rows.length === 0) return;

  await db
    .prepare(
      `UPDATE event_seats SET status = 'AVAILABLE', booking_id = NULL, hold_expires_at = NULL
       WHERE status = 'HELD' AND hold_expires_at IS NOT NULL AND hold_expires_at <= ?`
    )
    .bind(nowIso)
    .run();

  const bookingIds = Array.from(
    new Set(rows.map((r) => r.booking_id).filter((id): id is number => id !== null))
  );
  for (const bookingId of bookingIds) {
    await db
      .prepare(`UPDATE bookings SET status = 'expired' WHERE id = ? AND status = 'pending_payment'`)
      .bind(bookingId)
      .run();
  }

  const eventIds = Array.from(new Set(rows.map((r) => r.event_id)));
  for (const eventId of eventIds) {
    await syncAvailableSeatsCount(db, eventId);
  }
}

export async function insertTieredSeats(
  db: D1Database,
  eventId: number,
  totalCount: number,
  sectionSeats?: SectionSeatsInput,
  startingIndex = 0
): Promise<void> {
  if (totalCount <= 0) return;

  const tiers: (SeatTier | null)[] = [];
  if (sectionSeats) {
    for (let i = 0; i < sectionSeats.vip; i += 1) tiers.push('VIP');
    for (let i = 0; i < sectionSeats.gold; i += 1) tiers.push('Gold');
    for (let i = 0; i < sectionSeats.standard; i += 1) tiers.push('Standard');
  } else {
    for (let i = 0; i < totalCount; i += 1) tiers.push(null);
  }

  // D1 supports up to 100 bound parameters per statement: 20 rows * 4 params = 80 params
  const CHUNK_SIZE = 20;
  const statements: D1PreparedStatement[] = [];
  for (let start = 0; start < totalCount; start += CHUNK_SIZE) {
    const end = Math.min(totalCount, start + CHUNK_SIZE);
    const placeholders: string[] = [];
    const params: unknown[] = [];
    for (let i = start; i < end; i += 1) {
      placeholders.push("(?, ?, ?, 'AVAILABLE')");
      params.push(eventId, generateSeatLabel(startingIndex + i), tiers[i] ?? null);
    }
    statements.push(
      db
        .prepare(
          `INSERT INTO event_seats (event_id, seat_label, tier, status) VALUES ${placeholders.join(', ')}`
        )
        .bind(...params)
    );
  }

  await db.batch(statements);
}

function futureIso(daysFromNow: number, hourUtc = 19): string {
  const d = new Date(Date.now() + daysFromNow * 86_400_000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d.toISOString();
}

export async function ensureSeeded(db: D1Database): Promise<void> {
  const existingUser = await db.prepare('SELECT id FROM users LIMIT 1').first();
  if (!existingUser) {
    const now = new Date().toISOString();
    const [adminHash, validatorHash, userHash] = await Promise.all([
      hashPassword('Admin@123'),
      hashPassword('Validator@123'),
      hashPassword('User@123')
    ]);

    await db.batch([
      db
        .prepare(
          `INSERT OR IGNORE INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)`
        )
        .bind('System Admin', 'admin@eventtb.com', adminHash, 'admin', now),
      db
        .prepare(
          `INSERT OR IGNORE INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)`
        )
        .bind('Gate Validator', 'validator@eventtb.com', validatorHash, 'validator', now),
      db
        .prepare(
          `INSERT OR IGNORE INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)`
        )
        .bind('Alex Morgan', 'user@eventtb.com', userHash, 'user', now)
    ]);
  }

  const existingEvent = await db.prepare('SELECT id FROM events LIMIT 1').first();
  if (!existingEvent) {
    const now = new Date().toISOString();
    const sampleEvents = [
      {
        eventCode: 'CON-2026-01',
        name: 'Midnight Resonance Symphony',
        venue: 'Grand Philharmonic Hall',
        category: 'concert',
        dateTime: futureIso(5, 20),
        ticketPrice: 89,
        seats: 40
      },
      {
        eventCode: 'CONF-2026-02',
        name: 'Cloud & AI Engineering Summit',
        venue: 'Metro Convention Center',
        category: 'conference',
        dateTime: futureIso(12, 9),
        ticketPrice: 249,
        seats: 30
      },
      {
        eventCode: 'SPT-2026-03',
        name: 'Premier League Championship Finals',
        venue: 'National Arena Stadium',
        category: 'sports',
        dateTime: futureIso(18, 17),
        ticketPrice: 145,
        seats: 30
      },
      {
        eventCode: 'THT-2026-04',
        name: 'The Glass Orchestra: Live Stage',
        venue: 'Royal Lyric Theatre',
        category: 'theatre',
        dateTime: futureIso(24, 19),
        ticketPrice: 65,
        seats: 40
      },
      {
        eventCode: 'CON-2026-05',
        name: 'Neon Horizons Electronic Night',
        venue: 'Skyline Warehouse District',
        category: 'concert',
        dateTime: futureIso(31, 21),
        ticketPrice: 55,
        seats: 20
      },
      {
        eventCode: 'CONF-2026-06',
        name: 'Product Craft & Design Forum',
        venue: 'Harborview Pavilion',
        category: 'conference',
        dateTime: futureIso(40, 10),
        ticketPrice: 175,
        seats: 0
      }
    ];

    for (const ev of sampleEvents) {
      const res = await db
        .prepare(
          `INSERT OR IGNORE INTO events
            (event_code, name, venue, category, date_time, ticket_price, seats_available, total_seats, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          ev.eventCode,
          ev.name,
          ev.venue,
          ev.category,
          ev.dateTime,
          ev.ticketPrice,
          ev.seats,
          ev.seats,
          now,
          now
        )
        .run();
      const insertedId = Number(res.meta.last_row_id);
      if (insertedId > 0 && ev.seats > 0) {
        await insertTieredSeats(db, insertedId, ev.seats);
      }
    }
  }
}

