import type { SqliteDatabase } from '../db/database';
import type {
  IPasswordResetRepository,
  PasswordResetCodeRecord
} from './interfaces';

function mapResetRow(row: Record<string, unknown>): PasswordResetCodeRecord {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    email: String(row.email),
    codeHash: String(row.code_hash),
    expiresAt: String(row.expires_at),
    usedAt: row.used_at === null || row.used_at === undefined ? null : String(row.used_at),
    attempts: Number(row.attempts ?? 0),
    createdAt: String(row.created_at)
  };
}

export class SqlitePasswordResetRepository implements IPasswordResetRepository {
  constructor(private readonly db: SqliteDatabase) {}

  invalidateUnusedForUser(userId: number): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE password_reset_codes SET used_at = ? WHERE user_id = ? AND used_at IS NULL'
      )
      .run(now, userId);
  }

  create(input: {
    userId: number;
    email: string;
    codeHash: string;
    expiresAt: string;
  }): PasswordResetCodeRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO password_reset_codes (user_id, email, code_hash, expires_at, used_at, attempts, created_at)
         VALUES (?, ?, ?, ?, NULL, 0, ?)`
      )
      .run(input.userId, input.email, input.codeHash, input.expiresAt, now);

    const row = this.db
      .prepare('SELECT * FROM password_reset_codes WHERE id = ?')
      .get(Number(res.lastInsertRowid));
    if (!row) {
      throw new Error('Failed to create password reset record');
    }
    return mapResetRow(row);
  }

  findLatestActiveByEmail(email: string): PasswordResetCodeRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM password_reset_codes
         WHERE LOWER(email) = LOWER(?) AND used_at IS NULL
         ORDER BY id DESC LIMIT 1`
      )
      .get(email);
    return row ? mapResetRow(row) : null;
  }

  incrementAttempts(id: number): void {
    this.db
      .prepare('UPDATE password_reset_codes SET attempts = attempts + 1 WHERE id = ?')
      .run(id);
  }

  markUsed(id: number): void {
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE password_reset_codes SET used_at = ? WHERE id = ?')
      .run(now, id);
  }
}

