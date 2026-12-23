import { Request, Response, NextFunction } from 'express';
import * as superAdminAuthService from '../services/superAdminAuth.service';
import { superAdminLoginSchema } from '../validators/superAdmin.validators';
import { parseSchema } from '../validators/auth.validators';
import {
  buildClearSuperAdminCookieOptions,
  buildSuperAdminCookieOptions,
  parseExpiryToMs,
} from '../utils/cookie';
import { verifySuperAdminToken } from '../utils/jwt';
import { extractClientIp } from '../middleware/rateLimit.middleware';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';
import type { ApiError, ApiSuccess } from '../types';

const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

export async function superAdminLoginController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = parseSchema(superAdminLoginSchema, req.body);
    if (!parsed.success) {
      const body: ApiError = {
        success: false,
        message: 'Validation failed',
        errors: parsed.errors,
      };
      res.status(400).json(body);
      return;
    }

    const { user, token } = await superAdminAuthService.loginSuperAdmin(parsed.data, {
      ipAddress: extractClientIp(req),
    });

    const maxAge = parseExpiryToMs(env.SUPER_ADMIN_JWT_EXPIRES_IN, EIGHT_HOURS_MS);
    res.cookie(env.SUPER_ADMIN_COOKIE_NAME, token, buildSuperAdminCookieOptions(maxAge));

    const body: ApiSuccess<typeof user> = {
      success: true,
      message: 'Login successful.',
      data: user,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}

export async function superAdminLogoutController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token: string | undefined = req.cookies?.[env.SUPER_ADMIN_COOKIE_NAME];
    if (token) {
      try {
        const payload = verifySuperAdminToken(token);
        await superAdminAuthService.recordSuperAdminLogout(payload.sub, {
          ipAddress: extractClientIp(req),
        });
      } catch {
        // Still clear cookie even if token was already expired or malformed
      }
    }

    // Clear ONLY the Super Admin cookie scoped to /api/super-admin
    res.cookie(env.SUPER_ADMIN_COOKIE_NAME, '', buildClearSuperAdminCookieOptions());

    const body: ApiSuccess = {
      success: true,
      message: 'Logged out successfully.',
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}

export async function superAdminMeController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.superAdmin) {
      throw new AppError(401, 'Super Admin authentication required.');
    }

    const user = await superAdminAuthService.getSuperAdminMe(req.superAdmin.id);

    const body: ApiSuccess<typeof user> = {
      success: true,
      data: user,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}
