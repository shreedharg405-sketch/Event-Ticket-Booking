export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogContext {
  correlationId?: string;
  idempotencyKey?: string;
  userId?: number | string;
  operation?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  bookingId?: number;
  eventId?: number;
  paymentId?: string;
  webhookEventId?: string;
  [key: string]: unknown;
}

function shouldEmitLog(level: LogLevel): boolean {
  if (process.env.NODE_ENV === 'test' && process.env.LOG_IN_TESTS !== 'true') {
    return false;
  }
  if (level === 'debug' && process.env.LOG_LEVEL !== 'debug') {
    return process.env.NODE_ENV !== 'production';
  }
  return true;
}

function writeLog(level: LogLevel, message: string, context: LogContext = {}): void {
  if (!shouldEmitLog(level)) {
    return;
  }

  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...context
  };

  const serialized = JSON.stringify(entry);
  if (level === 'error') {
    console.error(serialized);
  } else if (level === 'warn') {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}

export const logger = {
  debug(message: string, context?: LogContext): void {
    writeLog('debug', message, context);
  },
  info(message: string, context?: LogContext): void {
    writeLog('info', message, context);
  },
  warn(message: string, context?: LogContext): void {
    writeLog('warn', message, context);
  },
  error(message: string, context?: LogContext): void {
    writeLog('error', message, context);
  }
};

