import { ValidationError } from '../domain/errors';
import type {
  CreateEventInput,
  SectionSeatsInput,
  UpdateEventInput
} from '../domain/types';

export const CATEGORY_MAX_SEATS: Record<string, number> = {
  hall: 90,
  theatre: 200,
  theater: 200,
  conference: 300,
  concert: 400,
  sports: 400
};

export function assertCategorySeatLimit(category: string, totalSeats: number): void {
  const normalized = category.trim().toLowerCase();
  const limit = CATEGORY_MAX_SEATS[normalized];
  if (limit !== undefined && totalSeats > limit) {
    throw new ValidationError(
      `Maximum seat limit for ${normalized} events is ${limit} seats`
    );
  }
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(value: unknown): string {
  if (typeof value !== 'string' || !EMAIL_REGEX.test(value.trim())) {
    throw new ValidationError('A valid email address is required');
  }
  return value.trim().toLowerCase();
}

export function validateNonEmptyString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${fieldName} is required and cannot be empty`);
  }
  return value.trim();
}

export function validatePassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < 6) {
    throw new ValidationError('Password must be at least 6 characters long');
  }
  return value;
}

export function validatePositiveWholeNumber(value: unknown, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value) || value < 1) {
    throw new ValidationError(`${fieldName} must be a whole number of at least 1`);
  }
  return value;
}

export function validateNonNegativeWholeNumber(value: unknown, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    throw new ValidationError(`${fieldName} must be a whole number of 0 or more`);
  }
  return value;
}

export function validateNonNegativeNumber(value: unknown, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new ValidationError(`${fieldName} must be a non-negative number`);
  }
  return Number(value.toFixed(2));
}

export function validateISODate(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${fieldName} must be a valid date and time`);
  }
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    throw new ValidationError(`${fieldName} must be a valid ISO date and time`);
  }
  return new Date(timestamp).toISOString();
}

function parseSectionSeats(raw: unknown): SectionSeatsInput | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object') {
    throw new ValidationError('sectionSeats must be an object with vip, gold, and standard counts');
  }
  const obj = raw as Record<string, unknown>;
  return {
    vip: validateNonNegativeWholeNumber(obj.vip ?? 0, 'sectionSeats.vip'),
    gold: validateNonNegativeWholeNumber(obj.gold ?? 0, 'sectionSeats.gold'),
    standard: validateNonNegativeWholeNumber(obj.standard ?? 0, 'sectionSeats.standard')
  };
}

export function validateEventPayload(input: unknown): CreateEventInput {
  if (!input || typeof input !== 'object') {
    throw new ValidationError('Event payload must be a JSON object');
  }
  const data = input as Record<string, unknown>;
  const sectionSeats = parseSectionSeats(data.sectionSeats);
  const seatsAvailable =
    data.seatsAvailable !== undefined
      ? validateNonNegativeWholeNumber(data.seatsAvailable, 'seatsAvailable')
      : sectionSeats
      ? sectionSeats.vip + sectionSeats.gold + sectionSeats.standard
      : validateNonNegativeWholeNumber(data.seatsAvailable, 'seatsAvailable');

  if (
    sectionSeats &&
    sectionSeats.vip + sectionSeats.gold + sectionSeats.standard !== seatsAvailable
  ) {
    throw new ValidationError(
      'Sum of VIP, Gold, and Standard section seats must equal seatsAvailable'
    );
  }

  const category = validateNonEmptyString(data.category, 'category').toLowerCase();
  assertCategorySeatLimit(category, seatsAvailable);

  return {
    eventCode: validateNonEmptyString(data.eventCode, 'eventCode').toUpperCase(),
    name: validateNonEmptyString(data.name, 'name'),
    venue: validateNonEmptyString(data.venue, 'venue'),
    category,
    dateTime: validateISODate(data.dateTime, 'dateTime'),
    ticketPrice: validateNonNegativeNumber(data.ticketPrice, 'ticketPrice'),
    seatsAvailable,
    ...(sectionSeats ? { sectionSeats } : {})
  };
}

export function validateEventUpdatePayload(input: unknown): UpdateEventInput {
  if (!input || typeof input !== 'object') {
    throw new ValidationError('Event update payload must be a JSON object');
  }
  const data = input as Record<string, unknown>;
  const update: UpdateEventInput = {};

  if (data.eventCode !== undefined) {
    update.eventCode = validateNonEmptyString(data.eventCode, 'eventCode').toUpperCase();
  }
  if (data.name !== undefined) {
    update.name = validateNonEmptyString(data.name, 'name');
  }
  if (data.venue !== undefined) {
    update.venue = validateNonEmptyString(data.venue, 'venue');
  }
  if (data.category !== undefined) {
    update.category = validateNonEmptyString(data.category, 'category').toLowerCase();
  }
  if (data.dateTime !== undefined) {
    update.dateTime = validateISODate(data.dateTime, 'dateTime');
  }
  if (data.ticketPrice !== undefined) {
    update.ticketPrice = validateNonNegativeNumber(data.ticketPrice, 'ticketPrice');
  }
  const sectionSeats = parseSectionSeats(data.sectionSeats);
  if (sectionSeats) {
    update.sectionSeats = sectionSeats;
    update.seatsAvailable =
      data.seatsAvailable !== undefined
        ? validateNonNegativeWholeNumber(data.seatsAvailable, 'seatsAvailable')
        : sectionSeats.vip + sectionSeats.gold + sectionSeats.standard;
    if (
      sectionSeats.vip + sectionSeats.gold + sectionSeats.standard !==
      update.seatsAvailable
    ) {
      throw new ValidationError(
        'Sum of VIP, Gold, and Standard section seats must equal seatsAvailable'
      );
    }
  } else if (data.seatsAvailable !== undefined) {
    update.seatsAvailable = validateNonNegativeWholeNumber(data.seatsAvailable, 'seatsAvailable');
  }

  if (Object.keys(update).length === 0) {
    throw new ValidationError('At least one valid field must be provided to update');
  }

  return update;
}

