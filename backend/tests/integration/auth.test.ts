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
});

