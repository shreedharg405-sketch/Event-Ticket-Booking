import { ValidationError } from './types';

export const CATEGORY_MAX_SEATS: Record<string, number> = {
  hall: 90,
  theatre: 200,
  theater: 200,
  conference: 300,
  concert: 400,
  sports: 400
};

export interface SectionSeatsInput {
  vip: number;
  gold: number;
  standard: number;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function assertCategorySeatLimit(category: string, totalSeats: number): void {
  const normalized = category.trim().toLowerCase();
  const limit = CATEGORY_MAX_SEATS[normalized];
  if (limit !== undefined && totalSeats > limit) {
    throw new ValidationError(`Maximum seat limit for ${normalized} events is ${limit} seats`);
  }
}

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
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < 1
  ) {
    throw new ValidationError(`${fieldName} must be a whole number of at least 1`);
  }
  return value;
}

export function validateNonNegativeWholeNumber(value: unknown, fieldName: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < 0
  ) {
    throw new ValidationError(`${fieldName} must be a whole number of 0 or more`);
  }
  return value;
}

export function validateNonNegativeNumber(value: unknown, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new ValidationError(`${fieldName} must be a non-negative number`);
  }
  return value;
}

export function validateSectionSeats(
  rawSectionSeats: unknown,
  expectedTotal?: number
): SectionSeatsInput | undefined {
  if (rawSectionSeats === undefined || rawSectionSeats === null) return undefined;
  if (typeof rawSectionSeats !== 'object') {
    throw new ValidationError('sectionSeats must be an object with vip, gold, and standard counts');
  }
  const obj = rawSectionSeats as Record<string, unknown>;
  const vip = validateNonNegativeWholeNumber(obj.vip ?? 0, 'sectionSeats.vip');
  const gold = validateNonNegativeWholeNumber(obj.gold ?? 0, 'sectionSeats.gold');
  const standard = validateNonNegativeWholeNumber(obj.standard ?? 0, 'sectionSeats.standard');

  if (expectedTotal !== undefined && vip + gold + standard !== expectedTotal) {
    throw new ValidationError(
      `Section seat counts (${vip} VIP + ${gold} Gold + ${standard} Standard = ${
        vip + gold + standard
      }) must equal total seats (${expectedTotal})`
    );
  }
  return { vip, gold, standard };
}

export function rowIndexToLetters(rowIndex: number): string {
  let rowLabel = '';
  let n = rowIndex;
  do {
    rowLabel = String.fromCharCode(65 + (n % 26)) + rowLabel;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return rowLabel;
}

export function generateSeatLabel(index: number): string {
  const rowIndex = Math.floor(index / 10);
  const col = (index % 10) + 1;
  return `${rowIndexToLetters(rowIndex)}${col}`;
}

