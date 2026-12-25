import { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../utils/jwt';
import { AppError } from './errorHandler';
import { env } from '../config/env';
import prisma, { withDbRetry, isDatabaseConnectionError } from '../services/prisma.service';
import type { AuthenticatedUser, UserRole } from '../types';

// ─────────────────────────────────────────────────────────────────────────────
// Auth middleware.
//
// resolveRegularSessionFromToken() / authenticate():
//   1. Reads the JWT from the HTTP-only cookie.
//   2. Verifies the JWT signature, issuer, audience ('interora-client'), and expiry.
//   3. Enforces phased tokenVersion rollout (backward-compatible during Phase A).
//   4. Queries the CURRENT Profile from the database using the token's `sub`.
//   5. Rejects Super Admin profiles (isolated to /api/super-admin/*).
//   6. Attaches the DB-authoritative identity to req.user.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Shared validator used by both authenticate() and optionalAuthenticate().
 * Ensures consistent Super Admin rejection and phased tokenVersion enforcement.
 */
export async function resolveRegularSessionFromToken(token: string): Promise<AuthenticatedUser> {
  // Throws JsonWebTokenError or TokenExpiredError on failure
  const payload = verifyToken(token);

  if (env.REQUIRE_TOKEN_VERSION && typeof payload.tokenVersion !== 'number') {
    throw new AppError(401, 'Your session has expired. Please log in again.');
  }

  // Load authoritative Profile from DB; role, accountStatus, tokenVersion, and institute status come from DB.
  const profile = await withDbRetry(() =>
    prisma.profile.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        accountStatus: true,
        tokenVersion: true,
        instituteId: true,
        institute: {
          select: {
            status: true,
          },
        },
      },
    })
  );

  if (!profile) {
    throw new AppError(401, 'Account not found. Please log in again.');
  }

  // Super Admin accounts may never authenticate via regular session tokens
  if (profile.role === 'super_admin') {
    throw new AppError(401, 'Invalid session. Please log in again.');
  }

  // Phased tokenVersion validation:
  //   - Versioned token: must match profile.tokenVersion
  //   - Legacy versionless token (when REQUIRE_TOKEN_VERSION=false): valid only while profile.tokenVersion === 0
  if (payload.tokenVersion !== undefined) {
    if (payload.tokenVersion !== profile.tokenVersion) {
      throw new AppError(401, 'Your session has expired. Please log in again.');
    }
  } else if (profile.tokenVersion > 0) {
    throw new AppError(401, 'Your session has expired. Please log in again.');
  }

  // Enforce existing regular account status rules unchanged:
  // Only 'inactive' is blocked here; 'pending' continues through to route-level guards.
  if (profile.accountStatus === 'inactive') {
    throw new AppError(401, 'Your account has been deactivated. Please contact support.');
  }

  // TPO (including team roles) and Dean must always have an assigned institute
  if (
    (profile.role === 'tpo' ||
      profile.role === 'tpo_coordinator' ||
      profile.role === 'tpo_staff' ||
      profile.role === 'tpo_viewer' ||
      profile.role === 'dean') &&
    !profile.instituteId
  ) {
    throw new AppError(
      403,
      'Your account is not assigned to an institute. Contact the Super Admin.'
    );
  }

  // Any user assigned to an institute is rejected immediately if that institute is inactive.
  // (Legacy unassigned admin accounts keep instituteId = null and fail closed via requireActiveInstituteId.)
  if (profile.instituteId && profile.institute?.status !== 'active') {
    // If a test/mock omitted the nested institute relation, fall back to a DB check before failing closed.
    if (profile.institute === undefined) {
      const inst = await withDbRetry(() =>
        prisma.institute.findUnique({
          where: { id: profile.instituteId! },
          select: { status: true },
        })
      );
      if (!inst || inst.status !== 'active') {
        throw new AppError(403, 'Your assigned institute is currently inactive.');
      }
    } else {
      throw new AppError(403, 'Your assigned institute is currently inactive.');
    }
  }

  return {
    id: profile.id,
    email: profile.email,
    role: profile.role as UserRole,
    instituteId: profile.instituteId ?? null,
  };
}

/**
 * Verifies the session cookie, loads the current Profile from the database,
 * and attaches DB-authoritative identity to req.user.
 */
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token: string | undefined = req.cookies?.[env.COOKIE_NAME];

    if (!token) {
      throw new AppError(401, 'Authentication required. Please log in.');
    }

    req.user = await resolveRegularSessionFromToken(token);

    next();
  } catch (err) {
    // Translate JWT-specific errors into clean 401s without leaking internals
    if (err instanceof AppError) {
      next(err);
    } else if (isDatabaseConnectionError(err)) {
      next(new AppError(503, 'Database service is temporarily unavailable. Please try again in a few moments.'));
    } else if (err instanceof Error) {
      if (err.name === 'TokenExpiredError') {
        next(new AppError(401, 'Your session has expired. Please log in again.'));
      } else {
        next(new AppError(401, 'Invalid session. Please log in again.'));
      }
    } else {
      next(new AppError(401, 'Authentication failed.'));
    }
  }
}

/**
 * Role-based access control middleware factory.
 *
 * Returns a middleware that allows the request through only if the
 * authenticated user's role is in the permitted list.
 *
 * MUST be used after authenticate().
 * API unchanged from Phase 1.
 *
 * @example
 *   router.post('/companies/:id/approve', authenticate, requireRole('admin'), handler);
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required.'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(403, `Access denied. Required role: ${allowedRoles.join(' or ')}.`)
      );
    }
    next();
  };
}

/**
 * Reusable institute isolation guard.
 * Ensures the authenticated user belongs to an assigned, active institute.
 * Fails closed (403) for unassigned legacy accounts or deactivated institutes.
 */
export async function requireActiveInstituteId(user?: AuthenticatedUser | null): Promise<string> {
  if (!user) {
    throw new AppError(401, 'Authentication required.');
  }
  const instituteId = user.instituteId ?? null;
  if (!instituteId) {
    throw new AppError(
      403,
      'Your account is not assigned to an institute. Contact the Super Admin.'
    );
  }
  const institute = await withDbRetry(() =>
    prisma.institute.findUnique({
      where: { id: instituteId },
      select: { id: true, status: true },
    })
  );
  if (!institute) {
    throw new AppError(403, 'Assigned institute was not found. Contact the Super Admin.');
  }
  if (institute.status !== 'active') {
    throw new AppError(403, 'Your assigned institute is currently inactive.');
  }
  return institute.id;
}

/**
 * Verifies a target record belongs to the caller's institute.
 * Fails closed (403) on null/mismatched institute IDs.
 */
export function assertSameInstitute(
  callerInstituteId: string | null | undefined,
  targetInstituteId: string | null | undefined,
  message = 'Access denied. Resource belongs to a different institute.'
): void {
  if (!callerInstituteId || !targetInstituteId || callerInstituteId !== targetInstituteId) {
    throw new AppError(403, message);
  }
}

/**
 * Attaches req.user when a valid regular session cookie is present.
 * Invalid, expired, revoked, or Super Admin tokens are silently ignored.
 */
export async function optionalAuthenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token: string | undefined = req.cookies?.[env.COOKIE_NAME];
  if (!token) {
    return next();
  }
  try {
    req.user = await resolveRegularSessionFromToken(token);
  } catch {
    // Continue as guest
  }
  next();
}
