import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { runInTransaction, type SqliteDatabase } from '../db/database';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../domain/errors';
import type { Ticket, TicketWithEvent } from '../domain/types';
import type {
  IBookingRepository,
  IEventRepository,
  ISeatRepository,
  ITicketRepository
} from '../repositories/interfaces';

export class TicketService {
  constructor(
    private readonly db: SqliteDatabase,
    private readonly ticketRepository: ITicketRepository,
    private readonly bookingRepository: IBookingRepository,
    private readonly eventRepository: IEventRepository,
    private readonly seatRepository: ISeatRepository
  ) {}

  async issueTicketsForBooking(bookingId: number): Promise<Ticket[]> {
    const existing = this.ticketRepository.findByBookingId(bookingId);
    if (existing.length > 0) {
      return existing;
    }

    const booking = this.bookingRepository.findById(bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    if (booking.status !== 'confirmed') {
      throw new ValidationError('QR tickets can only be issued for confirmed bookings');
    }

    const event = this.eventRepository.findById(booking.eventId);
    if (!event) {
      throw new NotFoundError('Event not found');
    }

    const seats = this.seatRepository.findByBookingId(bookingId);
    if (seats.length === 0) {
      throw new ValidationError('No seats linked to this booking');
    }

    const issued: Ticket[] = [];
    for (const seat of seats) {
      const ticketCode = `TKT-${event.eventCode}-${seat.seatLabel}-${crypto
        .randomBytes(4)
        .toString('hex')
        .toUpperCase()}`;

      const qrPayload = JSON.stringify({
        ticketCode,
        eventCode: event.eventCode,
        seatLabel: seat.seatLabel,
        bookingId
      });

      const qrCodeDataUrl = await QRCode.toDataURL(qrPayload, {
        width: 220,
        margin: 1,
        color: {
          dark: '#4A0E17',
          light: '#FFFFFF'
        }
      });

      const created = this.ticketRepository.create({
        bookingId,
        bookingSeatId: seat.id,
        seatLabel: seat.seatLabel,
        ticketCode,
        qrCodeDataUrl,
        status: 'ACTIVE'
      });
      issued.push(created);
    }

    return issued;
  }

  getUserTickets(userId: number): TicketWithEvent[] {
    return this.ticketRepository.findByUserIdWithEvent(userId);
  }

  getTicketById(userId: number, role: string, ticketId: number): TicketWithEvent {
    const ticket = this.ticketRepository.findByIdWithEvent(ticketId);
    if (!ticket) {
      throw new NotFoundError('Ticket not found');
    }
    const booking = this.bookingRepository.findById(ticket.bookingId);
    if (role !== 'admin' && role !== 'validator' && booking?.userId !== userId) {
      throw new ForbiddenError('You do not have access to this ticket');
    }
    return ticket;
  }

  validateTicket(rawInput: string): {
    valid: boolean;
    reason?: string;
    ticket: TicketWithEvent;
  } {
    const ticketCode = this.extractTicketCode(rawInput);
    const ticket = this.ticketRepository.findByCodeWithEvent(ticketCode);
    if (!ticket) {
      throw new NotFoundError('Ticket not found');
    }

    if (ticket.status === 'CANCELLED' || ticket.bookingStatus !== 'confirmed') {
      return {
        valid: false,
        reason: `Ticket is invalid (booking status: ${ticket.bookingStatus})`,
        ticket
      };
    }

    if (ticket.checkedInAt) {
      return {
        valid: false,
        reason: `Ticket already checked in at ${new Date(ticket.checkedInAt).toLocaleString()}`,
        ticket
      };
    }

    return {
      valid: true,
      ticket
    };
  }

  checkInTicket(ticketId: number): TicketWithEvent {
    return runInTransaction(this.db, () => {
      const ticket = this.ticketRepository.findByIdWithEvent(ticketId);
      if (!ticket) {
        throw new NotFoundError('Ticket not found');
      }

      if (ticket.status === 'CANCELLED' || ticket.bookingStatus !== 'confirmed') {
        throw new ValidationError('Cancelled or unconfirmed tickets cannot be checked in');
      }

      if (ticket.checkedInAt) {
        throw new ConflictError('Duplicate entry rejected: ticket has already been checked in');
      }

      const checkedInAt = new Date().toISOString();
      this.ticketRepository.markCheckedIn(ticketId, checkedInAt);

      const updated = this.ticketRepository.findByIdWithEvent(ticketId);
      if (!updated) {
        throw new NotFoundError('Ticket not found');
      }
      return updated;
    });
  }

  private extractTicketCode(rawInput: string): string {
    if (typeof rawInput !== 'string' || !rawInput.trim()) {
      throw new ValidationError('ticketCode is required');
    }
    const trimmed = rawInput.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as { ticketCode?: string };
        if (parsed.ticketCode) {
          return parsed.ticketCode.trim();
        }
      } catch {
        // Fall back to raw string
      }
    }
    return trimmed;
  }
}

