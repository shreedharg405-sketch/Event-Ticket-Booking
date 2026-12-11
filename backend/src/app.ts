import cors from 'cors';
import express, { type Express } from 'express';
import { initializeDatabase, type SqliteDatabase } from './db/database';
import { seedDatabase } from './db/seed';
import { createAuthMiddleware } from './middleware/authMiddleware';
import { errorHandler } from './middleware/errorHandler';
import type {
  IBookingRepository,
  IEventRepository,
  IUserRepository
} from './repositories/interfaces';
import { SqliteBookingRepository } from './repositories/sqliteBookingRepository';
import { SqliteEventRepository } from './repositories/sqliteEventRepository';
import { SqliteUserRepository } from './repositories/sqliteUserRepository';
import { createAuthRouter } from './routes/authRoutes';
import { createBookingRouter } from './routes/bookingRoutes';
import { createEventRouter } from './routes/eventRoutes';
import { AuthService } from './services/authService';
import { BookingService } from './services/bookingService';
import { EventService } from './services/eventService';

export interface CreateAppOptions {
  dbPath: string;
  jwtSecret: string;
  corsOrigin?: string;
  skipSeed?: boolean;
}

export interface AppContext {
  app: Express;
  db: SqliteDatabase;
  userRepository: IUserRepository;
  eventRepository: IEventRepository;
  bookingRepository: IBookingRepository;
  authService: AuthService;
  eventService: EventService;
  bookingService: BookingService;
  close: () => void;
}

export function createApp(options: CreateAppOptions): AppContext {
  const db = initializeDatabase(options.dbPath);

  const userRepository = new SqliteUserRepository(db);
  const eventRepository = new SqliteEventRepository(db);
  const bookingRepository = new SqliteBookingRepository(db);

  if (!options.skipSeed) {
    seedDatabase(userRepository, eventRepository);
  }

  const authService = new AuthService(userRepository, options.jwtSecret);
  const eventService = new EventService(db, eventRepository);
  const bookingService = new BookingService(db, eventRepository, bookingRepository);

  const authenticate = createAuthMiddleware(authService);

  const app = express();
  app.use(
    cors({
      origin: options.corsOrigin || '*',
      credentials: true
    })
  );
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/auth', createAuthRouter(authService));
  app.use('/api/events', createEventRouter(eventService, bookingService, authenticate));
  app.use('/api/bookings', createBookingRouter(bookingService, authenticate));

  app.use(errorHandler);

  return {
    app,
    db,
    userRepository,
    eventRepository,
    bookingRepository,
    authService,
    eventService,
    bookingService,
    close: () => db.close()
  };
}

