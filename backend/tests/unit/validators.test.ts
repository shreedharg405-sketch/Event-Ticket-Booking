import { describe, it, expect } from 'vitest';
import {
  validateEmail,
  validatePositiveWholeNumber,
  validateEventPayload
} from '../../src/utils/validators';
import { ValidationError } from '../../src/domain/errors';

describe('Validators (Unit)', () => {
  describe('validateEmail', () => {
    it('accepts valid email addresses', () => {
      expect(() => validateEmail('alice@example.com')).not.toThrow();
      expect(() => validateEmail('bob.smith+1@company.co.uk')).not.toThrow();
    });

    it('rejects malformed email addresses', () => {
      expect(() => validateEmail('')).toThrow(ValidationError);
      expect(() => validateEmail('not-an-email')).toThrow(ValidationError);
      expect(() => validateEmail('missing@domain')).toThrow(ValidationError);
    });
  });

  describe('validatePositiveWholeNumber', () => {
    it('accepts positive integers >= 1', () => {
      expect(validatePositiveWholeNumber(1, 'tickets')).toBe(1);
      expect(validatePositiveWholeNumber(50, 'seats')).toBe(50);
    });

    it('rejects zero, negative numbers, decimals, and non-numbers', () => {
      expect(() => validatePositiveWholeNumber(0, 'tickets')).toThrow(ValidationError);
      expect(() => validatePositiveWholeNumber(-3, 'tickets')).toThrow(ValidationError);
      expect(() => validatePositiveWholeNumber(2.5, 'tickets')).toThrow(ValidationError);
      expect(() => validatePositiveWholeNumber('2', 'tickets')).toThrow(ValidationError);
      expect(() => validatePositiveWholeNumber(NaN, 'tickets')).toThrow(ValidationError);
    });
  });

  describe('validateEventPayload', () => {
    const validEvent = {
      eventCode: 'CON-2026-01',
      name: 'Symphony Night',
      venue: 'Grand Hall',
      category: 'concert',
      dateTime: new Date(Date.now() + 86_400_000).toISOString(),
      ticketPrice: 75.5,
      seatsAvailable: 120
    };

    it('accepts a valid event payload', () => {
      const result = validateEventPayload(validEvent);
      expect(result.eventCode).toBe('CON-2026-01');
      expect(result.ticketPrice).toBe(75.5);
    });

    it('rejects missing required fields or negative values', () => {
      expect(() => validateEventPayload({ ...validEvent, eventCode: '' })).toThrow(ValidationError);
      expect(() => validateEventPayload({ ...validEvent, ticketPrice: -10 })).toThrow(ValidationError);
      expect(() => validateEventPayload({ ...validEvent, seatsAvailable: -1 })).toThrow(ValidationError);
      expect(() => validateEventPayload({ ...validEvent, seatsAvailable: 4.5 })).toThrow(ValidationError);
      expect(() => validateEventPayload({ ...validEvent, dateTime: 'not-a-date' })).toThrow(ValidationError);
    });
  });
});

