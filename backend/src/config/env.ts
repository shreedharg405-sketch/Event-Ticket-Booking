import 'dotenv/config';
import path from 'node:path';

export interface AppConfig {
  port: number;
  jwtSecret: string;
  dbPath: string;
  corsOrigin: string;
}

export function getConfig(): AppConfig {
  return {
    port: Number(process.env.PORT) || 5000,
    jwtSecret: process.env.JWT_SECRET || 'dev-event-tb-secret-change-me',
    dbPath: process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'events.db'),
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173'
  };
}

