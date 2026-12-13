import { runInTransaction, type SqliteDatabase } from '../db/database';
import { ValidationError } from '../domain/errors';
import type { TicketPassMode, TicketSeatCheckIn } from '../domain/types';
import type { GateTicketLookup, ITicketRepository } from '../repositories/interfaces';
import { logger } from '../utils/logger';
import type { DecodedQrToken, TicketService } from './ticketService';

export interface ValidateGateInput {
  qrToken: string;
  gateId?: string;
  validatorUserId: number;
  expectedEventId?: number;
  correlationId?: string;
}

export interface AdmitGroupSeatsInput extends ValidateGateInput {
  seatLabels: string[];
}

export type GateValidationResult =
  | {
      status: 'VALID';
      entryAllowed: true;
      ticketId: string;
      eventName: string;
      seatLabel: string;
      passType: TicketPassMode;
      seatCount: number;
      admittedSeats?: string[];
      checkedInCount?: number;
      remainingCount?: number;
      remainingSeats?: string[];
      attendeeName: string;
      ticketCategory: string;
      verifiedAt: string;
      gateId: string;
    }
  | {
      status: 'GROUP_CHECKIN';
      entryAllowed: false;
      ticketId: string;
      eventName: string;
      seatLabel: string;
      passType: 'group';
      seatCount: number;
      attendeeName: string;
      ticketCategory: string;
      allSeats: string[];
      checkedInSeats: TicketSeatCheckIn[];
      remainingSeats: string[];
      gateId: string;
    }
  | {
      status: 'ALREADY_USED';
      entryAllowed: false;
      ticketId: string;
      eventName: string;
      seatLabel: string;
      passType: TicketPassMode;
      seatCount: number;
      allSeats?: string[];
      checkedInSeats?: TicketSeatCheckIn[];
      previouslyVerifiedAt: string | null;
      previousGateId: string | null;
      verifiedByName: string | null;
      reason: string;
    }
  | {
      status: 'INVALID';
      entryAllowed: false;
      reason: string;
    };

const GATE_OPEN_BEFORE_EVENT_MS = 2 * 60 * 60 * 1000;

export function getGateCheckInOpenTime(eventDateTime: string): Date | null {
  const eventStartMs = Date.parse(eventDateTime);
  if (Number.isNaN(eventStartMs)) return null;
  return new Date(eventStartMs - GATE_OPEN_BEFORE_EVENT_MS);
}

function resolveSeatCategory(seatLabel: string): string {
  const rowPrefix = /^[A-Za-z]+/.exec(seatLabel.trim())?.[0]?.toUpperCase() || '';
  if (rowPrefix === 'A') return 'VIP';
  if (rowPrefix === 'B' || rowPrefix === 'C') return 'Gold';
  return 'Standard';
}

export class GateValidatorService {
  constructor(
    private readonly db: SqliteDatabase,
    private readonly ticketRepository: ITicketRepository,
    private readonly ticketService: TicketService
  ) {}

  private resolveEligibleTicket(
    decoded: DecodedQrToken,
    expectedEventId?: number
  ):
    | { ok: true; lookup: GateTicketLookup }
    | { ok: false; result: Extract<GateValidationResult, { status: 'INVALID' }> } {
    const lookup = this.ticketRepository.findGateLookupByTicketCode(decoded.ticketCode);
    if (!lookup) {
      return {
        ok: false,
        result: { status: 'INVALID', entryAllowed: false, reason: 'Unknown ticket record' }
      };
    }

    if (lookup.qrTokenHash && lookup.qrTokenHash !== decoded.tokenHash) {
      return {
        ok: false,
        result: {
          status: 'INVALID',
          entryAllowed: false,
          reason: 'QR token mismatch or revoked'
        }
      };
    }

    if (typeof expectedEventId === 'number' && lookup.eventId !== expectedEventId) {
      return {
        ok: false,
        result: {
          status: 'INVALID',
          entryAllowed: false,
          reason: 'Ticket belongs to a different event'
        }
      };
    }

    if (lookup.paymentStatus === 'REFUNDED') {
      return {
        ok: false,
        result: {
          status: 'INVALID',
          entryAllowed: false,
          reason: 'Ticket payment has been refunded'
        }
      };
    }

    if (lookup.status === 'CANCELLED' || lookup.bookingStatus === 'cancelled') {
      return {
        ok: false,
        result: {
          status: 'INVALID',
          entryAllowed: false,
          reason: 'Ticket has been cancelled'
        }
      };
    }

    if (lookup.verificationStatus === 'revoked') {
      return {
        ok: false,
        result: {
          status: 'INVALID',
          entryAllowed: false,
          reason: 'Ticket has been revoked'
        }
      };
    }

    if (
      lookup.bookingStatus === 'pending_payment' ||
      lookup.bookingStatus === 'expired' ||
      (lookup.paymentStatus !== null && lookup.paymentStatus !== 'CAPTURED')
    ) {
      return {
        ok: false,
        result: {
          status: 'INVALID',
          entryAllowed: false,
          reason: 'Booking payment is incomplete or unpaid'
        }
      };
    }

    if (lookup.bookingStatus !== 'confirmed') {
      return {
        ok: false,
        result: {
          status: 'INVALID',
          entryAllowed: false,
          reason: `Booking is not confirmed (${lookup.bookingStatus})`
        }
      };
    }

    const gateOpensAt = getGateCheckInOpenTime(lookup.eventDateTime);
    if (gateOpensAt && Date.now() < gateOpensAt.getTime()) {
      return {
        ok: false,
        result: {
          status: 'INVALID',
          entryAllowed: false,
          reason: `Ticket not valid yet — gate check-in opens 2 hours before the event starts (${gateOpensAt.toLocaleString()})`
        }
      };
    }

    return { ok: true, lookup };
  }

  private parseSeats(seatLabel: string): string[] {
    return seatLabel
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  validateGateScan(input: ValidateGateInput): GateValidationResult {
    if (typeof input.qrToken !== 'string' || !input.qrToken.trim()) {
      throw new ValidationError('qrToken is required');
    }

    const gateId = input.gateId?.trim() || 'GATE-01';
    const decoded = this.ticketService.verifyQrToken(input.qrToken);

    if (!decoded) {
      logger.warn('Gate scan rejected invalid or tampered QR token', {
        correlationId: input.correlationId,
        gateId,
        userId: input.validatorUserId
      });
      return {
        status: 'INVALID',
        entryAllowed: false,
        reason: 'Invalid or tampered QR ticket token'
      };
    }

    return runInTransaction(this.db, () => {
      const eligible = this.resolveEligibleTicket(decoded, input.expectedEventId);
      if (!eligible.ok) {
        return eligible.result;
      }
      const { lookup } = eligible;

      if (lookup.passType === 'group' && lookup.seatCount > 1) {
        const allSeats = this.parseSeats(lookup.seatLabel);
        const checkIns = this.ticketRepository.getSeatCheckInsByTicketId(lookup.id);
        const checkedSet = new Set(checkIns.map((c) => c.seatLabel));
        const remainingSeats = allSeats.filter((s) => !checkedSet.has(s));

        if (lookup.verificationStatus === 'verified' || remainingSeats.length === 0) {
          const lastCheckIn = checkIns[checkIns.length - 1];
          return {
            status: 'ALREADY_USED',
            entryAllowed: false,
            ticketId: lookup.ticketCode,
            eventName: lookup.eventName,
            seatLabel: lookup.seatLabel,
            passType: 'group',
            seatCount: allSeats.length,
            allSeats,
            checkedInSeats: checkIns,
            previouslyVerifiedAt: lookup.verifiedAt ?? lastCheckIn?.verifiedAt ?? null,
            previousGateId: lookup.verifiedGateId ?? lastCheckIn?.gateId ?? null,
            verifiedByName: lookup.verifiedByName ?? lastCheckIn?.verifiedByName ?? null,
            reason: 'All members on this group pass have already entered'
          };
        }

        return {
          status: 'GROUP_CHECKIN',
          entryAllowed: false,
          ticketId: lookup.ticketCode,
          eventName: lookup.eventName,
          seatLabel: lookup.seatLabel,
          passType: 'group',
          seatCount: allSeats.length,
          attendeeName: lookup.attendeeName,
          ticketCategory: `Group (${allSeats.length} seats)`,
          allSeats,
          checkedInSeats: checkIns,
          remainingSeats,
          gateId
        };
      }

      if (lookup.verificationStatus === 'verified') {
        logger.warn('Gate scan denied already scanned ticket', {
          correlationId: input.correlationId,
          gateId,
          ticketCode: lookup.ticketCode,
          previousGateId: lookup.verifiedGateId ?? undefined
        });
        return {
          status: 'ALREADY_USED',
          entryAllowed: false,
          ticketId: lookup.ticketCode,
          eventName: lookup.eventName,
          seatLabel: lookup.seatLabel,
          passType: lookup.passType,
          seatCount: lookup.seatCount,
          previouslyVerifiedAt: lookup.verifiedAt,
          previousGateId: lookup.verifiedGateId,
          verifiedByName: lookup.verifiedByName,
          reason: 'Ticket was already scanned for entry'
        };
      }

      const verifiedAt = new Date().toISOString();
      const verified = this.ticketRepository.atomicVerifyTicketForGate({
        ticketId: lookup.id,
        verifiedAt,
        gateId,
        verifiedBy: input.validatorUserId
      });

      if (!verified) {
        const refreshed = this.ticketRepository.findGateLookupByTicketCode(
          decoded.ticketCode
        );
        if (refreshed?.verificationStatus === 'verified') {
          return {
            status: 'ALREADY_USED',
            entryAllowed: false,
            ticketId: refreshed.ticketCode,
            eventName: refreshed.eventName,
            seatLabel: refreshed.seatLabel,
            passType: refreshed.passType,
            seatCount: refreshed.seatCount,
            previouslyVerifiedAt: refreshed.verifiedAt,
            previousGateId: refreshed.verifiedGateId,
            verifiedByName: refreshed.verifiedByName,
            reason: 'Ticket was already scanned for entry'
          };
        }
        return {
          status: 'INVALID',
          entryAllowed: false,
          reason: 'Ticket is no longer eligible for entry'
        };
      }

      logger.info('Gate scan verified ticket and permitted entry', {
        correlationId: input.correlationId,
        gateId,
        userId: input.validatorUserId,
        ticketCode: lookup.ticketCode,
        eventId: lookup.eventId
      });

      return {
        status: 'VALID',
        entryAllowed: true,
        ticketId: lookup.ticketCode,
        eventName: lookup.eventName,
        seatLabel: lookup.seatLabel,
        passType: lookup.passType,
        seatCount: lookup.seatCount,
        attendeeName: lookup.attendeeName,
        ticketCategory: resolveSeatCategory(lookup.seatLabel),
        verifiedAt,
        gateId
      };
    });
  }

  admitGroupSeats(input: AdmitGroupSeatsInput): GateValidationResult {
    if (typeof input.qrToken !== 'string' || !input.qrToken.trim()) {
      throw new ValidationError('qrToken is required');
    }
    if (!Array.isArray(input.seatLabels) || input.seatLabels.length === 0) {
      throw new ValidationError('Select at least one member seat to admit');
    }

    const requestedSeats = Array.from(
      new Set(input.seatLabels.map((s) => String(s).trim()).filter(Boolean))
    );
    if (requestedSeats.length === 0) {
      throw new ValidationError('Select at least one member seat to admit');
    }

    const gateId = input.gateId?.trim() || 'GATE-01';
    const decoded = this.ticketService.verifyQrToken(input.qrToken);
    if (!decoded) {
      return {
        status: 'INVALID',
        entryAllowed: false,
        reason: 'Invalid or tampered QR ticket token'
      };
    }

    return runInTransaction(this.db, () => {
      const eligible = this.resolveEligibleTicket(decoded, input.expectedEventId);
      if (!eligible.ok) {
        return eligible.result;
      }
      const { lookup } = eligible;

      const allSeats = this.parseSeats(lookup.seatLabel);
      const validSeatSet = new Set(allSeats);
      const invalidRequested = requestedSeats.filter((s) => !validSeatSet.has(s));
      if (invalidRequested.length > 0) {
        throw new ValidationError(
          `Seat(s) ${invalidRequested.join(', ')} do not belong to this group ticket`
        );
      }

      const existingCheckIns = this.ticketRepository.getSeatCheckInsByTicketId(lookup.id);
      const alreadyCheckedSet = new Set(existingCheckIns.map((c) => c.seatLabel));
      const seatsToAdmit = requestedSeats.filter((s) => !alreadyCheckedSet.has(s));

      if (lookup.verificationStatus === 'verified' || seatsToAdmit.length === 0) {
        const lastCheckIn = existingCheckIns[existingCheckIns.length - 1];
        return {
          status: 'ALREADY_USED',
          entryAllowed: false,
          ticketId: lookup.ticketCode,
          eventName: lookup.eventName,
          seatLabel: requestedSeats.join(', '),
          passType: 'group',
          seatCount: allSeats.length,
          allSeats,
          checkedInSeats: existingCheckIns,
          previouslyVerifiedAt: lookup.verifiedAt ?? lastCheckIn?.verifiedAt ?? null,
          previousGateId: lookup.verifiedGateId ?? lastCheckIn?.gateId ?? null,
          verifiedByName: lookup.verifiedByName ?? lastCheckIn?.verifiedByName ?? null,
          reason:
            existingCheckIns.length >= allSeats.length
              ? 'All members on this group pass have already entered'
              : 'Selected member seat(s) were already checked in'
        };
      }

      const verifiedAt = new Date().toISOString();
      const { insertedSeats, totalCheckedIn } =
        this.ticketRepository.recordGroupSeatCheckIns({
          ticketId: lookup.id,
          seatLabels: seatsToAdmit,
          verifiedAt,
          gateId,
          verifiedBy: input.validatorUserId,
          totalSeatCount: allSeats.length
        });

      const updatedCheckIns = this.ticketRepository.getSeatCheckInsByTicketId(lookup.id);
      const updatedCheckedSet = new Set(updatedCheckIns.map((c) => c.seatLabel));
      const remainingSeats = allSeats.filter((s) => !updatedCheckedSet.has(s));

      logger.info('Group pass member seats admitted at gate', {
        correlationId: input.correlationId,
        gateId,
        userId: input.validatorUserId,
        ticketCode: lookup.ticketCode,
        admittedSeats: insertedSeats.join(', '),
        checkedInCount: totalCheckedIn,
        totalSeats: allSeats.length
      });

      return {
        status: 'VALID',
        entryAllowed: true,
        ticketId: lookup.ticketCode,
        eventName: lookup.eventName,
        seatLabel: insertedSeats.join(', '),
        passType: 'group',
        seatCount: allSeats.length,
        admittedSeats: insertedSeats,
        checkedInCount: totalCheckedIn,
        remainingCount: remainingSeats.length,
        remainingSeats,
        attendeeName: lookup.attendeeName,
        ticketCategory: `Group (${totalCheckedIn}/${allSeats.length} entered)`,
        verifiedAt,
        gateId
      };
    });
  }
}

