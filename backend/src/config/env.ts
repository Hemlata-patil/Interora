import dotenv from 'dotenv';
import path from 'path';

// Load .env from the backend/ root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// ─────────────────────────────────────────────────────────────────────────────
// Validated environment configuration.
// All variables are read once at startup and exported as typed constants.
// Add any new env var here — never read process.env outside this file.
// ─────────────────────────────────────────────────────────────────────────────

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`[env] Missing required environment variable: ${key}`);
  }
  return value;
}

function optionalEnv(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

function normalizeDatabaseUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    // Neon serverless Postgres auto-suspends on inactivity; connect_timeout gives it time to wake up
    if (!url.searchParams.has('connect_timeout')) {
      url.searchParams.set('connect_timeout', '15');
    }
    if (!url.searchParams.has('pool_timeout')) {
      url.searchParams.set('pool_timeout', '15');
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}

export const env = {
  /** PostgreSQL connection string for the new traditional backend DB */
  DATABASE_URL: normalizeDatabaseUrl(requireEnv('DATABASE_URL')),

  /** Express server port */
  PORT: parseInt(optionalEnv('PORT', '3001'), 10),
  /** Groq API key for AI services */
  GROQ_API_KEY: requireEnv('GROQ_API_KEY'),
  /** Groq model name */
  GROQ_MODEL: optionalEnv('GROQ_MODEL', 'openai/gpt-oss-120b'),

  /** Runtime environment */
  NODE_ENV: optionalEnv('NODE_ENV', 'development'),

  /** URL of the Vite frontend (used for CORS origin) */
  FRONTEND_URL: optionalEnv('FRONTEND_URL', 'http://localhost:5173'),

  /** JWT signing secret — must be at least 64 characters in production */
  JWT_SECRET: requireEnv('JWT_SECRET'),

  /** JWT expiry duration string, e.g. '7d', '24h' */
  JWT_EXPIRES_IN: optionalEnv('JWT_EXPIRES_IN', '7d'),

  /** Require numeric tokenVersion on regular JWTs (enable after 1 full JWT_EXPIRES_IN cycle) */
  get REQUIRE_TOKEN_VERSION() {
    return optionalEnv('REQUIRE_TOKEN_VERSION', 'false').toLowerCase() === 'true';
  },

  /** Isolated Super Admin JWT signing secret (required in production; fail-closed if unset) */
  SUPER_ADMIN_JWT_SECRET: optionalEnv('SUPER_ADMIN_JWT_SECRET', ''),

  /** Super Admin JWT expiry duration string */
  SUPER_ADMIN_JWT_EXPIRES_IN: optionalEnv('SUPER_ADMIN_JWT_EXPIRES_IN', '8h'),

  /** Name of the HTTP-only Super Admin session cookie (scoped to /api/super-admin) */
  SUPER_ADMIN_COOKIE_NAME: optionalEnv('SUPER_ADMIN_COOKIE_NAME', 'interora_sa_session'),

  /** Name of the HTTP-only session cookie */
  COOKIE_NAME: optionalEnv('COOKIE_NAME', 'interora_session'),

  /** Derived boolean helpers */
  get isProduction() {
    return this.NODE_ENV === 'production';
  },
  get isDevelopment() {
    return this.NODE_ENV === 'development';
  },
} as const;

export const MIN_SUPER_ADMIN_JWT_SECRET_LENGTH = 64;

if (env.isProduction && !env.SUPER_ADMIN_JWT_SECRET) {
  throw new Error('[env] Missing required environment variable in production: SUPER_ADMIN_JWT_SECRET');
}

if (env.SUPER_ADMIN_JWT_SECRET && env.SUPER_ADMIN_JWT_SECRET === env.JWT_SECRET) {
  throw new Error('[env] SUPER_ADMIN_JWT_SECRET must be distinct from JWT_SECRET');
}

if (
  env.isProduction &&
  env.SUPER_ADMIN_JWT_SECRET.trim().length < MIN_SUPER_ADMIN_JWT_SECRET_LENGTH
) {
  throw new Error(
    `[env] SUPER_ADMIN_JWT_SECRET must be at least ${MIN_SUPER_ADMIN_JWT_SECRET_LENGTH} characters in production`
  );
}
