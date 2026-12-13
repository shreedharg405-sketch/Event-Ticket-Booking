import { runInTransaction, type SqliteDatabase } from '../db/database';
import type { IdempotencyRecord, IdempotencyStatus } from '../domain/types';
import type {
  ClaimIdempotencyInput,
  ClaimIdempotencyResult,
  IIdempotencyRepository
} from './interfaces';

function mapIdempotencyRow(row: Record<string, unknown>): IdempotencyRecord {
  return {
    id: String(row.id),
    userId: row.user_id === null ? null : Number(row.user_id),
    scopeKey: String(row.scope_key),
    idempotencyKey: String(row.idempotency_key),
    method: String(row.method),
    path: String(row.path),
    requestHash: String(row.request_hash),
    status: String(row.status) as IdempotencyStatus,
    responseStatus: row.response_status === null ? null : Number(row.response_status),
    responseBody: row.response_body === null ? null : String(row.response_body),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    expiresAt: String(row.expires_at)
  };
}

export class SqliteIdempotencyRepository implements IIdempotencyRepository {
  constructor(private readonly db: SqliteDatabase) {}

  findByScopeAndKey(
    scopeKey: string,
    method: string,
    path: string,
    idempotencyKey: string
  ): IdempotencyRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM idempotency_keys
         WHERE scope_key = ? AND method = ? AND path = ? AND idempotency_key = ?`
      )
      .get(scopeKey, method, path, idempotencyKey);
    return row ? mapIdempotencyRow(row) : null;
  }

  tryClaim(input: ClaimIdempotencyInput): ClaimIdempotencyResult {
    return runInTransaction(this.db, () => {
      const existing = this.findByScopeAndKey(
        input.scopeKey,
        input.method,
        input.path,
        input.idempotencyKey
      );

      if (existing) {
        return { claimed: false, existing };
      }

      const now = new Date().toISOString();
      this.db
        .prepare(
          `INSERT INTO idempotency_keys (
             id, user_id, scope_key, idempotency_key, method, path,
             request_hash, status, response_status, response_body,
             created_at, updated_at, expires_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 'processing', NULL, NULL, ?, ?, ?)`
        )
        .run(
          input.id,
          input.userId,
          input.scopeKey,
          input.idempotencyKey,
          input.method,
          input.path,
          input.requestHash,
          now,
          now,
          input.expiresAt
        );

      const created = this.findByScopeAndKey(
        input.scopeKey,
        input.method,
        input.path,
        input.idempotencyKey
      );
      if (!created) {
        throw new Error('Failed to retrieve claimed idempotency record');
      }
      return { claimed: true, record: created };
    });
  }

  markCompleted(id: string, responseStatus: number, responseBody: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE idempotency_keys
         SET status = 'completed', response_status = ?, response_body = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(responseStatus, responseBody, now, id);
  }

  markFailed(id: string, responseStatus: number, responseBody: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE idempotency_keys
         SET status = 'failed', response_status = ?, response_body = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(responseStatus, responseBody, now, id);
  }

  deleteById(id: string): void {
    this.db.prepare('DELETE FROM idempotency_keys WHERE id = ?').run(id);
  }

  recoverStaleProcessing(staleBeforeIso: string): number {
    const res = this.db
      .prepare(
        `DELETE FROM idempotency_keys
         WHERE status = 'processing' AND updated_at <= ?`
      )
      .run(staleBeforeIso);
    return Number(res.changes);
  }

  deleteExpired(nowIso: string): number {
    const res = this.db
      .prepare('DELETE FROM idempotency_keys WHERE expires_at <= ?')
      .run(nowIso);
    return Number(res.changes);
  }
}

