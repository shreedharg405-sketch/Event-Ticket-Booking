import type { SqliteDatabase } from '../db/database';
import type { User, UserRole } from '../domain/types';
import type { CreateUserRecord, IUserRepository } from './interfaces';

function mapUserRow(row: Record<string, unknown>): User {
  return {
    id: Number(row.id),
    name: String(row.name),
    email: String(row.email),
    passwordHash: String(row.password_hash),
    role: String(row.role) as UserRole,
    createdAt: String(row.created_at)
  };
}

export class SqliteUserRepository implements IUserRepository {
  constructor(private readonly db: SqliteDatabase) {}

  create(input: CreateUserRecord): User {
    const createdAt = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT INTO users (name, email, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    const result = stmt.run(input.name, input.email, input.passwordHash, input.role, createdAt);
    const created = this.findById(Number(result.lastInsertRowid));
    if (!created) {
      throw new Error('Failed to retrieve newly created user');
    }
    return created;
  }

  findByEmail(email: string): User | null {
    const row = this.db
      .prepare('SELECT id, name, email, password_hash, role, created_at FROM users WHERE LOWER(email) = LOWER(?)')
      .get(email);
    return row ? mapUserRow(row) : null;
  }

  findById(id: number): User | null {
    const row = this.db
      .prepare('SELECT id, name, email, password_hash, role, created_at FROM users WHERE id = ?')
      .get(id);
    return row ? mapUserRow(row) : null;
  }
}

