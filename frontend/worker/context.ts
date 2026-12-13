import type { Context, Next } from 'hono';
import { verifyJwt } from './crypto';
import { ensureSeeded } from './dbHelpers';
import { AppError, ForbiddenError, UnauthorizedError, type AuthPayload, type WorkerEnv } from './types';

export interface AppVariables {
  auth?: AuthPayload;
  requestId: string;
}

export type WorkerContext = Context<{ Bindings: WorkerEnv; Variables: AppVariables }>;

export function getJwtSecret(env: WorkerEnv): string {
  if (env.JWT_SECRET) return env.JWT_SECRET;
  if (env.APP_ENV === 'production') {
    throw new Error('Missing JWT_SECRET in production environment');
  }
  return 'dev-event-tb-secret-change-me';
}

export function getQrSigningSecret(env: WorkerEnv): string {
  return env.QR_SIGNING_SECRET || getJwtSecret(env);
}

export function getRazorpayConfig(env: WorkerEnv) {
  return {
    keyId: env.RAZORPAY_KEY_ID || 'rzp_test_eventpulse_demo',
    keySecret: env.RAZORPAY_KEY_SECRET || 'rzp_test_secret_eventpulse',
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET || 'rzp_webhook_secret_eventpulse'
  };
}

export async function seedMiddleware(c: WorkerContext, next: Next) {
  await ensureSeeded(c.env.DB);
  await next();
}

export async function requireAuth(c: WorkerContext, next: Next) {
  const header = c.req.header('authorization') || '';
  if (!header.startsWith('Bearer ')) {
    throw new UnauthorizedError('Missing or invalid Authorization header');
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = await verifyJwt(token, getJwtSecret(c.env));
  if (!payload) {
    throw new UnauthorizedError('Invalid or expired authentication token');
  }
  c.set('auth', payload);
  await next();
}

export async function requireAdmin(c: WorkerContext, next: Next) {
  const auth = c.get('auth');
  if (!auth || auth.role !== 'admin') {
    throw new ForbiddenError('Admin privileges are required for this action');
  }
  await next();
}

export async function requireValidatorOrAdmin(c: WorkerContext, next: Next) {
  const auth = c.get('auth');
  if (!auth || (auth.role !== 'admin' && auth.role !== 'validator')) {
    throw new ForbiddenError('Validator or Admin privileges are required for gate validation');
  }
  await next();
}

export function handleWorkerError(err: unknown, c: WorkerContext): Response {
  const requestId = c.get('requestId');
  if (err instanceof AppError) {
    return c.json({ error: err.message, requestId }, err.statusCode as 400);
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error(JSON.stringify({ level: 'error', requestId, error: message }));
  return c.json({ error: message, requestId }, 500);
}

