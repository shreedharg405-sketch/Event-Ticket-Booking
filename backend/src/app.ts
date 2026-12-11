import cors from 'cors';
import express, { type Express } from 'express';
import { initializeDatabase, type SqliteDatabase } from './db/database';
import { seedDatabase } from './db/seed';
import { createAuthMiddleware } from './middleware/authMiddleware';
import { errorHandler } from './middleware/errorHandler';
import type {
  IBookingRepository,
  IEventRepository,
  IPaymentRepository,
  ISeatRepository,
  ITicketRepository,
  IUserRepository
} from './repositories/interfaces';
import { SqliteBookingRepository } from './repositories/sqliteBookingRepository';
import { SqliteEventRepository } from './repositories/sqliteEventRepository';
import { SqlitePaymentRepository } from './repositories/sqlitePaymentRepository';
import { SqliteSeatRepository } from './repositories/sqliteSeatRepository';
import { SqliteTicketRepository } from './repositories/sqliteTicketRepository';
import { SqliteUserRepository } from './repositories/sqliteUserRepository';
import { createAdminRouter } from './routes/adminRoutes';
import { createAuthRouter } from './routes/authRoutes';
import { createBookingRouter } from './routes/bookingRoutes';
import { createEventRouter } from './routes/eventRoutes';
import { createPaymentRouter } from './routes/paymentRoutes';
import { createTicketRouter } from './routes/ticketRoutes';
import { AuthService } from './services/authService';
import { BookingService } from './services/bookingService';
import { EventService } from './services/eventService';
import { PaymentService } from './services/paymentService';
import { TicketService } from './services/ticketService';

export interface CreateAppOptions {
  dbPath: string;
  jwtSecret: string;
  corsOrigin?: string;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  razorpayWebhookSecret?: string;
  skipSeed?: boolean;
}

export interface AppContext {
  app: Express;
  db: SqliteDatabase;
  userRepository: IUserRepository;
  eventRepository: IEventRepository;
  seatRepository: ISeatRepository;
  bookingRepository: IBookingRepository;
  paymentRepository: IPaymentRepository;
  ticketRepository: ITicketRepository;
  authService: AuthService;
  eventService: EventService;
  bookingService: BookingService;
  paymentService: PaymentService;
  ticketService: TicketService;
  close: () => void;
}

export function createApp(options: CreateAppOptions): AppContext {
  const db = initializeDatabase(options.dbPath);

  const userRepository = new SqliteUserRepository(db);
  const eventRepository = new SqliteEventRepository(db);
  const seatRepository = new SqliteSeatRepository(db);
  const bookingRepository = new SqliteBookingRepository(db);
  const paymentRepository = new SqlitePaymentRepository(db);
  const ticketRepository = new SqliteTicketRepository(db);

  if (!options.skipSeed) {
    seedDatabase(userRepository, eventRepository);
  }

  const authService = new AuthService(userRepository, options.jwtSecret);
  const eventService = new EventService(
    db,
    eventRepository,
    seatRepository,
    bookingRepository
  );
  const bookingService = new BookingService(
    db,
    eventRepository,
    bookingRepository,
    seatRepository,
    ticketRepository
  );
  const ticketService = new TicketService(
    db,
    ticketRepository,
    bookingRepository,
    eventRepository,
    seatRepository
  );
  const paymentService = new PaymentService(
    db,
    bookingRepository,
    paymentRepository,
    seatRepository,
    eventRepository,
    ticketService,
    options.razorpayKeyId || 'rzp_test_eventpulse_demo',
    options.razorpayKeySecret || 'rzp_test_secret_eventpulse',
    options.razorpayWebhookSecret || 'rzp_webhook_secret_eventpulse'
  );

  const authenticate = createAuthMiddleware(authService);

  const app = express();
  app.use(
    cors({
      origin: options.corsOrigin || '*',
      credentials: true
    })
  );
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      }
    })
  );

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/auth', createAuthRouter(authService, userRepository, authenticate));
  app.use(
    '/api/events',
    createEventRouter(eventService, bookingService, authenticate, ticketService)
  );
  app.use('/api/bookings', createBookingRouter(bookingService, authenticate));
  app.use('/api/payments', createPaymentRouter(paymentService, authenticate));
  app.use('/api/tickets', createTicketRouter(ticketService, authenticate));
  app.use('/api/admin', createAdminRouter(bookingService, authenticate));

  app.use(errorHandler);

  return {
    app,
    db,
    userRepository,
    eventRepository,
    seatRepository,
    bookingRepository,
    paymentRepository,
    ticketRepository,
    authService,
    eventService,
    bookingService,
    paymentService,
    ticketService,
    close: () => db.close()
  };
}
