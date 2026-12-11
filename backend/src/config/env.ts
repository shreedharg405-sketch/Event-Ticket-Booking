import 'dotenv/config';
import path from 'node:path';

export interface AppConfig {
  port: number;
  jwtSecret: string;
  dbPath: string;
  corsOrigin: string;
  razorpayKeyId: string;
  razorpayKeySecret: string;
  razorpayWebhookSecret: string;
}

export function getConfig(): AppConfig {
  return {
    port: Number(process.env.PORT) || 5000,
    jwtSecret: process.env.JWT_SECRET || 'dev-event-tb-secret-change-me',
    dbPath: process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'events.db'),
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_eventpulse_demo',
    razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || 'rzp_test_secret_eventpulse',
    razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || 'rzp_webhook_secret_eventpulse'
  };
}
