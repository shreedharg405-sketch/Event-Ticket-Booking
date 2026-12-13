import { runInTransaction, type SqliteDatabase } from '../db/database';
import type { WebhookEventRecord } from '../domain/types';
import type {
  IWebhookEventRepository,
  RegisterWebhookEventInput,
  RegisterWebhookEventResult
} from './interfaces';

function mapWebhookRow(row: Record<string, unknown>): WebhookEventRecord {
  return {
    id: Number(row.id),
    provider: String(row.provider),
    eventId: String(row.event_id),
    eventType: String(row.event_type),
    payloadHash: String(row.payload_hash),
    status: String(row.status),
    createdAt: String(row.created_at)
  };
}

export class SqliteWebhookEventRepository implements IWebhookEventRepository {
  constructor(private readonly db: SqliteDatabase) {}

  findByEventId(provider: string, eventId: string): WebhookEventRecord | null {
    const row = this.db
      .prepare('SELECT * FROM webhook_events WHERE provider = ? AND event_id = ?')
      .get(provider, eventId);
    return row ? mapWebhookRow(row) : null;
  }

  tryRegisterEvent(input: RegisterWebhookEventInput): RegisterWebhookEventResult {
    return runInTransaction(this.db, () => {
      const existing = this.findByEventId(input.provider, input.eventId);
      if (existing) {
        return { isNew: false, existing };
      }

      const now = new Date().toISOString();
      const res = this.db
        .prepare(
          `INSERT INTO webhook_events (provider, event_id, event_type, payload_hash, status, created_at)
           VALUES (?, ?, ?, ?, 'processed', ?)`
        )
        .run(input.provider, input.eventId, input.eventType, input.payloadHash, now);

      const created = this.db
        .prepare('SELECT * FROM webhook_events WHERE id = ?')
        .get(Number(res.lastInsertRowid));
      if (!created) {
        throw new Error('Failed to retrieve registered webhook event');
      }
      return { isNew: true, record: mapWebhookRow(created) };
    });
  }
}

