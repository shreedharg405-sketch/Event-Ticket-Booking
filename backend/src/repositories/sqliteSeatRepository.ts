import { generateSeatLabel, type SqliteDatabase } from '../db/database';
import type { EventSeat, SeatStatus, SeatTier } from '../domain/types';
import type { ISeatRepository } from './interfaces';

function mapSeatRow(row: Record<string, unknown>): EventSeat {
  return {
    id: Number(row.id),
    eventId: Number(row.event_id),
    seatLabel: String(row.seat_label),
    tier:
      row.tier === 'VIP' || row.tier === 'Gold' || row.tier === 'Standard'
        ? (row.tier as SeatTier)
        : null,
    status: String(row.status) as SeatStatus,
    bookingId: row.booking_id === null ? null : Number(row.booking_id),
    holdExpiresAt: row.hold_expires_at === null ? null : String(row.hold_expires_at)
  };
}

export class SqliteSeatRepository implements ISeatRepository {
  constructor(private readonly db: SqliteDatabase) {}

  createSeatsForEvent(eventId: number, count: number): EventSeat[] {
    const existingCountRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM event_seats WHERE event_id = ?')
      .get(eventId);
    const startIdx = Number(existingCountRow?.cnt ?? 0);

    const insert = this.db.prepare(
      `INSERT INTO event_seats (event_id, seat_label, status) VALUES (?, ?, 'AVAILABLE')`
    );
    const insertedIds: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const label = generateSeatLabel(startIdx + i);
      const res = insert.run(eventId, label);
      insertedIds.push(Number(res.lastInsertRowid));
    }

    if (insertedIds.length === 0) return [];
    const placeholders = insertedIds.map(() => '?').join(',');
    return this.db
      .prepare(`SELECT * FROM event_seats WHERE id IN (${placeholders}) ORDER BY id ASC`)
      .all(...insertedIds)
      .map(mapSeatRow);
  }

  findByEventId(eventId: number): EventSeat[] {
    const rows = this.db
      .prepare('SELECT * FROM event_seats WHERE event_id = ? ORDER BY id ASC')
      .all(eventId);
    return rows.map(mapSeatRow);
  }

  findByIdsAndEvent(eventId: number, seatIds: number[]): EventSeat[] {
    if (seatIds.length === 0) return [];
    const placeholders = seatIds.map(() => '?').join(',');
    const rows = this.db
      .prepare(
        `SELECT * FROM event_seats WHERE event_id = ? AND id IN (${placeholders}) ORDER BY id ASC`
      )
      .all(eventId, ...seatIds);
    return rows.map(mapSeatRow);
  }

  findByBookingId(bookingId: number): EventSeat[] {
    const rows = this.db
      .prepare(
        `SELECT s.* FROM event_seats s
         INNER JOIN booking_seats bs ON bs.event_seat_id = s.id
         WHERE bs.booking_id = ?
         ORDER BY s.id ASC`
      )
      .all(bookingId);
    return rows.map(mapSeatRow);
  }

  holdSeats(seatIds: number[], bookingId: number, holdExpiresAt: string): void {
    if (seatIds.length === 0) return;
    const placeholders = seatIds.map(() => '?').join(',');
    this.db
      .prepare(
        `UPDATE event_seats
         SET status = 'HELD', booking_id = ?, hold_expires_at = ?
         WHERE id IN (${placeholders})`
      )
      .run(bookingId, holdExpiresAt, ...seatIds);
  }

  markSeatsBooked(seatIds: number[], bookingId: number): void {
    if (seatIds.length === 0) return;
    const placeholders = seatIds.map(() => '?').join(',');
    this.db
      .prepare(
        `UPDATE event_seats
         SET status = 'BOOKED', booking_id = ?, hold_expires_at = NULL
         WHERE id IN (${placeholders})`
      )
      .run(bookingId, ...seatIds);
  }

  releaseSeatsByBookingId(bookingId: number): number {
    const res = this.db
      .prepare(
        `UPDATE event_seats
         SET status = 'AVAILABLE', booking_id = NULL, hold_expires_at = NULL
         WHERE booking_id = ?`
      )
      .run(bookingId);
    return Number(res.changes);
  }

  releaseExpiredHolds(nowIso: string): number {
    const expiredRows = this.db
      .prepare(
        `SELECT DISTINCT event_id, booking_id
         FROM event_seats
         WHERE status = 'HELD' AND hold_expires_at IS NOT NULL AND hold_expires_at <= ?`
      )
      .all(nowIso);

    if (expiredRows.length === 0) {
      return 0;
    }

    const releaseRes = this.db
      .prepare(
        `UPDATE event_seats
         SET status = 'AVAILABLE', booking_id = NULL, hold_expires_at = NULL
         WHERE status = 'HELD' AND hold_expires_at IS NOT NULL AND hold_expires_at <= ?`
      )
      .run(nowIso);

    const bookingIds = Array.from(
      new Set(
        expiredRows
          .map((r) => (r.booking_id === null ? null : Number(r.booking_id)))
          .filter((id): id is number => id !== null)
      )
    );
    for (const bId of bookingIds) {
      this.db
        .prepare(
          `UPDATE bookings SET status = 'expired' WHERE id = ? AND status = 'pending_payment'`
        )
        .run(bId);
    }

    const eventIds = Array.from(new Set(expiredRows.map((r) => Number(r.event_id))));
    for (const evId of eventIds) {
      const countRow = this.db
        .prepare(
          `SELECT SUM(CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END) AS avail
           FROM event_seats WHERE event_id = ?`
        )
        .get(evId);
      this.db
        .prepare('UPDATE events SET seats_available = ?, updated_at = ? WHERE id = ?')
        .run(Number(countRow?.avail ?? 0), nowIso, evId);
    }

    return Number(releaseRes.changes);
  }

  linkBookingSeats(bookingId: number, seatIds: number[]): void {
    const insert = this.db.prepare(
      `INSERT OR IGNORE INTO booking_seats (booking_id, event_seat_id) VALUES (?, ?)`
    );
    for (const seatId of seatIds) {
      insert.run(bookingId, seatId);
    }
  }
}

