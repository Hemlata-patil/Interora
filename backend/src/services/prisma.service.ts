import { Prisma, PrismaClient } from '@prisma/client';
import { env } from '../config/env';

// ─────────────────────────────────────────────────────────────────────────────
// Prisma client singleton.
//
// In development, ts-node-dev restarts the module system on every file save,
// which would create a new PrismaClient on each restart and exhaust the DB
// connection pool.  We cache the instance on `globalThis` to prevent that.
//
// In production, the module is loaded once per process — no caching needed.
// ─────────────────────────────────────────────────────────────────────────────

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: env.DATABASE_URL,
      },
    },
    log: env.isDevelopment ? ['error', 'warn'] : ['error'],
  });

if (env.isDevelopment) {
  globalForPrisma.prisma = prisma;
}

/**
 * Checks whether an error indicates a database connectivity / server failure
 * (e.g. Neon waking up, connection timeout, server unreachable).
 */
export function isDatabaseConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;

  if (err instanceof Prisma.PrismaClientInitializationError) {
    return true;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    // P1001: Can't reach database server
    // P1002: The database server was reached but timed out
    // P1008: Operations timed out
    // P1017: Server has closed the connection
    return ['P1001', 'P1002', 'P1008', 'P1017'].includes(err.code);
  }

  const message = String((err as any).message || '');
  if (
    message.includes("Can't reach database server") ||
    message.includes('Connection terminated unexpectedly') ||
    message.includes('connection timed out') ||
    (err as any).code === 'ECONNREFUSED' ||
    (err as any).code === 'ETIMEDOUT'
  ) {
    return true;
  }

  return false;
}

/**
 * Automatically retries database operations when encountering transient connectivity
 * or cold-start timeouts (e.g. Neon serverless compute resume).
 */
export async function withDbRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 2,
  delayMs = 1500
): Promise<T> {
  let lastError: any;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (err: any) {
      lastError = err;
      if (isDatabaseConnectionError(err) && attempt < maxRetries) {
        console.warn(
          `[Prisma] Database connection retry ${attempt}/${maxRetries} after error (${err.code || 'timeout'}). Retrying...`
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export default prisma;
