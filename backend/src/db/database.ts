import fs from 'node:fs';
import path from 'node:path';

export interface SqliteStatement {
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Record<string, unknown>[];
}

export interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

export function rowIndexToLetters(rowIndex: number): string {
  let rowLabel = '';
  let n = rowIndex;
  do {
    rowLabel = String.fromCharCode(65 + (n % 26)) + rowLabel;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return rowLabel;
}

export function generateSeatLabel(index: number): string {
  const rowIndex = Math.floor(index / 10);
  const col = (index % 10) + 1;
  return `${rowIndexToLetters(rowIndex)}${col}`;
}

/**
 * Opens a file-backed SQLite database using Node's built-in node:sqlite module
 * and applies the 7-table schema and safe migrations idempotently.
 */
export function initializeDatabase(dbPath: string): SqliteDatabase {
  if (!dbPath || dbPath === ':memory:') {
    throw new Error('A file-backed SQLite database path is required; in-memory databases are not permitted.');
  }

  const dir = path.dirname(dbPath);
  fs.mkdirSync(dir, { recursive: true });

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require('node:sqlite') as {
    DatabaseSync: new (filePath: string) => SqliteDatabase;
  };

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'validator')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      venue TEXT NOT NULL,
      category TEXT NOT NULL,
      date_time TEXT NOT NULL,
      ticket_price REAL NOT NULL CHECK (ticket_price >= 0),
      seats_available INTEGER NOT NULL CHECK (seats_available >= 0),
      total_seats INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      event_id INTEGER NOT NULL,
      tickets INTEGER NOT NULL CHECK (tickets >= 1),
      total_price REAL NOT NULL CHECK (total_price >= 0),
      booked_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'expired')),
      ticket_mode TEXT NOT NULL DEFAULT 'individual' CHECK (ticket_mode IN ('individual', 'group')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS event_seats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      seat_label TEXT NOT NULL,
      tier TEXT NULL CHECK (tier IN ('VIP', 'Gold', 'Standard')),
      status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'HELD', 'BOOKED')),
      booking_id INTEGER NULL,
      hold_expires_at TEXT NULL,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE SET NULL,
      UNIQUE (event_id, seat_label)
    );

    CREATE TABLE IF NOT EXISTS booking_seats (
      booking_id INTEGER NOT NULL,
      event_seat_id INTEGER NOT NULL,
      PRIMARY KEY (booking_id, event_seat_id),
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
      FOREIGN KEY (event_seat_id) REFERENCES event_seats(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      razorpay_order_id TEXT NOT NULL UNIQUE,
      payment_id TEXT NULL,
      refund_id TEXT NULL,
      refunded_at TEXT NULL,
      amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
      status TEXT NOT NULL CHECK (status IN ('CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      booking_seat_id INTEGER NOT NULL,
      seat_label TEXT NOT NULL,
      pass_type TEXT NOT NULL DEFAULT 'individual' CHECK (pass_type IN ('individual', 'group')),
      seat_count INTEGER NOT NULL DEFAULT 1,
      ticket_code TEXT NOT NULL UNIQUE,
      qr_token_hash TEXT NULL,
      qr_code_data_url TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'verified', 'revoked')),
      verified_at TEXT NULL,
      verified_gate_id TEXT NULL,
      verified_by INTEGER NULL,
      checked_in_at TEXT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CANCELLED')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
      FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS ticket_seat_checkins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL,
      seat_label TEXT NOT NULL,
      verified_at TEXT NOT NULL,
      verified_gate_id TEXT NOT NULL,
      verified_by INTEGER NULL,
      FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
      FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE (ticket_id, seat_label)
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      id TEXT PRIMARY KEY,
      user_id INTEGER NULL,
      scope_key TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      request_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'completed', 'failed')),
      response_status INTEGER NULL,
      response_body TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (scope_key, method, path, idempotency_key)
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider TEXT NOT NULL,
      event_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'processed',
      created_at TEXT NOT NULL,
      UNIQUE (provider, event_id)
    );

    CREATE TABLE IF NOT EXISTS password_reset_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_events_date_time ON events(date_time);
    CREATE INDEX IF NOT EXISTS idx_events_category ON events(category);
    CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings(user_id);
    CREATE INDEX IF NOT EXISTS idx_event_seats_event_status ON event_seats(event_id, status);
    CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON payments(booking_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_payment_id_unique ON payments(payment_id) WHERE payment_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_tickets_booking_id ON tickets(booking_id);
    CREATE INDEX IF NOT EXISTS idx_ticket_seat_checkins_ticket_id ON ticket_seat_checkins(ticket_id);
    CREATE INDEX IF NOT EXISTS idx_idempotency_expires_at ON idempotency_keys(expires_at);
    CREATE INDEX IF NOT EXISTS idx_idempotency_status_updated ON idempotency_keys(status, updated_at);
    CREATE INDEX IF NOT EXISTS idx_password_reset_email ON password_reset_codes(email);
  `);

  migrateLegacySchemaIfNeeded(db);

  return db;
}

/**
 * Ensures any pre-existing local SQLite file (from earlier schema versions)
 * gains new columns, updated CHECK constraints, and backfilled event_seats rows.
 */
function migrateLegacySchemaIfNeeded(db: SqliteDatabase): void {
  const paymentCols = db.prepare('PRAGMA table_info(payments)').all();
  if (!paymentCols.some((c) => c.name === 'refund_id')) {
    db.exec('ALTER TABLE payments ADD COLUMN refund_id TEXT NULL');
  }
  if (!paymentCols.some((c) => c.name === 'refunded_at')) {
    db.exec('ALTER TABLE payments ADD COLUMN refunded_at TEXT NULL');
  }

  const ticketCols = db.prepare('PRAGMA table_info(tickets)').all();
  if (!ticketCols.some((c) => c.name === 'pass_type')) {
    db.exec("ALTER TABLE tickets ADD COLUMN pass_type TEXT NOT NULL DEFAULT 'individual'");
  }
  if (!ticketCols.some((c) => c.name === 'seat_count')) {
    db.exec('ALTER TABLE tickets ADD COLUMN seat_count INTEGER NOT NULL DEFAULT 1');
  }
  if (!ticketCols.some((c) => c.name === 'qr_token_hash')) {
    db.exec('ALTER TABLE tickets ADD COLUMN qr_token_hash TEXT NULL');
  }
  if (!ticketCols.some((c) => c.name === 'verification_status')) {
    db.exec("ALTER TABLE tickets ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'unverified'");
  }
  if (!ticketCols.some((c) => c.name === 'verified_at')) {
    db.exec('ALTER TABLE tickets ADD COLUMN verified_at TEXT NULL');
  }
  if (!ticketCols.some((c) => c.name === 'verified_gate_id')) {
    db.exec('ALTER TABLE tickets ADD COLUMN verified_gate_id TEXT NULL');
  }
  if (!ticketCols.some((c) => c.name === 'verified_by')) {
    db.exec('ALTER TABLE tickets ADD COLUMN verified_by INTEGER NULL');
  }
  db.exec(
    "UPDATE tickets SET verification_status = 'verified', verified_at = checked_in_at WHERE checked_in_at IS NOT NULL AND verification_status = 'unverified'"
  );
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_qr_token_hash ON tickets(qr_token_hash) WHERE qr_token_hash IS NOT NULL'
  );

  const seatCols = db.prepare('PRAGMA table_info(event_seats)').all();
  if (!seatCols.some((c) => c.name === 'tier')) {
    db.exec('ALTER TABLE event_seats ADD COLUMN tier TEXT NULL');
  }

  const eventCols = db.prepare('PRAGMA table_info(events)').all();
  const hasTotalSeats = eventCols.some((c) => c.name === 'total_seats');
  if (!hasTotalSeats) {
    db.exec('ALTER TABLE events ADD COLUMN total_seats INTEGER NOT NULL DEFAULT 0');
    db.exec('UPDATE events SET total_seats = seats_available WHERE total_seats = 0');
  }

  const bookingCols = db.prepare('PRAGMA table_info(bookings)').all();
  if (!bookingCols.some((c) => c.name === 'ticket_mode')) {
    db.exec("ALTER TABLE bookings ADD COLUMN ticket_mode TEXT NOT NULL DEFAULT 'individual'");
  }

  const bookingMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'bookings'")
    .get();
  const bookingSql = String(bookingMeta?.sql || '');
  if (bookingSql && !bookingSql.includes('pending_payment')) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE bookings_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        event_id INTEGER NOT NULL,
        tickets INTEGER NOT NULL CHECK (tickets >= 1),
        total_price REAL NOT NULL CHECK (total_price >= 0),
        booked_at TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'expired')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
      );
      INSERT INTO bookings_new (id, user_id, event_id, tickets, total_price, booked_at, status)
      SELECT id, user_id, event_id, tickets, total_price, booked_at, status FROM bookings;
      DROP TABLE bookings;
      ALTER TABLE bookings_new RENAME TO bookings;
      CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings(user_id);
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const userMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get();
  const userSql = String(userMeta?.sql || '');
  if (userSql && !userSql.includes('validator')) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'validator')),
        created_at TEXT NOT NULL
      );
      INSERT INTO users_new (id, name, email, password_hash, role, created_at)
      SELECT id, name, email, password_hash, role, created_at FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  // Backfill event_seats for any existing events lacking seat rows
  const eventsWithoutSeats = db
    .prepare(
      `SELECT e.id, e.seats_available FROM events e
       WHERE NOT EXISTS (SELECT 1 FROM event_seats s WHERE s.event_id = e.id)`
    )
    .all();

  for (const ev of eventsWithoutSeats) {
    const eventId = Number(ev.id);
    const count = Number(ev.seats_available);
    const insertSeat = db.prepare(
      `INSERT INTO event_seats (event_id, seat_label, status) VALUES (?, ?, 'AVAILABLE')`
    );
    for (let i = 0; i < count; i += 1) {
      insertSeat.run(eventId, generateSeatLabel(i));
    }
    db.prepare('UPDATE events SET total_seats = ? WHERE id = ?').run(count, eventId);
  }
}

/**
 * Executes a callback inside an IMMEDIATE SQLite transaction to guarantee
 * atomic seat locking, payment updates, and booking state transitions.
 */
export function runInTransaction<T>(db: SqliteDatabase, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors if connection already rolled back
    }
    throw error;
  }
}
