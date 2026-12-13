import type { SqliteDatabase } from '../db/database';
import type {
  BookingStatus,
  PaymentStatus,
  Ticket,
  TicketPassMode,
  TicketSeatCheckIn,
  TicketStatus,
  TicketVerificationStatus,
  TicketWithEvent
} from '../domain/types';
import { mapEventRow } from './sqliteEventRepository';
import type {
  AtomicGateVerifyInput,
  CreateTicketRecord,
  GateTicketLookup,
  ITicketRepository
} from './interfaces';

function mapTicketRow(row: Record<string, unknown>): Ticket {
  return {
    id: Number(row.id),
    bookingId: Number(row.booking_id),
    bookingSeatId: Number(row.booking_seat_id),
    seatLabel: String(row.seat_label),
    passType: (row.pass_type ? String(row.pass_type) : 'individual') as TicketPassMode,
    seatCount: row.seat_count === undefined || row.seat_count === null ? 1 : Number(row.seat_count),
    ticketCode: String(row.ticket_code),
    qrTokenHash: row.qr_token_hash === null || row.qr_token_hash === undefined
      ? null
      : String(row.qr_token_hash),
    qrCodeDataUrl: String(row.qr_code_data_url),
    verificationStatus: (row.verification_status
      ? String(row.verification_status)
      : row.checked_in_at
      ? 'verified'
      : 'unverified') as TicketVerificationStatus,
    verifiedAt:
      row.verified_at === null || row.verified_at === undefined
        ? row.checked_in_at === null
          ? null
          : String(row.checked_in_at)
        : String(row.verified_at),
    verifiedGateId:
      row.verified_gate_id === null || row.verified_gate_id === undefined
        ? null
        : String(row.verified_gate_id),
    verifiedBy:
      row.verified_by === null || row.verified_by === undefined
        ? null
        : Number(row.verified_by),
    checkedInAt: row.checked_in_at === null ? null : String(row.checked_in_at),
    status: String(row.status) as TicketStatus,
    createdAt: String(row.created_at)
  };
}

function mapTicketWithEventRow(row: Record<string, unknown>): TicketWithEvent {
  return {
    id: Number(row.t_id),
    bookingId: Number(row.t_booking_id),
    bookingSeatId: Number(row.t_booking_seat_id),
    seatLabel: String(row.t_seat_label),
    passType: (row.t_pass_type ? String(row.t_pass_type) : 'individual') as TicketPassMode,
    seatCount:
      row.t_seat_count === undefined || row.t_seat_count === null ? 1 : Number(row.t_seat_count),
    ticketCode: String(row.t_ticket_code),
    qrTokenHash:
      row.t_qr_token_hash === null || row.t_qr_token_hash === undefined
        ? null
        : String(row.t_qr_token_hash),
    qrCodeDataUrl: String(row.t_qr_code_data_url),
    verificationStatus: (row.t_verification_status
      ? String(row.t_verification_status)
      : row.t_checked_in_at
      ? 'verified'
      : 'unverified') as TicketVerificationStatus,
    verifiedAt:
      row.t_verified_at === null || row.t_verified_at === undefined
        ? row.t_checked_in_at === null
          ? null
          : String(row.t_checked_in_at)
        : String(row.t_verified_at),
    verifiedGateId:
      row.t_verified_gate_id === null || row.t_verified_gate_id === undefined
        ? null
        : String(row.t_verified_gate_id),
    verifiedBy:
      row.t_verified_by === null || row.t_verified_by === undefined
        ? null
        : Number(row.t_verified_by),
    checkedInAt: row.t_checked_in_at === null ? null : String(row.t_checked_in_at),
    status: String(row.t_status) as TicketStatus,
    createdAt: String(row.t_created_at),
    bookingStatus: String(row.b_status) as BookingStatus,
    event: mapEventRow({
      id: row.e_id,
      event_code: row.e_event_code,
      name: row.e_name,
      venue: row.e_venue,
      category: row.e_category,
      date_time: row.e_date_time,
      ticket_price: row.e_ticket_price,
      seats_available: row.e_seats_available,
      total_seats: row.e_total_seats,
      created_at: row.e_created_at,
      updated_at: row.e_updated_at
    })
  };
}

const TICKET_WITH_EVENT_SELECT = `
  SELECT
    t.id AS t_id,
    t.booking_id AS t_booking_id,
    t.booking_seat_id AS t_booking_seat_id,
    t.seat_label AS t_seat_label,
    t.pass_type AS t_pass_type,
    t.seat_count AS t_seat_count,
    t.ticket_code AS t_ticket_code,
    t.qr_token_hash AS t_qr_token_hash,
    t.qr_code_data_url AS t_qr_code_data_url,
    t.verification_status AS t_verification_status,
    t.verified_at AS t_verified_at,
    t.verified_gate_id AS t_verified_gate_id,
    t.verified_by AS t_verified_by,
    t.checked_in_at AS t_checked_in_at,
    t.status AS t_status,
    t.created_at AS t_created_at,
    b.status AS b_status,
    e.id AS e_id,
    e.event_code AS e_event_code,
    e.name AS e_name,
    e.venue AS e_venue,
    e.category AS e_category,
    e.date_time AS e_date_time,
    e.ticket_price AS e_ticket_price,
    e.seats_available AS e_seats_available,
    e.total_seats AS e_total_seats,
    e.created_at AS e_created_at,
    e.updated_at AS e_updated_at
  FROM tickets t
  INNER JOIN bookings b ON b.id = t.booking_id
  INNER JOIN events e ON e.id = b.event_id
`;

export class SqliteTicketRepository implements ITicketRepository {
  constructor(private readonly db: SqliteDatabase) {}

  create(input: CreateTicketRecord): Ticket {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO tickets (
           booking_id, booking_seat_id, seat_label, pass_type, seat_count, ticket_code,
           qr_token_hash, qr_code_data_url, verification_status,
           verified_at, verified_gate_id, verified_by,
           checked_in_at, status, created_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'unverified', NULL, NULL, NULL, NULL, ?, ?)`
      )
      .run(
        input.bookingId,
        input.bookingSeatId,
        input.seatLabel,
        input.passType || 'individual',
        input.seatCount ?? 1,
        input.ticketCode,
        input.qrTokenHash ?? null,
        input.qrCodeDataUrl,
        input.status || 'ACTIVE',
        now
      );
    const created = this.findById(Number(res.lastInsertRowid));
    if (!created) {
      throw new Error('Failed to retrieve newly created ticket');
    }
    return created;
  }

  findById(id: number): Ticket | null {
    const row = this.db.prepare('SELECT * FROM tickets WHERE id = ?').get(id);
    return row ? mapTicketRow(row) : null;
  }

  findByCode(ticketCode: string): Ticket | null {
    const row = this.db
      .prepare('SELECT * FROM tickets WHERE ticket_code = ?')
      .get(ticketCode);
    return row ? mapTicketRow(row) : null;
  }

  findByBookingId(bookingId: number): Ticket[] {
    const rows = this.db
      .prepare('SELECT * FROM tickets WHERE booking_id = ? ORDER BY id ASC')
      .all(bookingId);
    return rows.map(mapTicketRow);
  }

  findByUserIdWithEvent(userId: number): TicketWithEvent[] {
    const rows = this.db
      .prepare(`${TICKET_WITH_EVENT_SELECT} WHERE b.user_id = ? ORDER BY t.id DESC`)
      .all(userId);
    const tickets = rows.map(mapTicketWithEventRow);
    for (const ticket of tickets) {
      if (ticket.passType === 'group' && (ticket.seatCount ?? 1) > 1) {
        ticket.checkedInSeats = this.getSeatCheckInsByTicketId(ticket.id).map(
          (c) => c.seatLabel
        );
      }
    }
    return tickets;
  }

  findByIdWithEvent(id: number): TicketWithEvent | null {
    const row = this.db
      .prepare(`${TICKET_WITH_EVENT_SELECT} WHERE t.id = ?`)
      .get(id);
    return row ? mapTicketWithEventRow(row) : null;
  }

  findByCodeWithEvent(ticketCode: string): TicketWithEvent | null {
    const row = this.db
      .prepare(`${TICKET_WITH_EVENT_SELECT} WHERE t.ticket_code = ?`)
      .get(ticketCode);
    return row ? mapTicketWithEventRow(row) : null;
  }

  findGateLookupByTicketCode(ticketCode: string): GateTicketLookup | null {
    const row = this.db
      .prepare(
        `SELECT
           t.id,
           t.booking_id,
           b.status AS booking_status,
           e.id AS event_id,
           e.name AS event_name,
           e.event_code,
           e.category AS event_category,
           e.venue AS event_venue,
           e.date_time AS event_date_time,
           t.seat_label,
           t.pass_type,
           t.seat_count,
           t.ticket_code,
           t.qr_token_hash,
           t.verification_status,
           t.verified_at,
           t.verified_gate_id,
           t.verified_by,
           vu.name AS verified_by_name,
           t.status,
           u.name AS attendee_name,
           (
             SELECT p.status FROM payments p
             WHERE p.booking_id = b.id
             ORDER BY p.id DESC LIMIT 1
           ) AS payment_status
         FROM tickets t
         INNER JOIN bookings b ON b.id = t.booking_id
         INNER JOIN events e ON e.id = b.event_id
         INNER JOIN users u ON u.id = b.user_id
         LEFT JOIN users vu ON vu.id = t.verified_by
         WHERE t.ticket_code = ?`
      )
      .get(ticketCode);

    if (!row) return null;

    return {
      id: Number(row.id),
      bookingId: Number(row.booking_id),
      bookingStatus: String(row.booking_status) as BookingStatus,
      eventId: Number(row.event_id),
      eventName: String(row.event_name),
      eventCode: String(row.event_code),
      eventCategory: String(row.event_category),
      eventVenue: String(row.event_venue),
      eventDateTime: String(row.event_date_time),
      seatLabel: String(row.seat_label),
      passType: (row.pass_type ? String(row.pass_type) : 'individual') as TicketPassMode,
      seatCount: row.seat_count === undefined || row.seat_count === null ? 1 : Number(row.seat_count),
      ticketCode: String(row.ticket_code),
      qrTokenHash:
        row.qr_token_hash === null || row.qr_token_hash === undefined
          ? null
          : String(row.qr_token_hash),
      verificationStatus: String(
        row.verification_status || 'unverified'
      ) as TicketVerificationStatus,
      verifiedAt: row.verified_at === null ? null : String(row.verified_at),
      verifiedGateId:
        row.verified_gate_id === null ? null : String(row.verified_gate_id),
      verifiedBy: row.verified_by === null ? null : Number(row.verified_by),
      verifiedByName:
        row.verified_by_name === null || row.verified_by_name === undefined
          ? null
          : String(row.verified_by_name),
      status: String(row.status) as TicketStatus,
      attendeeName: String(row.attendee_name),
      paymentStatus:
        row.payment_status === null || row.payment_status === undefined
          ? null
          : (String(row.payment_status) as PaymentStatus)
    };
  }

  atomicVerifyTicketForGate(input: AtomicGateVerifyInput): Ticket | null {
    const res = this.db
      .prepare(
        `UPDATE tickets
         SET
           verification_status = 'verified',
           verified_at = ?,
           verified_gate_id = ?,
           verified_by = ?,
           checked_in_at = COALESCE(checked_in_at, ?)
         WHERE id = ?
           AND verification_status = 'unverified'
           AND status = 'ACTIVE'`
      )
      .run(
        input.verifiedAt,
        input.gateId,
        input.verifiedBy,
        input.verifiedAt,
        input.ticketId
      );

    if (Number(res.changes) !== 1) {
      return null;
    }

    return this.findById(input.ticketId);
  }

  getSeatCheckInsByTicketId(ticketId: number): TicketSeatCheckIn[] {
    const rows = this.db
      .prepare(
        `SELECT
           c.seat_label,
           c.verified_at,
           c.verified_gate_id,
           u.name AS verified_by_name
         FROM ticket_seat_checkins c
         LEFT JOIN users u ON u.id = c.verified_by
         WHERE c.ticket_id = ?
         ORDER BY c.id ASC`
      )
      .all(ticketId);

    return rows.map((row) => ({
      seatLabel: String(row.seat_label),
      verifiedAt: String(row.verified_at),
      gateId: String(row.verified_gate_id),
      verifiedByName:
        row.verified_by_name === null || row.verified_by_name === undefined
          ? null
          : String(row.verified_by_name)
    }));
  }

  recordGroupSeatCheckIns(input: {
    ticketId: number;
    seatLabels: string[];
    verifiedAt: string;
    gateId: string;
    verifiedBy: number;
    totalSeatCount: number;
  }): { insertedSeats: string[]; totalCheckedIn: number } {
    const insertStmt = this.db.prepare(
      `INSERT OR IGNORE INTO ticket_seat_checkins (
         ticket_id, seat_label, verified_at, verified_gate_id, verified_by
       )
       VALUES (?, ?, ?, ?, ?)`
    );

    const insertedSeats: string[] = [];
    for (const seatLabel of input.seatLabels) {
      const res = insertStmt.run(
        input.ticketId,
        seatLabel,
        input.verifiedAt,
        input.gateId,
        input.verifiedBy
      );
      if (Number(res.changes) === 1) {
        insertedSeats.push(seatLabel);
      }
    }

    const countRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM ticket_seat_checkins WHERE ticket_id = ?')
      .get(input.ticketId) as { cnt?: number } | undefined;
    const totalCheckedIn = Number(countRow?.cnt ?? 0);

    if (insertedSeats.length > 0 && totalCheckedIn >= input.totalSeatCount) {
      this.db
        .prepare(
          `UPDATE tickets
           SET
             verification_status = 'verified',
             verified_at = ?,
             verified_gate_id = ?,
             verified_by = ?,
             checked_in_at = COALESCE(checked_in_at, ?)
           WHERE id = ?
             AND status = 'ACTIVE'`
        )
        .run(
          input.verifiedAt,
          input.gateId,
          input.verifiedBy,
          input.verifiedAt,
          input.ticketId
        );
    }

    return { insertedSeats, totalCheckedIn };
  }

  markCheckedIn(id: number, checkedInAt: string): Ticket | null {
    this.db
      .prepare(
        `UPDATE tickets
         SET checked_in_at = ?,
             verification_status = 'verified',
             verified_at = COALESCE(verified_at, ?)
         WHERE id = ?`
      )
      .run(checkedInAt, checkedInAt, id);
    return this.findById(id);
  }

  cancelByBookingId(bookingId: number): void {
    this.db
      .prepare(
        `UPDATE tickets
         SET status = 'CANCELLED',
             verification_status = CASE
               WHEN verification_status = 'unverified' THEN 'revoked'
               ELSE verification_status
             END
         WHERE booking_id = ?`
      )
      .run(bookingId);
  }
}
