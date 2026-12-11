import type { SqliteDatabase } from '../db/database';
import type { BookingStatus, Ticket, TicketStatus, TicketWithEvent } from '../domain/types';
import { mapEventRow } from './sqliteEventRepository';
import type { CreateTicketRecord, ITicketRepository } from './interfaces';

function mapTicketRow(row: Record<string, unknown>): Ticket {
  return {
    id: Number(row.id),
    bookingId: Number(row.booking_id),
    bookingSeatId: Number(row.booking_seat_id),
    seatLabel: String(row.seat_label),
    ticketCode: String(row.ticket_code),
    qrCodeDataUrl: String(row.qr_code_data_url),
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
    ticketCode: String(row.t_ticket_code),
    qrCodeDataUrl: String(row.t_qr_code_data_url),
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
    t.ticket_code AS t_ticket_code,
    t.qr_code_data_url AS t_qr_code_data_url,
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
        `INSERT INTO tickets (booking_id, booking_seat_id, seat_label, ticket_code, qr_code_data_url, checked_in_at, status, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
      )
      .run(
        input.bookingId,
        input.bookingSeatId,
        input.seatLabel,
        input.ticketCode,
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
    return rows.map(mapTicketWithEventRow);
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

  markCheckedIn(id: number, checkedInAt: string): Ticket | null {
    this.db
      .prepare('UPDATE tickets SET checked_in_at = ? WHERE id = ?')
      .run(checkedInAt, id);
    return this.findById(id);
  }

  cancelByBookingId(bookingId: number): void {
    this.db
      .prepare(`UPDATE tickets SET status = 'CANCELLED' WHERE booking_id = ?`)
      .run(bookingId);
  }
}

