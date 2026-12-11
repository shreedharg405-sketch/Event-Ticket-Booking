import { generateSeatLabel, type SqliteDatabase } from '../db/database';
import type {
  CreateEventInput,
  Event,
  EventSearchFilters,
  UpdateEventInput
} from '../domain/types';
import type { IEventRepository } from './interfaces';

export function mapEventRow(row: Record<string, unknown>): Event {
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

export class SqliteEventRepository implements IEventRepository {
  constructor(private readonly db: SqliteDatabase) {}

  create(input: CreateEventInput): Event {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT INTO events (event_code, name, venue, category, date_time, ticket_price, seats_available, total_seats, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const result = stmt.run(
      input.eventCode,
      input.name,
      input.venue,
      input.category,
      input.dateTime,
      input.ticketPrice,
      input.seatsAvailable,
      input.seatsAvailable,
      now,
      now
    );

    const eventId = Number(result.lastInsertRowid);
    const insertSeat = this.db.prepare(
      `INSERT INTO event_seats (event_id, seat_label, status) VALUES (?, ?, 'AVAILABLE')`
    );
    for (let i = 0; i < input.seatsAvailable; i += 1) {
      insertSeat.run(eventId, generateSeatLabel(i));
    }

    const created = this.findById(eventId);
    if (!created) {
      throw new Error('Failed to retrieve newly created event');
    }
    return created;
  }

  findById(id: number): Event | null {
    const row = this.db.prepare('SELECT * FROM events WHERE id = ?').get(id);
    return row ? mapEventRow(row) : null;
  }

  findByEventCode(eventCode: string): Event | null {
    const row = this.db
      .prepare('SELECT * FROM events WHERE UPPER(event_code) = UPPER(?)')
      .get(eventCode);
    return row ? mapEventRow(row) : null;
  }

  findUpcoming(nowIso: string, includePast = false): Event[] {
    const rows = includePast
      ? this.db.prepare('SELECT * FROM events ORDER BY date_time ASC').all()
      : this.db
          .prepare('SELECT * FROM events WHERE date_time > ? ORDER BY date_time ASC')
          .all(nowIso);

    return rows.map(mapEventRow);
  }

  search(filters: EventSearchFilters, nowIso: string): Event[] {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (!filters.includePast) {
      clauses.push('date_time > ?');
      params.push(nowIso);
    }

    if (filters.q) {
      const pattern = `%${filters.q.trim().toLowerCase()}%`;
      clauses.push(
        '(LOWER(name) LIKE ? OR LOWER(venue) LIKE ? OR LOWER(category) LIKE ? OR LOWER(event_code) LIKE ?)'
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    if (filters.name) {
      clauses.push('LOWER(name) LIKE ?');
      params.push(`%${filters.name.trim().toLowerCase()}%`);
    }

    if (filters.venue) {
      clauses.push('LOWER(venue) LIKE ?');
      params.push(`%${filters.venue.trim().toLowerCase()}%`);
    }

    if (filters.category) {
      clauses.push('LOWER(category) = LOWER(?)');
      params.push(filters.category.trim());
    }

    if (filters.startDate) {
      clauses.push('date_time >= ?');
      params.push(filters.startDate);
    }

    if (filters.endDate) {
      clauses.push('date_time <= ?');
      params.push(filters.endDate);
    }

    if (filters.minPrice !== undefined) {
      clauses.push('ticket_price >= ?');
      params.push(filters.minPrice);
    }

    if (filters.maxPrice !== undefined) {
      clauses.push('ticket_price <= ?');
      params.push(filters.maxPrice);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT * FROM events ${whereSql} ORDER BY date_time ASC`)
      .all(...params);

    return rows.map(mapEventRow);
  }

  update(id: number, input: UpdateEventInput): Event | null {
    const existing = this.findById(id);
    if (!existing) {
      return null;
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE events
         SET event_code = ?, name = ?, venue = ?, category = ?, date_time = ?, ticket_price = ?, seats_available = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        input.eventCode ?? existing.eventCode,
        input.name ?? existing.name,
        input.venue ?? existing.venue,
        input.category ?? existing.category,
        input.dateTime ?? existing.dateTime,
        input.ticketPrice ?? existing.ticketPrice,
        input.seatsAvailable ?? existing.seatsAvailable,
        now,
        id
      );

    return this.findById(id);
  }

  delete(id: number): boolean {
    const result = this.db.prepare('DELETE FROM events WHERE id = ?').run(id);
    return Number(result.changes) > 0;
  }

  adjustSeats(id: number, delta: number): Event | null {
    const now = new Date().toISOString();
    const result = this.db
      .prepare(
        `UPDATE events
         SET seats_available = seats_available + ?, updated_at = ?
         WHERE id = ? AND (seats_available + ?) >= 0`
      )
      .run(delta, now, id, delta);

    if (Number(result.changes) === 0) {
      return null;
    }

    return this.findById(id);
  }

  syncAvailableSeatsCount(eventId: number): Event | null {
    const now = new Date().toISOString();
    const countRow = this.db
      .prepare(
        `SELECT
           SUM(CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END) AS available_count,
           COUNT(*) AS total_count
         FROM event_seats
         WHERE event_id = ?`
      )
      .get(eventId);

    const available = Number(countRow?.available_count ?? 0);
    const total = Number(countRow?.total_count ?? 0);

    this.db
      .prepare(
        `UPDATE events SET seats_available = ?, total_seats = ?, updated_at = ? WHERE id = ?`
      )
      .run(available, total, now, eventId);

    return this.findById(eventId);
  }
}
