import type { SqliteDatabase } from '../db/database';
import type {
  Booking,
  BookingStatus,
  BookingWithEvent,
  EventSeat,
  Payment,
  PaymentStatus,
  SeatStatus,
  Ticket,
  TicketPassMode,
  TicketStatus
} from '../domain/types';
import type { CreateBookingRecord, IBookingRepository } from './interfaces';

function mapBookingRow(row: Record<string, unknown>): Booking {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    eventId: Number(row.event_id),
    tickets: Number(row.tickets),
    totalPrice: Number(row.total_price),
    bookedAt: String(row.booked_at),
    status: String(row.status) as BookingStatus,
    ticketMode: (row.ticket_mode ? String(row.ticket_mode) : 'individual') as TicketPassMode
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
           e.total_seats AS e_total_seats,
           e.created_at AS e_created_at,
           e.updated_at AS e_updated_at
         FROM bookings b
         INNER JOIN events e ON e.id = b.event_id
         WHERE b.user_id = ?
         ORDER BY b.booked_at DESC`
      )
      .all(userId);

    return rows.map((row) => this.hydrateBookingRow(row));
  }

  findAllWithEvent(): BookingWithEvent[] {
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
           e.total_seats AS e_total_seats,
           e.created_at AS e_created_at,
           e.updated_at AS e_updated_at
         FROM bookings b
         INNER JOIN events e ON e.id = b.event_id
         ORDER BY b.booked_at DESC`
      )
      .all();

    return rows.map((row) => this.hydrateBookingRow(row));
  }

  findByIdWithEvent(id: number): BookingWithEvent | null {
    const row = this.db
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
           e.total_seats AS e_total_seats,
           e.created_at AS e_created_at,
           e.updated_at AS e_updated_at
         FROM bookings b
         INNER JOIN events e ON e.id = b.event_id
         WHERE b.id = ?`
      )
      .get(id);

    return row ? this.hydrateBookingRow(row) : null;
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

  updateTicketMode(id: number, ticketMode: TicketPassMode): void {
    this.db
      .prepare('UPDATE bookings SET ticket_mode = ? WHERE id = ?')
      .run(ticketMode, id);
  }

  private hydrateBookingRow(row: Record<string, unknown>): BookingWithEvent {
    const bookingId = Number(row.b_id);

    const seatRows = this.db
      .prepare(
        `SELECT s.* FROM event_seats s
         INNER JOIN booking_seats bs ON bs.event_seat_id = s.id
         WHERE bs.booking_id = ?
         ORDER BY s.id ASC`
      )
      .all(bookingId);

    const seats: EventSeat[] = seatRows.map((s) => ({
      id: Number(s.id),
      eventId: Number(s.event_id),
      seatLabel: String(s.seat_label),
      status: String(s.status) as SeatStatus,
      bookingId: s.booking_id === null ? null : Number(s.booking_id),
      holdExpiresAt: s.hold_expires_at === null ? null : String(s.hold_expires_at)
    }));

    const paymentRow = this.db
      .prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY id DESC LIMIT 1')
      .get(bookingId);

    const payment: Payment | null = paymentRow
      ? {
          id: Number(paymentRow.id),
          bookingId: Number(paymentRow.booking_id),
          razorpayOrderId: String(paymentRow.razorpay_order_id),
          paymentId: paymentRow.payment_id === null ? null : String(paymentRow.payment_id),
          amountPaise: Number(paymentRow.amount_paise),
          status: String(paymentRow.status) as PaymentStatus,
          createdAt: String(paymentRow.created_at),
          updatedAt: String(paymentRow.updated_at)
        }
      : null;

    const ticketRows = this.db
      .prepare('SELECT * FROM tickets WHERE booking_id = ? ORDER BY id ASC')
      .all(bookingId);

    const ticketsList: Ticket[] = ticketRows.map((t) => ({
      id: Number(t.id),
      bookingId: Number(t.booking_id),
      bookingSeatId: Number(t.booking_seat_id),
      seatLabel: String(t.seat_label),
      passType: (t.pass_type ? String(t.pass_type) : 'individual') as TicketPassMode,
      seatCount: t.seat_count === undefined || t.seat_count === null ? 1 : Number(t.seat_count),
      ticketCode: String(t.ticket_code),
      qrCodeDataUrl: String(t.qr_code_data_url),
      checkedInAt: t.checked_in_at === null ? null : String(t.checked_in_at),
      status: String(t.status) as TicketStatus,
      createdAt: String(t.created_at)
    }));

    return {
      id: bookingId,
      userId: Number(row.b_user_id),
      eventId: Number(row.b_event_id),
      tickets: Number(row.b_tickets),
      totalPrice: Number(row.b_total_price),
      bookedAt: String(row.b_booked_at),
      status: String(row.b_status) as BookingStatus,
      seats,
      payment,
      ticketsList,
      event: {
        id: Number(row.e_id),
        eventCode: String(row.e_event_code),
        name: String(row.e_name),
        venue: String(row.e_venue),
        category: String(row.e_category),
        dateTime: String(row.e_date_time),
        ticketPrice: Number(row.e_ticket_price),
        seatsAvailable: Number(row.e_seats_available),
        totalSeats: Number(row.e_total_seats ?? row.e_seats_available),
        createdAt: String(row.e_created_at),
        updatedAt: String(row.e_updated_at)
      }
    };
  }
}
