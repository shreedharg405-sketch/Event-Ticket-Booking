import type { SqliteDatabase } from '../db/database';
import type { Payment, PaymentStatus } from '../domain/types';
import type { CreatePaymentRecord, IPaymentRepository } from './interfaces';

function mapPaymentRow(row: Record<string, unknown>): Payment {
  return {
    id: Number(row.id),
    bookingId: Number(row.booking_id),
    razorpayOrderId: String(row.razorpay_order_id),
    paymentId: row.payment_id === null ? null : String(row.payment_id),
    refundId: row.refund_id === undefined || row.refund_id === null ? null : String(row.refund_id),
    refundedAt: row.refunded_at === undefined || row.refunded_at === null ? null : String(row.refunded_at),
    amountPaise: Number(row.amount_paise),
    status: String(row.status) as PaymentStatus,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export class SqlitePaymentRepository implements IPaymentRepository {
  constructor(private readonly db: SqliteDatabase) {}

  create(input: CreatePaymentRecord): Payment {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO payments (booking_id, razorpay_order_id, payment_id, amount_paise, status, created_at, updated_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?)`
      )
      .run(input.bookingId, input.razorpayOrderId, input.amountPaise, input.status, now, now);

    const created = this.db
      .prepare('SELECT * FROM payments WHERE id = ?')
      .get(Number(res.lastInsertRowid));
    if (!created) {
      throw new Error('Failed to retrieve newly created payment');
    }
    return mapPaymentRow(created);
  }

  findByBookingId(bookingId: number): Payment | null {
    const row = this.db
      .prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY id DESC LIMIT 1')
      .get(bookingId);
    return row ? mapPaymentRow(row) : null;
  }

  findByOrderId(razorpayOrderId: string): Payment | null {
    const row = this.db
      .prepare('SELECT * FROM payments WHERE razorpay_order_id = ?')
      .get(razorpayOrderId);
    return row ? mapPaymentRow(row) : null;
  }

  findByPaymentId(paymentId: string): Payment | null {
    const row = this.db
      .prepare('SELECT * FROM payments WHERE payment_id = ?')
      .get(paymentId);
    return row ? mapPaymentRow(row) : null;
  }

  updateStatus(
    id: number,
    status: PaymentStatus,
    paymentId?: string | null
  ): Payment | null {
    const now = new Date().toISOString();
    if (paymentId !== undefined) {
      this.db
        .prepare(
          `UPDATE payments SET status = ?, payment_id = ?, updated_at = ? WHERE id = ?`
        )
        .run(status, paymentId, now, id);
    } else {
      this.db
        .prepare(`UPDATE payments SET status = ?, updated_at = ? WHERE id = ?`)
        .run(status, now, id);
    }
    const row = this.db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
    return row ? mapPaymentRow(row) : null;
  }

  markRefunded(id: number, refundId: string, refundedAt: string): Payment | null {
    this.db
      .prepare(
        `UPDATE payments SET status = 'REFUNDED', refund_id = ?, refunded_at = ?, updated_at = ? WHERE id = ?`
      )
      .run(refundId, refundedAt, refundedAt, id);
    const row = this.db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
    return row ? mapPaymentRow(row) : null;
  }
}

