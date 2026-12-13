import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createTestContext, type TestContext } from '../helpers/testApp';

describe('Auth API (Integration)', () => {
  let ctx: TestContext;

  beforeEach(() => {
    ctx = createTestContext();
  });

  afterEach(() => {
    ctx.cleanup();
  });

  describe('POST /api/auth/register', () => {
    it('registers a new user and returns a JWT token', async () => {
      const res = await request(ctx.app)
        .post('/api/auth/register')
        .send({
          name: 'Jane Doe',
          email: 'jane@example.com',
          password: 'Password123!'
        });

      expect(res.status).toBe(201);
      expect(res.body.token).toBeTypeOf('string');
      expect(res.body.user).toMatchObject({
        name: 'Jane Doe',
        email: 'jane@example.com',
        role: 'user'
      });
      expect(res.body.user.passwordHash).toBeUndefined();
    });

    it('rejects duplicate email registration with 409', async () => {
      await request(ctx.app).post('/api/auth/register').send({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'Password123!'
      });

      const res = await request(ctx.app).post('/api/auth/register').send({
        name: 'Jane Two',
        email: 'jane@example.com',
        password: 'Password123!'
      });

      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/already/i);
    });

    it('rejects invalid input with 400', async () => {
      const res = await request(ctx.app).post('/api/auth/register').send({
        name: '',
        email: 'bad-email',
        password: '123'
      });

      expect(res.status).toBe(400);
      expect(res.body.error).toBeDefined();
    });
  });

  describe('POST /api/auth/login', () => {
    it('logs in an existing user with valid credentials', async () => {
      await request(ctx.app).post('/api/auth/register').send({
        name: 'Mark Lee',
        email: 'mark@example.com',
        password: 'SecretPass99'
      });

      const res = await request(ctx.app).post('/api/auth/login').send({
        email: 'mark@example.com',
        password: 'SecretPass99'
      });

      expect(res.status).toBe(200);
      expect(res.body.token).toBeTypeOf('string');
      expect(res.body.user.email).toBe('mark@example.com');
    });

    it('rejects wrong password with 401', async () => {
      await request(ctx.app).post('/api/auth/register').send({
        name: 'Mark Lee',
        email: 'mark@example.com',
        password: 'SecretPass99'
      });

      const res = await request(ctx.app).post('/api/auth/login').send({
        email: 'mark@example.com',
        password: 'WrongPassword'
      });

      expect(res.status).toBe(401);
    });
  });

  describe('Admin Validator User Management (/api/admin/validators)', () => {
    it('allows Admin to create, list, log in as, and delete a validator user while blocking non-admins', async () => {
      const adminToken = ctx.createAdminToken().token;
      const customerReg = await request(ctx.app).post('/api/auth/register').send({
        name: 'Normal User',
        email: 'user@example.com',
        password: 'Password123'
      });

      const forbiddenRes = await request(ctx.app)
        .post('/api/admin/validators')
        .set('Authorization', `Bearer ${customerReg.body.token}`)
        .send({
          name: 'Blocked Staff',
          email: 'blocked@example.com',
          password: 'Password123'
        });
      expect(forbiddenRes.status).toBe(403);

      const createRes = await request(ctx.app)
        .post('/api/admin/validators')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Gate Staff South',
          email: 'gate.south@eventtb.com',
          password: 'GatePass123'
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.validator.role).toBe('validator');
      expect(createRes.body.validator.email).toBe('gate.south@eventtb.com');
      expect(createRes.body.validator.passwordHash).toBeUndefined();

      const loginRes = await request(ctx.app).post('/api/auth/login').send({
        email: 'gate.south@eventtb.com',
        password: 'GatePass123'
      });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.user.role).toBe('validator');

      const listRes = await request(ctx.app)
        .get('/api/admin/validators')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.validators).toHaveLength(1);

      const delRes = await request(ctx.app)
        .delete(`/api/admin/validators/${createRes.body.validator.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delRes.status).toBe(200);

      const listAfter = await request(ctx.app)
        .get('/api/admin/validators')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listAfter.body.validators).toHaveLength(0);
    });
  });

  describe('Forgot Password & Email Code Reset (/api/auth/forgot-password & /reset-password)', () => {
    it('sends a 6-digit verification code in sandbox mode, verifies it once, and updates the password', async () => {
      await request(ctx.app).post('/api/auth/register').send({
        name: 'Reset User',
        email: 'reset@example.com',
        password: 'OldPassword123'
      });

      const unknownRes = await request(ctx.app)
        .post('/api/auth/forgot-password')
        .send({ email: 'missing@example.com' });
      expect(unknownRes.status).toBe(200);
      expect(unknownRes.body.devCode).toBeUndefined();

      const forgotRes = await request(ctx.app)
        .post('/api/auth/forgot-password')
        .send({ email: 'reset@example.com' });
      expect(forgotRes.status).toBe(200);
      expect(forgotRes.body.deliveryMode).toBe('sandbox');
      expect(forgotRes.body.devCode).toMatch(/^\d{6}$/);

      // Wrong code fails
      const wrongCodeRes = await request(ctx.app)
        .post('/api/auth/reset-password')
        .send({
          email: 'reset@example.com',
          code: '000000',
          newPassword: 'NewPassword456'
        });
      expect(wrongCodeRes.status).toBe(400);

      // Valid code succeeds
      const resetRes = await request(ctx.app)
        .post('/api/auth/reset-password')
        .send({
          email: 'reset@example.com',
          code: forgotRes.body.devCode,
          newPassword: 'NewPassword456'
        });
      expect(resetRes.status).toBe(200);

      // Reusing same code fails
      const reuseRes = await request(ctx.app)
        .post('/api/auth/reset-password')
        .send({
          email: 'reset@example.com',
          code: forgotRes.body.devCode,
          newPassword: 'AnotherPassword789'
        });
      expect(reuseRes.status).toBe(400);

      // Old password fails, new password succeeds
      const oldLogin = await request(ctx.app).post('/api/auth/login').send({
        email: 'reset@example.com',
        password: 'OldPassword123'
      });
      expect(oldLogin.status).toBe(401);

      const newLogin = await request(ctx.app).post('/api/auth/login').send({
        email: 'reset@example.com',
        password: 'NewPassword456'
      });
      expect(newLogin.status).toBe(200);
    });
  });
});

