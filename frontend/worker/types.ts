export interface WorkerEnv {
  ASSETS?: Fetcher;
  DB: D1Database;
  APP_ENV?: string;
  JWT_SECRET?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  QR_SIGNING_SECRET?: string;
  RAZORPAY_USE_LIVE_API?: string;
}

export type UserRole = 'user' | 'admin' | 'validator';
export type SeatStatus = 'AVAILABLE' | 'HELD' | 'BOOKED';
export type SeatTier = 'VIP' | 'Gold' | 'Standard';
export type TicketPassMode = 'individual' | 'group';

export interface AuthPayload {
  userId: number;
  email: string;
  role: UserRole;
  exp: number;
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(400, message);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(401, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action') {
    super(403, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(404, message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, message);
  }
}

