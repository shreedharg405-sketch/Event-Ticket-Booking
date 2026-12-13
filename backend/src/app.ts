import cors from 'cors';
import express, { type Express } from 'express';
import { initializeDatabase, type SqliteDatabase } from './db/database';
import { seedDatabase } from './db/seed';
import { createAuthMiddleware } from './middleware/authMiddleware';
import { correlationMiddleware } from './middleware/correlationMiddleware';
import { errorHandler } from './middleware/errorHandler';
import { createIdempotencyMiddleware } from './middleware/idempotencyMiddleware';
import type {
  IBookingRepository,
  IEventRepository,
  IIdempotencyRepository,
  IPaymentRepository,
  ISeatRepository,
  ITicketRepository,
  IUserRepository,
  IWebhookEventRepository
} from './repositories/interfaces';
import { SqliteBookingRepository } from './repositories/sqliteBookingRepository';
import { SqliteEventRepository } from './repositories/sqliteEventRepository';
import { SqliteIdempotencyRepository } from './repositories/sqliteIdempotencyRepository';
import { SqlitePasswordResetRepository } from './repositories/sqlitePasswordResetRepository';
import { SqlitePaymentRepository } from './repositories/sqlitePaymentRepository';
import { SqliteSeatRepository } from './repositories/sqliteSeatRepository';
import { SqliteTicketRepository } from './repositories/sqliteTicketRepository';
import { SqliteUserRepository } from './repositories/sqliteUserRepository';
import { SqliteWebhookEventRepository } from './repositories/sqliteWebhookEventRepository';
import { createAdminRouter } from './routes/adminRoutes';
import { createAuthRouter } from './routes/authRoutes';
import { createBookingRouter } from './routes/bookingRoutes';
import { createEventRouter } from './routes/eventRoutes';
import { createGateRouter } from './routes/gateRoutes';
import {
  createPaymentRouter,
  createRazorpayWebhookHandler
} from './routes/paymentRoutes';
import { createTicketRouter } from './routes/ticketRoutes';
import { AuthService } from './services/authService';
import { BookingService } from './services/bookingService';
import { EmailService } from './services/emailService';
import { EventService } from './services/eventService';
import { GateValidatorService } from './services/gateValidatorService';
import { IdempotencyService } from './services/idempotencyService';
import { PaymentService } from './services/paymentService';
import { PaymentWebhookService } from './services/paymentWebhookService';
import { RecoveryService } from './services/recoveryService';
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
  idempotencyRepository: IIdempotencyRepository;
  webhookEventRepository: IWebhookEventRepository;
  authService: AuthService;
  eventService: EventService;
  bookingService: BookingService;
  paymentService: PaymentService;
  paymentWebhookService: PaymentWebhookService;
  ticketService: TicketService;
  gateValidatorService: GateValidatorService;
  idempotencyService: IdempotencyService;
  recoveryService: RecoveryService;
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
  const idempotencyRepository = new SqliteIdempotencyRepository(db);
  const webhookEventRepository = new SqliteWebhookEventRepository(db);
  const passwordResetRepository = new SqlitePasswordResetRepository(db);
  const emailService = new EmailService();

  if (!options.skipSeed) {
    seedDatabase(userRepository, eventRepository);
  }

  const authService = new AuthService(
    userRepository,
    options.jwtSecret,
    passwordResetRepository,
    emailService
  );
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
    seatRepository,
    options.jwtSecret
  );
  const gateValidatorService = new GateValidatorService(
    db,
    ticketRepository,
    ticketService
  );
  const webhookSecret = options.razorpayWebhookSecret || 'rzp_webhook_secret_eventpulse';
  const paymentService = new PaymentService(
    db,
    bookingRepository,
    paymentRepository,
    seatRepository,
    eventRepository,
    ticketService,
    options.razorpayKeyId || 'rzp_test_eventpulse_demo',
    options.razorpayKeySecret || 'rzp_test_secret_eventpulse',
    webhookSecret
  );
  const idempotencyService = new IdempotencyService(idempotencyRepository);
  const paymentWebhookService = new PaymentWebhookService(
    webhookEventRepository,
    paymentService,
    webhookSecret
  );
  const recoveryService = new RecoveryService(
    db,
    idempotencyRepository,
    seatRepository,
    ticketService
  );

  // Recover any stale in-flight records left behind by an unclean process exit
  recoveryService.recoverStaleProcessingKeys();

  const authenticate = createAuthMiddleware(authService);
  const idempotencyMiddleware = createIdempotencyMiddleware(idempotencyService);

  const allowedOrigins = (options.corsOrigin || '*')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const app = express();
  app.use(correlationMiddleware);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        const wildcardMatch = allowedOrigins.some((pattern) => {
          if (!pattern.startsWith('*.')) return false;
          const suffix = pattern.slice(1); // e.g. ".pages.dev"
          try {
            return new URL(origin).hostname.endsWith(suffix);
          } catch {
            return false;
          }
        });
        if (wildcardMatch) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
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
    try {
      db.prepare('SELECT 1').get();
      res.status(200).json({ status: 'ok', database: 'ok' });
    } catch {
      res.status(503).json({ status: 'error', database: 'unreachable' });
    }
  });

  app.post(
    '/api/webhooks/razorpay',
    createRazorpayWebhookHandler(paymentService, paymentWebhookService)
  );

  app.use(
    '/api/auth',
    createAuthRouter(authService, userRepository, authenticate, idempotencyMiddleware)
  );
  app.use(
    '/api/events',
    createEventRouter(
      eventService,
      bookingService,
      authenticate,
      ticketService,
      idempotencyMiddleware
    )
  );
  app.use(
    '/api/bookings',
    createBookingRouter(bookingService, authenticate, idempotencyMiddleware)
  );
  app.use(
    '/api/payments',
    createPaymentRouter(
      paymentService,
      authenticate,
      idempotencyMiddleware,
      paymentWebhookService
    )
  );
  app.use('/api/tickets', createTicketRouter(ticketService, authenticate));
  app.use(
    '/api/gate',
    createGateRouter(gateValidatorService, authenticate, idempotencyMiddleware)
  );
  app.use('/api/admin', createAdminRouter(bookingService, authenticate, authService));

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
    idempotencyRepository,
    webhookEventRepository,
    authService,
    eventService,
    bookingService,
    paymentService,
    paymentWebhookService,
    ticketService,
    gateValidatorService,
    idempotencyService,
    recoveryService,
    close: () => db.close()
  };
}
