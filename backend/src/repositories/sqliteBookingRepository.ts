import type { SqliteDatabase } from '../db/database';
import type { Booking, BookingStatus, BookingWithEvent } from '../domain/types';
import type { CreateBookingRecord, IBookingRepository } from './interfaces';

function mapBookingRow(row: Record<string, unknown>): Booking {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    eventId: Number(row.event_id),
    tickets: Number(row.tickets),
    totalPrice: Number(row.total_price),
    bookedAt: String(row.booked_at),
    status: String(row.status) as BookingStatus
  };
}

export class SqliteBookingRepository implements IBookingRepository {
  constructor(private readonly db: SqliteDatabase) {}

  create(input: CreateBookingRecord): Booking {
    const result = this.db
      .prepare(
        `INSERT INTO bookings (user_id, event_id, tickets, total_price, booked_at, status)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.userId,
        input.eventId,
        input.tickets,
        input.totalPrice,
        input.bookedAt,
        input.status
      );

    const created = this.findById(Number(result.lastInsertRowid));
    if (!created) {
      throw new Error('Failed to retrieve newly created booking');
    }
    return created;
  }

  findById(id: number): Booking | null {
    const row = this.db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    return row ? mapBookingRow(row) : null;
  }

  findByUserIdWithEvent(userId: number): BookingWithEvent[] {
    const rows = this.db
      .prepare(
        `SELECT
           b.id AS b_id,
           b.user_id AS b_user_id,
           b.event_id AS b_event_id,
           b.tickets AS b_tickets,
           b.total_price AS b_total_price,
           b.booked_at AS b_booked_at,
           b.status AS b_status,
           e.id AS e_id,
           e.event_code AS e_event_code,
           e.name AS e_name,
           e.venue AS e_venue,
           e.category AS e_category,
           e.date_time AS e_date_time,
           e.ticket_price AS e_ticket_price,
           e.seats_available AS e_seats_available,
           e.created_at AS e_created_at,
           e.updated_at AS e_updated_at
         FROM bookings b
         INNER JOIN events e ON e.id = b.event_id
         WHERE b.user_id = ?
         ORDER BY b.booked_at DESC`
      )
      .all(userId);

    return rows.map((row) => ({
      id: Number(row.b_id),
      userId: Number(row.b_user_id),
      eventId: Number(row.b_event_id),
      tickets: Number(row.b_tickets),
      totalPrice: Number(row.b_total_price),
      bookedAt: String(row.b_booked_at),
      status: String(row.b_status) as BookingStatus,
      event: {
        id: Number(row.e_id),
        eventCode: String(row.e_event_code),
        name: String(row.e_name),
        venue: String(row.e_venue),
        category: String(row.e_category),
        dateTime: String(row.e_date_time),
        ticketPrice: Number(row.e_ticket_price),
        seatsAvailable: Number(row.e_seats_available),
        createdAt: String(row.e_created_at),
        updatedAt: String(row.e_updated_at)
      }
    }));
  }

  updateStatus(id: number, status: BookingStatus): Booking | null {
    const result = this.db
      .prepare('UPDATE bookings SET status = ? WHERE id = ?')
      .run(status, id);
    if (Number(result.changes) === 0) {
      return null;
    }
    return this.findById(id);
  }
}

