import crypto from 'node:crypto';
import { ConflictError } from '../domain/errors';
import type { IIdempotencyRepository } from '../repositories/interfaces';
import { logger } from '../utils/logger';

const DEFAULT_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const STALE_PROCESSING_MS = 60 * 1000; // 60 seconds

const SENSITIVE_RESPONSE_KEYS = new Set([
  'passwordhash',
  'password_hash',
  'razorpaySignature',
  'razorpay_signature',
  'keySecret',
  'webhookSecret',
  'razorpayKeySecret',
  'razorpayWebhookSecret'
].map((k) => k.toLowerCase()));

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    const val = obj[key];
    if (val !== undefined) {
      sorted[key] = canonicalizeValue(val);
    }
  }
  return sorted;
}

export function computeRequestHash(payload: unknown): string {
  const normalized = canonicalizeValue(payload === undefined ? {} : payload);
  const serialized = JSON.stringify(normalized) ?? '{}';
  return crypto.createHash('sha256').update(serialized).digest('hex');
}

export function sanitizeForIdempotencyStorage(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForIdempotencyStorage(item));
  }
  const source = value as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(source)) {
    if (SENSITIVE_RESPONSE_KEYS.has(key.toLowerCase())) {
      continue;
    }
    cleaned[key] = sanitizeForIdempotencyStorage(val);
  }
  return cleaned;
}

export interface BeginIdempotencyInput {
  userId: number | null;
  scopeKey: string;
  idempotencyKey: string;
  method: string;
  path: string;
  body: unknown;
  correlationId?: string;
  ttlMs?: number;
}

export type BeginIdempotencyResult =
  | {
      action: 'execute';
      recordId: string;
      requestHash: string;
    }
  | {
      action: 'replay';
      statusCode: number;
      body: unknown;
    };

export class IdempotencyService {
  constructor(private readonly idempotencyRepository: IIdempotencyRepository) {}

  beginRequest(input: BeginIdempotencyInput): BeginIdempotencyResult {
    const requestHash = computeRequestHash(input.body);
    const expiresAt = new Date(Date.now() + (input.ttlMs ?? DEFAULT_IDEMPOTENCY_TTL_MS)).toISOString();

    for (let attempt = 0; attempt < 2; attempt++) {
      const claim = this.idempotencyRepository.tryClaim({
        id: crypto.randomUUID(),
        userId: input.userId,
        scopeKey: input.scopeKey,
        idempotencyKey: input.idempotencyKey,
        method: input.method,
        path: input.path,
        requestHash,
        expiresAt
      });

      if (claim.claimed) {
        return {
          action: 'execute',
          recordId: claim.record.id,
          requestHash
        };
      }

      const existing = claim.existing;
      const nowMs = Date.now();
      const isExpired = Date.parse(existing.expiresAt) <= nowMs;
      const isStaleProcessing =
        existing.status === 'processing' &&
        nowMs - Date.parse(existing.updatedAt) >= STALE_PROCESSING_MS;

      if (attempt === 0 && (isExpired || isStaleProcessing)) {
        logger.warn('Recovering stale or expired idempotency record', {
          correlationId: input.correlationId,
          idempotencyKey: input.idempotencyKey,
          userId: input.userId ?? undefined,
          operation: `${input.method} ${input.path}`,
          previousStatus: existing.status
        });
        this.idempotencyRepository.deleteById(existing.id);
        continue;
      }

      if (existing.requestHash !== requestHash) {
        logger.warn('Idempotency key reused with mismatched payload', {
          correlationId: input.correlationId,
          idempotencyKey: input.idempotencyKey,
          userId: input.userId ?? undefined,
          operation: `${input.method} ${input.path}`
        });
        throw new ConflictError(
          'Idempotency-Key has already been used with a different request payload'
        );
      }

      if (existing.status === 'processing') {
        throw new ConflictError(
          'A request with this Idempotency-Key is currently being processed. Please retry shortly.'
        );
      }

      let parsedBody: unknown = {};
      if (existing.responseBody) {
        try {
          parsedBody = JSON.parse(existing.responseBody);
        } catch {
          parsedBody = {};
        }
      }

      logger.info('Replaying cached idempotent response', {
        correlationId: input.correlationId,
        idempotencyKey: input.idempotencyKey,
        userId: input.userId ?? undefined,
        operation: `${input.method} ${input.path}`,
        statusCode: existing.responseStatus ?? 200
      });

      return {
        action: 'replay',
        statusCode: existing.responseStatus ?? 200,
        body: parsedBody
      };
    }

    throw new ConflictError('Unable to claim Idempotency-Key. Please retry.');
  }

  completeRequest(recordId: string, statusCode: number, body: unknown): void {
    const sanitized = sanitizeForIdempotencyStorage(body ?? {});
    const serialized = JSON.stringify(sanitized);
    this.idempotencyRepository.markCompleted(recordId, statusCode, serialized);
  }

  failRequest(recordId: string, statusCode: number, body: unknown): void {
    if (statusCode >= 500) {
      // Transient/internal server failure should not lock out client retries
      this.idempotencyRepository.deleteById(recordId);
      return;
    }
    const sanitized = sanitizeForIdempotencyStorage(body ?? {});
    const serialized = JSON.stringify(sanitized);
    this.idempotencyRepository.markFailed(recordId, statusCode, serialized);
  }

  abandonProcessing(recordId: string): void {
    this.idempotencyRepository.deleteById(recordId);
  }
}

