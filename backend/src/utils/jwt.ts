import jwt from 'jsonwebtoken';
import { env, MIN_SUPER_ADMIN_JWT_SECRET_LENGTH } from '../config/env';
import type { UserRole } from '../types';

// ─────────────────────────────────────────────────────────────────────────────
// JWT utilities.
//
// The token payload is intentionally minimal — only the data needed for
// identity and access-control decisions on every request.  Profile details
// (fullName, accountStatus, etc.) are loaded from the database when needed.
//
// Payload fields:
//   sub   — Profile UUID (primary key)
//   email — Used to populate req.user without a DB call on every request
//   role  — Used by requireRole() middleware
// ─────────────────────────────────────────────────────────────────────────────

export interface TokenPayload {
  sub: string;      // profile UUID
  email: string;
  role: UserRole;
  tokenVersion?: number;
}

export interface SuperAdminTokenPayload {
  sub: string;
  email: string;
  role: 'super_admin';
  tokenVersion: number;
}

const TOKEN_ISSUER = 'interora-backend';
const REGULAR_AUDIENCE = 'interora-client';
const SUPER_ADMIN_AUDIENCE = 'interora-super-admin';

function requireSuperAdminJwtSecret(): string {
  const secret = env.SUPER_ADMIN_JWT_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new Error('SUPER_ADMIN_JWT_SECRET is not configured.');
  }
  if (secret === env.JWT_SECRET) {
    throw new Error('SUPER_ADMIN_JWT_SECRET must be distinct from JWT_SECRET.');
  }
  if (secret.trim().length < MIN_SUPER_ADMIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `SUPER_ADMIN_JWT_SECRET must be at least ${MIN_SUPER_ADMIN_JWT_SECRET_LENGTH} characters.`
    );
  }
  return secret;
}

/**
 * Signs a regular portal JWT with the configured secret and expiry.
 * Never log or expose the returned token in server output.
 */
export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    issuer: TOKEN_ISSUER,
    audience: REGULAR_AUDIENCE,
  });
}

/**
 * Verifies a regular portal JWT and returns its payload.
 * Supports backward-compatible versionless legacy tokens when tokenVersion is omitted.
 */
export function verifyToken(token: string): TokenPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET, {
    issuer: TOKEN_ISSUER,
    audience: REGULAR_AUDIENCE,
  });

  if (
    typeof decoded === 'string' ||
    !decoded ||
    typeof decoded.sub !== 'string' ||
    typeof decoded.email !== 'string' ||
    typeof decoded.role !== 'string'
  ) {
    throw new Error('Malformed token payload');
  }

  if (
    decoded.tokenVersion !== undefined &&
    (typeof decoded.tokenVersion !== 'number' ||
      !Number.isInteger(decoded.tokenVersion) ||
      decoded.tokenVersion < 0)
  ) {
    throw new Error('Malformed token payload');
  }

  const payload: TokenPayload = {
    sub: decoded.sub,
    email: decoded.email,
    role: decoded.role as UserRole,
  };

  if (decoded.tokenVersion !== undefined) {
    payload.tokenVersion = decoded.tokenVersion;
  }

  return payload;
}

/**
 * Signs an isolated Super Admin JWT using SUPER_ADMIN_JWT_SECRET and the
 * 'interora-super-admin' audience. Requires a numeric tokenVersion from day 1.
 */
export function signSuperAdminToken(payload: SuperAdminTokenPayload): string {
  if (!Number.isInteger(payload.tokenVersion) || payload.tokenVersion < 0) {
    throw new Error('Super Admin tokenVersion must be a non-negative integer.');
  }
  const secret = requireSuperAdminJwtSecret();
  return jwt.sign(payload, secret, {
    expiresIn: env.SUPER_ADMIN_JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    issuer: TOKEN_ISSUER,
    audience: SUPER_ADMIN_AUDIENCE,
  });
}

/**
 * Verifies an isolated Super Admin JWT and requires role === 'super_admin'
 * and a valid numeric tokenVersion claim.
 */
export function verifySuperAdminToken(token: string): SuperAdminTokenPayload {
  const secret = requireSuperAdminJwtSecret();
  const decoded = jwt.verify(token, secret, {
    issuer: TOKEN_ISSUER,
    audience: SUPER_ADMIN_AUDIENCE,
  });

  if (
    typeof decoded === 'string' ||
    !decoded ||
    typeof decoded.sub !== 'string' ||
    typeof decoded.email !== 'string' ||
    decoded.role !== 'super_admin' ||
    typeof decoded.tokenVersion !== 'number' ||
    !Number.isInteger(decoded.tokenVersion) ||
    decoded.tokenVersion < 0
  ) {
    throw new Error('Malformed Super Admin token payload');
  }

  return {
    sub: decoded.sub,
    email: decoded.email,
    role: 'super_admin',
    tokenVersion: decoded.tokenVersion,
  };
}
