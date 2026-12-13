import type { SqliteDatabase } from '../db/database';
import type { IIdempotencyRepository, ISeatRepository } from '../repositories/interfaces';
import type { TicketService } from './ticketService';
import { logger } from '../utils/logger';

export class RecoveryService {
  constructor(
    private readonly db: SqliteDatabase,
    private readonly idempotencyRepository: IIdempotencyRepository,
    private readonly seatRepository: ISeatRepository,
    private readonly ticketService: TicketService
  ) {}

  recoverStaleProcessingKeys(staleAfterMs = 60_000): number {
    const staleBeforeIso = new Date(Date.now() - staleAfterMs).toISOString();
    const recovered = this.idempotencyRepository.recoverStaleProcessing(staleBeforeIso);
    const expired = this.idempotencyRepository.deleteExpired(new Date().toISOString());

    if (recovered > 0 || expired > 0) {
      logger.info('Recovery sweep cleaned idempotency keys', {
        recoveredProcessingKeys: recovered,
        purgedExpiredKeys: expired
      });
    }

    return recovered;
  }

  releaseExpiredSeatHolds(nowIso = new Date().toISOString()): number {
    const released = this.seatRepository.releaseExpiredHolds(nowIso);
    if (released > 0) {
      logger.info('Released expired seat holds during recovery sweep', {
        releasedSeats: released
      });
    }
    return released;
  }

  async reconcileConfirmedBookingsWithoutTickets(): Promise<number> {
    const rows = this.db
      .prepare(
        `SELECT b.id
         FROM bookings b
         WHERE b.status = 'confirmed'
           AND NOT EXISTS (
             SELECT 1 FROM tickets t WHERE t.booking_id = b.id
           )`
      )
      .all() as Array<{ id: number }>;

    let reconciledCount = 0;
    for (const row of rows) {
      await this.ticketService.issueTicketsForBooking(row.id);
      reconciledCount += 1;
    }

    if (reconciledCount > 0) {
      logger.info('Reconciled confirmed bookings missing tickets', {
        reconciledCount
      });
    }

    return reconciledCount;
  }
}
