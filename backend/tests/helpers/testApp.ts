import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createApp, type AppContext } from '../../src/app';

export interface TestContext extends AppContext {
  cleanup: () => void;
  razorpaySecret: string;
  razorpayWebhookSecret: string;
  createAdminToken: (email?: string) => { userId: number; token: string };
}

export function createTestContext(): TestContext {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'event-tb-test-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const jwtSecret = 'test-jwt-secret-key';
  const razorpaySecret = 'test-razorpay-secret';
  const razorpayWebhookSecret = 'test-razorpay-webhook-secret';

  const ctx = createApp({
    dbPath,
    jwtSecret,
    razorpayKeyId: 'rzp_test_evently_demo',
    razorpayKeySecret: razorpaySecret,
    razorpayWebhookSecret,
    skipSeed: true
  });

  const createAdminToken = (email = 'admin@test.com') => {
    const existing = ctx.userRepository.findByEmail(email);
    if (existing) {
      const token = jwt.sign(
        { userId: existing.id, email: existing.email, role: existing.role },
        jwtSecret,
        { expiresIn: '1h' }
      );
      return { userId: existing.id, token };
    }

    const passwordHash = bcrypt.hashSync('AdminPass123!', 8);
    const admin = ctx.userRepository.create({
      name: 'Test Admin',
      email,
      passwordHash,
      role: 'admin'
    });

    const token = jwt.sign(
      { userId: admin.id, email: admin.email, role: admin.role },
      jwtSecret,
      { expiresIn: '1h' }
    );

    return { userId: admin.id, token };
  };

  const cleanup = () => {
    ctx.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  return {
    ...ctx,
    razorpaySecret,
    razorpayWebhookSecret,
    cleanup,
    createAdminToken
  };
}

