import { ValidationError } from '../domain/errors';
import type { CreateEventInput, UpdateEventInput } from '../domain/types';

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

export function validateEventPayload(input: unknown): CreateEventInput {
  if (!input || typeof input !== 'object') {
    throw new ValidationError('Event payload must be a JSON object');
  }
  const data = input as Record<string, unknown>;

  return {
    eventCode: validateNonEmptyString(data.eventCode, 'eventCode').toUpperCase(),
    name: validateNonEmptyString(data.name, 'name'),
    venue: validateNonEmptyString(data.venue, 'venue'),
    category: validateNonEmptyString(data.category, 'category').toLowerCase(),
    dateTime: validateISODate(data.dateTime, 'dateTime'),
    ticketPrice: validateNonNegativeNumber(data.ticketPrice, 'ticketPrice'),
    seatsAvailable: validateNonNegativeWholeNumber(data.seatsAvailable, 'seatsAvailable')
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
  if (data.seatsAvailable !== undefined) {
    update.seatsAvailable = validateNonNegativeWholeNumber(data.seatsAvailable, 'seatsAvailable');
  }

  if (Object.keys(update).length === 0) {
    throw new ValidationError('At least one valid field must be provided to update');
  }

  return update;
}

