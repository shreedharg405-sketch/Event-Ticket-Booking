import bcrypt from 'bcryptjs';
import type { IEventRepository, IUserRepository } from '../repositories/interfaces';

function futureIso(daysFromNow: number, hourUtc = 19): string {
  const d = new Date(Date.now() + daysFromNow * 86_400_000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d.toISOString();
}

/**
 * Idempotently seeds default accounts (admin, validator, demo user) and sample upcoming events
 * when the database starts up for the first time.
 */
export function seedDatabase(
  userRepository: IUserRepository,
  eventRepository: IEventRepository
): void {
  if (!userRepository.findByEmail('admin@eventtb.com')) {
    userRepository.create({
      name: 'System Admin',
      email: 'admin@eventtb.com',
      passwordHash: bcrypt.hashSync('Admin@123', 10),
      role: 'admin'
    });
  }

  if (!userRepository.findByEmail('validator@eventtb.com')) {
    userRepository.create({
      name: 'Gate Validator',
      email: 'validator@eventtb.com',
      passwordHash: bcrypt.hashSync('Validator@123', 10),
      role: 'validator'
    });
  }

  if (!userRepository.findByEmail('user@eventtb.com')) {
    userRepository.create({
      name: 'Alex Morgan',
      email: 'user@eventtb.com',
      passwordHash: bcrypt.hashSync('User@123', 10),
      role: 'user'
    });
  }

  const existingEvents = eventRepository.findUpcoming(new Date(0).toISOString(), true);
  if (existingEvents.length === 0) {
    const sampleEvents = [
      {
        eventCode: 'CON-2026-01',
        name: 'Midnight Resonance Symphony',
        venue: 'Grand Philharmonic Hall',
        category: 'concert',
        dateTime: futureIso(5, 20),
        ticketPrice: 89,
        seatsAvailable: 40
      },
      {
        eventCode: 'CONF-2026-02',
        name: 'Cloud & AI Engineering Summit',
        venue: 'Metro Convention Center',
        category: 'conference',
        dateTime: futureIso(12, 9),
        ticketPrice: 249,
        seatsAvailable: 30
      },
      {
        eventCode: 'SPT-2026-03',
        name: 'Premier League Championship Finals',
        venue: 'National Arena Stadium',
        category: 'sports',
        dateTime: futureIso(18, 17),
        ticketPrice: 145,
        seatsAvailable: 30
      },
      {
        eventCode: 'THT-2026-04',
        name: 'The Glass Orchestra: Live Stage',
        venue: 'Royal Lyric Theatre',
        category: 'theatre',
        dateTime: futureIso(24, 19),
        ticketPrice: 65,
        seatsAvailable: 40
      },
      {
        eventCode: 'CON-2026-05',
        name: 'Neon Horizons Electronic Night',
        venue: 'Skyline Warehouse District',
        category: 'concert',
        dateTime: futureIso(31, 21),
        ticketPrice: 55,
        seatsAvailable: 20
      },
      {
        eventCode: 'CONF-2026-06',
        name: 'Product Craft & Design Forum',
        venue: 'Harborview Pavilion',
        category: 'conference',
        dateTime: futureIso(40, 10),
        ticketPrice: 175,
        seatsAvailable: 0
      }
    ];

    for (const event of sampleEvents) {
      eventRepository.create(event);
    }
  }
}
