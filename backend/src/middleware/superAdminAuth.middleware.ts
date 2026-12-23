import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { verifySuperAdminToken } from '../utils/jwt';
import { AppError } from './errorHandler';
import prisma, { withDbRetry, isDatabaseConnectionError } from '../services/prisma.service';

// ─────────────────────────────────────────────────────────────────────────────
// Isolated Super Admin authentication middleware.
//
// Reads ONLY env.SUPER_ADMIN_COOKIE_NAME ('interora_sa_session'), verifies
// against SUPER_ADMIN_JWT_SECRET + audience 'interora-super-admin', and
// enforces:
//   - profile exists in DB
//   - profile.role === 'super_admin'
//   - profile.accountStatus === 'active' (rejects inactive, suspended, pending)
//   - payload.tokenVersion === profile.tokenVersion
//
// Attaches identity strictly to req.superAdmin (never req.user).
// ─────────────────────────────────────────────────────────────────────────────

export async function authenticateSuperAdmin(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token: string | undefined = req.cookies?.[env.SUPER_ADMIN_COOKIE_NAME];

    if (!token) {
      throw new AppError(401, 'Super Admin authentication required.');
    }

    const payload = verifySuperAdminToken(token);

    const profile = await withDbRetry(() =>
      prisma.profile.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          role: true,
          accountStatus: true,
          tokenVersion: true,
        },
      })
    );

    if (!profile) {
      throw new AppError(401, 'Super Admin account not found. Please log in again.');
    }

    if (profile.role !== 'super_admin') {
      throw new AppError(401, 'Invalid Super Admin session.');
    }

    if (profile.accountStatus !== 'active') {
      throw new AppError(401, 'Super Admin account is not active.');
    }

    if (profile.tokenVersion !== payload.tokenVersion) {
      throw new AppError(401, 'Your Super Admin session has expired. Please log in again.');
    }

    req.superAdmin = {
      id: profile.id,
      email: profile.email,
      role: 'super_admin',
    };

    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
    } else if (isDatabaseConnectionError(err)) {
      next(
        new AppError(
          503,
          'Database service is temporarily unavailable. Please try again in a few moments.'
        )
      );
    } else if (err instanceof Error && err.name === 'TokenExpiredError') {
      next(new AppError(401, 'Your Super Admin session has expired. Please log in again.'));
    } else {
      next(new AppError(401, 'Invalid Super Admin session. Please log in again.'));
    }
  }
}
