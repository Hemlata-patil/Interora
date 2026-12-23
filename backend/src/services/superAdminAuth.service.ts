import bcrypt from 'bcryptjs';
import { AccountStatus, AppRole } from '@prisma/client';
import prisma, { withDbRetry, isDatabaseConnectionError } from './prisma.service';
import { signSuperAdminToken } from '../utils/jwt';
import { createAuditLog } from './auditLog.service';
import { AppError } from '../middleware/errorHandler';
import type { SuperAdminLoginInput } from '../validators/superAdmin.validators';

const BCRYPT_ROUNDS = 12;
const AUTH_ERROR_MESSAGE = 'Invalid email or password.';

export interface SafeSuperAdminUser {
  id: string;
  email: string;
  fullName: string;
  role: 'super_admin';
  accountStatus: string;
  phone: string | null;
  avatarUrl: string | null;
  designation: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SuperAdminAuthResult {
  user: SafeSuperAdminUser;
  token: string;
}

export interface SuperAdminAuthContext {
  ipAddress?: string | null;
}

async function safeWriteAuditLog(input: Parameters<typeof createAuditLog>[0]): Promise<void> {
  try {
    await createAuditLog(input);
  } catch (err) {
    console.error('[super-admin-auth] Failed to write audit log:', err);
  }
}

function toSafeSuperAdminUser(profile: {
  id: string;
  email: string;
  fullName: string;
  accountStatus: AccountStatus;
  phone: string | null;
  avatarUrl: string | null;
  designation: string | null;
  createdAt: Date;
  updatedAt: Date;
}): SafeSuperAdminUser {
  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.fullName,
    role: 'super_admin',
    accountStatus: profile.accountStatus,
    phone: profile.phone,
    avatarUrl: profile.avatarUrl,
    designation: profile.designation,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

/**
 * Authenticates a Super Admin on the isolated /api/super-admin/auth boundary.
 * Uses constant-time failure paths, strict role === 'super_admin', strict
 * accountStatus === 'active', and sanitized allowlisted AuditLog records.
 */
export async function loginSuperAdmin(
  payload: SuperAdminLoginInput,
  ctx: SuperAdminAuthContext = {}
): Promise<SuperAdminAuthResult> {
  const email = payload.email.trim().toLowerCase();
  const { password } = payload;
  const ipAddress = ctx.ipAddress ?? null;

  let profile;
  try {
    profile = await withDbRetry(() =>
      prisma.profile.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          passwordHash: true,
          fullName: true,
          role: true,
          accountStatus: true,
          phone: true,
          avatarUrl: true,
          designation: true,
          tokenVersion: true,
          createdAt: true,
          updatedAt: true,
        },
      })
    );
  } catch (err) {
    if (isDatabaseConnectionError(err)) {
      throw new AppError(
        503,
        'Database service is temporarily unavailable. Please try again in a few moments.'
      );
    }
    throw err;
  }

  if (!profile) {
    await bcrypt.hash(password, BCRYPT_ROUNDS);
    await safeWriteAuditLog({
      actorId: null,
      actorRole: null,
      action: 'SUPER_ADMIN_LOGIN_FAILED',
      entityType: 'auth',
      entityId: null,
      details: {
        authBoundary: 'super_admin',
        reason: 'UNKNOWN_EMAIL',
        attemptedEmail: email.slice(0, 254),
      },
      ipAddress,
    });
    throw new AppError(401, AUTH_ERROR_MESSAGE);
  }

  if (!profile.passwordHash) {
    await bcrypt.hash(password, BCRYPT_ROUNDS);
    await safeWriteAuditLog({
      actorId: null,
      actorRole: null,
      action: 'SUPER_ADMIN_LOGIN_FAILED',
      entityType: 'profile',
      entityId: profile.id,
      details: {
        authBoundary: 'super_admin',
        reason: 'NO_PASSWORD_HASH',
        attemptedEmail: profile.email,
      },
      ipAddress,
    });
    throw new AppError(401, AUTH_ERROR_MESSAGE);
  }

  const isValid = await bcrypt.compare(password, profile.passwordHash);
  if (!isValid) {
    await safeWriteAuditLog({
      actorId: null,
      actorRole: null,
      action: 'SUPER_ADMIN_LOGIN_FAILED',
      entityType: 'profile',
      entityId: profile.id,
      details: {
        authBoundary: 'super_admin',
        reason: 'INVALID_CREDENTIALS',
        attemptedEmail: profile.email,
      },
      ipAddress,
    });
    throw new AppError(401, AUTH_ERROR_MESSAGE);
  }

  if (profile.role !== AppRole.super_admin) {
    await safeWriteAuditLog({
      actorId: null,
      actorRole: null,
      action: 'SUPER_ADMIN_LOGIN_FAILED',
      entityType: 'profile',
      entityId: profile.id,
      details: {
        authBoundary: 'super_admin',
        reason: 'NON_SUPER_ADMIN_ROLE',
        attemptedEmail: profile.email,
        targetRole: profile.role,
      },
      ipAddress,
    });
    throw new AppError(401, AUTH_ERROR_MESSAGE);
  }

  if (profile.accountStatus !== AccountStatus.active) {
    await safeWriteAuditLog({
      actorId: null,
      actorRole: null,
      action: 'SUPER_ADMIN_LOGIN_FAILED',
      entityType: 'profile',
      entityId: profile.id,
      details: {
        authBoundary: 'super_admin',
        reason: 'ACCOUNT_NOT_ACTIVE',
        attemptedEmail: profile.email,
        accountStatus: profile.accountStatus,
      },
      ipAddress,
    });
    throw new AppError(401, AUTH_ERROR_MESSAGE);
  }

  const token = signSuperAdminToken({
    sub: profile.id,
    email: profile.email,
    role: 'super_admin',
    tokenVersion: profile.tokenVersion,
  });

  await safeWriteAuditLog({
    actorId: profile.id,
    actorRole: 'super_admin',
    action: 'SUPER_ADMIN_LOGIN_SUCCESS',
    entityType: 'profile',
    entityId: profile.id,
    details: {
      authBoundary: 'super_admin',
    },
    ipAddress,
  });

  return {
    user: toSafeSuperAdminUser(profile),
    token,
  };
}

export async function getSuperAdminMe(userId: string): Promise<SafeSuperAdminUser> {
  let profile;
  try {
    profile = await withDbRetry(() =>
      prisma.profile.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          accountStatus: true,
          phone: true,
          avatarUrl: true,
          designation: true,
          createdAt: true,
          updatedAt: true,
        },
      })
    );
  } catch (err) {
    if (isDatabaseConnectionError(err)) {
      throw new AppError(
        503,
        'Database service is temporarily unavailable. Please try again in a few moments.'
      );
    }
    throw err;
  }

  if (!profile || profile.role !== AppRole.super_admin || profile.accountStatus !== AccountStatus.active) {
    throw new AppError(401, 'Super Admin authentication required.');
  }

  return toSafeSuperAdminUser(profile);
}

export async function recordSuperAdminLogout(
  userId: string,
  ctx: SuperAdminAuthContext = {}
): Promise<void> {
  await safeWriteAuditLog({
    actorId: userId,
    actorRole: 'super_admin',
    action: 'SUPER_ADMIN_LOGOUT',
    entityType: 'profile',
    entityId: userId,
    details: {
      authBoundary: 'super_admin',
    },
    ipAddress: ctx.ipAddress ?? null,
  });
}
