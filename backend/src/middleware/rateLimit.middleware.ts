import { Request, Response, NextFunction } from 'express';
import { createAuditLog } from '../services/auditLog.service';
import type { ApiError } from '../types';

// ─────────────────────────────────────────────────────────────────────────────
// In-memory rate limiting & security-audit deduplication.
//
// NOTE: This zero-dependency in-memory store is intended for initial
// single-instance deployment only. Multi-instance production deployments must
// replace this store with a shared distributed store (e.g., Redis).
// ─────────────────────────────────────────────────────────────────────────────

interface RateLimitBucket {
  count: number;
  resetAt: number;
  rateLimitAudited: boolean;
}

const DEFAULT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_MAX_IP_ATTEMPTS = 20;
const MAX_BUCKETS = 10_000;

const loginBuckets = new Map<string, RateLimitBucket>();
const securityEventCooldowns = new Map<string, number>();

function pruneMap<V>(
  map: Map<string, V>,
  isExpired: (value: V, now: number) => boolean,
  now: number
): void {
  if (map.size < MAX_BUCKETS) return;
  for (const [key, value] of map.entries()) {
    if (isExpired(value, now)) {
      map.delete(key);
    }
  }
  // Bound worst-case memory if > MAX_BUCKETS active non-expired keys arrive in one window
  while (map.size >= MAX_BUCKETS) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export function extractClientIp(req: Request): string {
  const raw = req.ip || req.socket?.remoteAddress || 'unknown';
  const normalized = String(raw).trim().replace(/^::ffff:/i, '');
  return normalized.slice(0, 45) || 'unknown';
}

export function extractNormalizedEmail(body: unknown): string {
  if (!body || typeof body !== 'object') return 'unknown';
  const email = (body as Record<string, unknown>).email;
  if (typeof email !== 'string') return 'unknown';
  const normalized = email.trim().toLowerCase().slice(0, 254);
  return normalized || 'unknown';
}

export interface LoginRateLimiterOptions {
  windowMs?: number;
  maxAttempts?: number;
  maxIpAttempts?: number;
  auditWriter?: typeof createAuditLog;
}

/**
 * Creates a login rate limiter keyed by BOTH:
 *   1) IP + normalized email (default: 5 attempts / 15 min)
 *   2) IP alone (default: 20 attempts / 15 min, mitigating email-variation/subaddressing bypasses)
 *
 * Executes BEFORE DB profile lookups or failed-login audit writes.
 * Inserts at most one SUPER_ADMIN_LOGIN_RATE_LIMITED audit event per blocked key/window.
 */
export function createSuperAdminLoginRateLimiter(options: LoginRateLimiterOptions = {}) {
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const maxIpAttempts = options.maxIpAttempts ?? DEFAULT_MAX_IP_ATTEMPTS;
  const writeAudit = options.auditWriter ?? createAuditLog;

  function getOrCreateBucket(key: string, now: number): RateLimitBucket {
    let bucket = loginBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = {
        count: 0,
        resetAt: now + windowMs,
        rateLimitAudited: false,
      };
      loginBuckets.set(key, bucket);
    }
    return bucket;
  }

  return async function superAdminLoginRateLimiter(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const now = Date.now();
    pruneMap(loginBuckets, (b, t) => b.resetAt <= t, now);

    const ip = extractClientIp(req);
    const attemptedEmail = extractNormalizedEmail(req.body);
    const pairKey = `sa_login:${ip}:${attemptedEmail}`;
    const ipKey = `sa_login_ip:${ip}`;

    const pairBucket = getOrCreateBucket(pairKey, now);
    const ipBucket = getOrCreateBucket(ipKey, now);

    pairBucket.count += 1;
    ipBucket.count += 1;

    const exceededPair = pairBucket.count > maxAttempts;
    const exceededIp = ipBucket.count > maxIpAttempts;

    if (exceededPair || exceededIp) {
      const limitingBucket = exceededPair ? pairBucket : ipBucket;
      const retryAfterSec = Math.max(1, Math.ceil((limitingBucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));

      if (!limitingBucket.rateLimitAudited) {
        limitingBucket.rateLimitAudited = true;
        try {
          await writeAudit({
            actorId: null,
            actorRole: null,
            action: 'SUPER_ADMIN_LOGIN_RATE_LIMITED',
            entityType: 'auth',
            entityId: null,
            details: {
              authBoundary: 'super_admin',
              reason: exceededPair ? 'RATE_LIMIT_EXCEEDED' : 'IP_RATE_LIMIT_EXCEEDED',
              attemptedEmail,
              maxAttempts: exceededPair ? maxAttempts : maxIpAttempts,
              windowMs,
            },
            ipAddress: ip,
          });
        } catch (err) {
          console.error('[super-admin-rate-limit] Failed to write rate-limit audit log:', err);
        }
      }

      const body: ApiError = {
        success: false,
        message: 'Too many login attempts. Please try again later.',
      };
      res.status(429).json(body);
      return;
    }

    next();
  };
}

export const superAdminLoginRateLimiter = createSuperAdminLoginRateLimiter();

/**
 * Deduplicates repeated security audit writes (such as regular-login attempts
 * against a Super Admin account) so brute-force floods cannot amplify AuditLog writes.
 */
export function shouldLogThrottledSecurityEvent(
  key: string,
  windowMs: number = DEFAULT_WINDOW_MS
): boolean {
  const now = Date.now();
  pruneMap(securityEventCooldowns, (resetAt, t) => resetAt <= t, now);

  const resetAt = securityEventCooldowns.get(key);
  if (resetAt !== undefined && resetAt > now) {
    return false;
  }

  securityEventCooldowns.set(key, now + windowMs);
  return true;
}

/** Test utility to reset in-memory rate limit and cooldown state between test cases. */
export function resetRateLimitState(): void {
  loginBuckets.clear();
  securityEventCooldowns.clear();
}
