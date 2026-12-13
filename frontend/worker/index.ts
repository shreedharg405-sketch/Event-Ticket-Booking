import { Hono } from 'hono';
import { handleWorkerError, seedMiddleware, type AppVariables } from './context';
import { createAuthRoutes } from './routes/auth';
import { createBookingRoutes, createPaymentRoutes } from './routes/bookingsAndPayments';
import { createEventRoutes } from './routes/events';
import {
  createAdminRoutes,
  createGateRoutes,
  createTicketRoutes
} from './routes/ticketsGateAdmin';
import type { WorkerEnv } from './types';

const app = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();

app.onError(handleWorkerError);

app.use('/api/*', async (c, next) => {
  const requestId = c.req.header('x-request-id') || crypto.randomUUID();
  c.set('requestId', requestId);
  c.header('X-Request-Id', requestId);
  await next();
});

app.get('/api/health', async (c) => {
  try {
    await c.env.DB.prepare('SELECT 1').first();
    return c.json({ status: 'ok', database: 'ok', runtime: 'cloudflare-workers-d1' }, 200);
  } catch {
    return c.json({ status: 'error', database: 'unreachable' }, 503);
  }
});

app.use('/api/*', seedMiddleware);
app.route('/api/auth', createAuthRoutes());
app.route('/api/events', createEventRoutes());
app.route('/api/bookings', createBookingRoutes());
app.route('/api/payments', createPaymentRoutes());
app.route('/api/tickets', createTicketRoutes());
app.route('/api/gate', createGateRoutes());
app.route('/api/admin', createAdminRoutes());

app.all('/api/*', (c) => c.json({ error: 'API endpoint not found' }, 404));

export { app as apiApp };

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname === '/api') {
      return app.fetch(request, env, ctx);
    }
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not found', { status: 404 });
  }
};
