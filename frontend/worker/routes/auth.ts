import { Hono } from 'hono';
import { getJwtSecret, requireAuth, type AppVariables } from '../context';
import {
  hashPassword,
  randomSixDigitCode,
  safeHexEqual,
  sha256Hex,
  signJwt,
  verifyPassword
} from '../crypto';
import { mapUserRow } from '../dbHelpers';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
  type WorkerEnv
} from '../types';
import { validateEmail, validateNonEmptyString, validatePassword } from '../validators';

export function createAuthRoutes() {
  const router = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();

  router.post('/register', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const name = validateNonEmptyString(body.name, 'name');
    const email = validateEmail(body.email);
    const password = validatePassword(body.password);

    const existing = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?')
      .bind(email)
      .first();
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await hashPassword(password);
    const now = new Date().toISOString();
    const res = await c.env.DB.prepare(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)`
    )
      .bind(name, email, passwordHash, now)
      .run();

    const row = await c.env.DB.prepare(
      'SELECT id, name, email, role, created_at FROM users WHERE id = ?'
    )
      .bind(Number(res.meta.last_row_id))
      .first<Record<string, unknown>>();
    if (!row) throw new Error('Failed to create user');

    const user = mapUserRow(row);
    const token = await signJwt(
      { userId: user.id, email: user.email, role: user.role },
      getJwtSecret(c.env)
    );
    return c.json({ token, user }, 201);
  });

  router.post('/login', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const email = validateEmail(body.email);
    const password = validateNonEmptyString(body.password, 'password');

    const row = await c.env.DB.prepare(
      'SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = ?'
    )
      .bind(email)
      .first<Record<string, unknown>>();

    if (!row || !(await verifyPassword(password, String(row.password_hash)))) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const user = mapUserRow(row);
    const token = await signJwt(
      { userId: user.id, email: user.email, role: user.role },
      getJwtSecret(c.env)
    );
    return c.json({ token, user }, 200);
  });

  router.post('/forgot-password', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const email = validateEmail(body.email);
    const message =
      'If an account exists for this email, a 6-digit verification code has been sent.';

    const user = await c.env.DB.prepare('SELECT id, name, email FROM users WHERE email = ?')
      .bind(email)
      .first<{ id: number; name: string; email: string }>();
    if (!user) {
      return c.json({ message }, 200);
    }

    const code = randomSixDigitCode();
    const codeHash = await sha256Hex(code);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE password_reset_codes SET used_at = ? WHERE user_id = ? AND used_at IS NULL`
      ).bind(now, user.id),
      c.env.DB.prepare(
        `INSERT INTO password_reset_codes (user_id, email, code_hash, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).bind(user.id, user.email, codeHash, expiresAt, now)
    ]);

    return c.json(
      {
        message,
        deliveryMode: 'sandbox' as const,
        devCode: code
      },
      200
    );
  });

  router.post('/reset-password', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const email = validateEmail(body.email);
    const rawCode = validateNonEmptyString(body.code, 'code');
    const newPassword = validatePassword(body.newPassword);

    if (!/^\d{6}$/.test(rawCode)) {
      throw new ValidationError('Verification code must be a 6-digit number');
    }

    const record = await c.env.DB.prepare(
      `SELECT id, user_id, code_hash, expires_at, used_at, attempts
       FROM password_reset_codes
       WHERE email = ? AND used_at IS NULL
       ORDER BY id DESC LIMIT 1`
    )
      .bind(email)
      .first<{
        id: number;
        user_id: number;
        code_hash: string;
        expires_at: string;
        used_at: string | null;
        attempts: number;
      }>();

    if (!record || record.used_at !== null) {
      throw new ValidationError('Invalid or expired verification code');
    }

    const now = new Date().toISOString();
    if (Date.now() > Date.parse(record.expires_at)) {
      await c.env.DB.prepare('UPDATE password_reset_codes SET used_at = ? WHERE id = ?')
        .bind(now, record.id)
        .run();
      throw new ValidationError('Verification code has expired; please request a new one');
    }

    if (record.attempts >= 5) {
      await c.env.DB.prepare('UPDATE password_reset_codes SET used_at = ? WHERE id = ?')
        .bind(now, record.id)
        .run();
      throw new ValidationError('Too many failed attempts; please request a new code');
    }

    const providedHash = await sha256Hex(rawCode);
    if (!safeHexEqual(providedHash, record.code_hash)) {
      await c.env.DB.prepare(
        'UPDATE password_reset_codes SET attempts = attempts + 1 WHERE id = ?'
      )
        .bind(record.id)
        .run();
      throw new ValidationError('Invalid or expired verification code');
    }

    const passwordHash = await hashPassword(newPassword);
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(
        passwordHash,
        record.user_id
      ),
      c.env.DB.prepare('UPDATE password_reset_codes SET used_at = ? WHERE id = ?').bind(
        now,
        record.id
      )
    ]);

    return c.json(
      { message: 'Password reset successful. You can now sign in with your new password.' },
      200
    );
  });

  router.get('/me', requireAuth, async (c) => {
    const auth = c.get('auth')!;
    const row = await c.env.DB.prepare(
      'SELECT id, name, email, role, created_at FROM users WHERE id = ?'
    )
      .bind(auth.userId)
      .first<Record<string, unknown>>();
    if (!row) {
      throw new NotFoundError('User not found');
    }
    return c.json({ user: mapUserRow(row) }, 200);
  });

  return router;
}

