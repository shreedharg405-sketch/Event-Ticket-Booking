import { runInTransaction, type SqliteDatabase } from '../db/database';
import {
  ConflictError,
  NotFoundError,
  ValidationError
} from '../domain/errors';
import type { Event, EventSearchFilters } from '../domain/types';
import type { IEventRepository } from '../repositories/interfaces';
import {
  validateEventPayload,
  validateEventUpdatePayload,
  validateISODate,
  validatePositiveWholeNumber
} from '../utils/validators';

export class EventService {
  constructor(
    private readonly db: SqliteDatabase,
    private readonly eventRepository: IEventRepository
  ) {}

  createEvent(input: unknown): Event {
    const payload = validateEventPayload(input);

    const duplicate = this.eventRepository.findByEventCode(payload.eventCode);
    if (duplicate) {
      throw new ConflictError(`Event code "${payload.eventCode}" is already in use`);
    }

    return this.eventRepository.create(payload);
  }

  getUpcomingEvents(includePast = false): Event[] {
    return this.eventRepository.findUpcoming(new Date().toISOString(), includePast);
  }

  searchEvents(rawFilters: {
    name?: unknown;
    venue?: unknown;
    category?: unknown;
    startDate?: unknown;
    endDate?: unknown;
    minPrice?: unknown;
    maxPrice?: unknown;
    includePast?: unknown;
  }): Event[] {
    const filters: EventSearchFilters = {};

    if (typeof rawFilters.name === 'string' && rawFilters.name.trim()) {
      filters.name = rawFilters.name.trim();
    }
    if (typeof rawFilters.venue === 'string' && rawFilters.venue.trim()) {
      filters.venue = rawFilters.venue.trim();
    }
    if (typeof rawFilters.category === 'string' && rawFilters.category.trim()) {
      filters.category = rawFilters.category.trim();
    }

    if (typeof rawFilters.startDate === 'string' && rawFilters.startDate.trim()) {
      filters.startDate = validateISODate(rawFilters.startDate, 'startDate');
    }

    if (typeof rawFilters.endDate === 'string' && rawFilters.endDate.trim()) {
      const trimmed = rawFilters.endDate.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        filters.endDate = `${trimmed}T23:59:59.999Z`;
      } else {
        filters.endDate = validateISODate(trimmed, 'endDate');
      }
    }

    if (rawFilters.minPrice !== undefined && rawFilters.minPrice !== '') {
      const min = Number(rawFilters.minPrice);
      if (!Number.isFinite(min) || min < 0) {
        throw new ValidationError('minPrice must be a non-negative number');
      }
      filters.minPrice = min;
    }

    if (rawFilters.maxPrice !== undefined && rawFilters.maxPrice !== '') {
      const max = Number(rawFilters.maxPrice);
      if (!Number.isFinite(max) || max < 0) {
        throw new ValidationError('maxPrice must be a non-negative number');
      }
      filters.maxPrice = max;
    }

    if (
      filters.minPrice !== undefined &&
      filters.maxPrice !== undefined &&
      filters.minPrice > filters.maxPrice
    ) {
      throw new ValidationError('minPrice cannot be greater than maxPrice');
    }

    filters.includePast = rawFilters.includePast === 'true' || rawFilters.includePast === true;

    return this.eventRepository.search(filters, new Date().toISOString());
  }

  updateEvent(id: number, input: unknown): Event {
    const existing = this.eventRepository.findById(id);
    if (!existing) {
      throw new NotFoundError('Event not found');
    }

    const update = validateEventUpdatePayload(input);

    if (update.eventCode) {
      const codeOwner = this.eventRepository.findByEventCode(update.eventCode);
      if (codeOwner && codeOwner.id !== id) {
        throw new ConflictError(`Event code "${update.eventCode}" is already in use`);
      }
    }

    const updated = this.eventRepository.update(id, update);
    if (!updated) {
      throw new NotFoundError('Event not found');
    }
    return updated;
  }

  deleteEvent(id: number): void {
    const deleted = this.eventRepository.delete(id);
    if (!deleted) {
      throw new NotFoundError('Event not found');
    }
  }

  addSeats(id: number, seats: unknown): Event {
    const validSeats = validatePositiveWholeNumber(seats, 'seats');

    return runInTransaction(this.db, () => {
      const existing = this.eventRepository.findById(id);
      if (!existing) {
        throw new NotFoundError('Event not found');
      }

      const updated = this.eventRepository.adjustSeats(id, validSeats);
      if (!updated) {
        throw new NotFoundError('Event not found');
      }
      return updated;
    });
  }
}

