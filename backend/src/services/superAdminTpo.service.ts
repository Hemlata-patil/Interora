import bcrypt from 'bcryptjs';
import { AccountStatus, AppRole, InstituteStatus, Prisma } from '@prisma/client';
import prisma, { isDatabaseConnectionError, withDbRetry } from './prisma.service';
import { createAuditLog } from './auditLog.service';
import { AppError } from '../middleware/errorHandler';
import type { AuthenticatedSuperAdmin, PaginationMeta } from '../types';
import type {
  CreateTpoInput,
  ListTposQueryInput,
  UpdateTpoInput,
} from '../validators/superAdmin.validators';

// ─────────────────────────────────────────────────────────────────────────────
// Super Admin TPO Management Service (Stage 4A)
//
// Strictly isolated to authenticated Super Admin operations.
// - Enforces exactly 1 active institute assignment per TPO.
// - Allows multiple TPOs per institute.
// - Never exposes passwordHash or tokenVersion in responses.
// - Never hardcodes passwords or allows public TPO self-registration.
// - Bumps tokenVersion atomically on institute reassignment or deactivation.
// ─────────────────────────────────────────────────────────────────────────────

const BCRYPT_ROUNDS = 12;

const SAFE_TPO_SELECT = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  accountStatus: true,
  phone: true,
  designation: true,
  instituteId: true,
  institute: {
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
    },
  },
  createdAt: true,
  updatedAt: true,
} as const;

export interface SafeTpoRecord {
  id: string;
  email: string;
  fullName: string;
  role: AppRole;
  accountStatus: AccountStatus;
  phone: string | null;
  designation: string | null;
  instituteId: string | null;
  institute: {
    id: string;
    code: string;
    name: string;
    status: InstituteStatus;
  } | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedTposResult {
  items: SafeTpoRecord[];
  meta: PaginationMeta;
}

export interface TpoRequestContext {
  ipAddress?: string | null;
}

function handleTpoPersistenceError(err: unknown, fallbackMessage: string): never {
  if (err instanceof AppError) {
    throw err;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      throw new AppError(409, 'An account with this email already exists.');
    }
    if (err.code === 'P2025') {
      throw new AppError(404, 'TPO account not found.');
    }
    if (err.code === 'P2003') {
      throw new AppError(400, 'Assigned institute does not exist.');
    }
  }

  if (isDatabaseConnectionError(err)) {
    const safeCode =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code)
        : 'CONNECTION_ERROR';
    console.error('[SuperAdminTpo] Database connectivity failure:', safeCode);
    throw new AppError(
      503,
      'Database service is temporarily unavailable. Please try again shortly.'
    );
  }

  const safeName = err instanceof Error ? err.name : 'UnknownError';
  console.error('[SuperAdminTpo] Unexpected failure:', safeName);
  throw new AppError(500, fallbackMessage);
}

async function safeWriteTpoAudit(input: Parameters<typeof createAuditLog>[0]): Promise<void> {
  try {
    await createAuditLog(input);
  } catch (err) {
    const safeName = err instanceof Error ? err.name : 'UnknownError';
    console.error('[SuperAdminTpo] Failed to record audit log:', safeName);
  }
}

async function assertAssignableActiveInstitute(instituteId: string) {
  const institute = await withDbRetry(() =>
    prisma.institute.findUnique({
      where: { id: instituteId },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
      },
    })
  );

  if (!institute) {
    throw new AppError(404, 'Assigned institute not found.');
  }

  if (institute.status !== InstituteStatus.active) {
    throw new AppError(
      400,
      `Cannot assign a TPO to inactive institute "${institute.code}". Activate the institute first.`
    );
  }

  return institute;
}

export async function listTpos(filters: ListTposQueryInput): Promise<PaginatedTposResult> {
  const page = filters.page;
  const limit = filters.limit;
  const skip = (page - 1) * limit;

  const where: Prisma.ProfileWhereInput = {
    role: AppRole.tpo,
  };

  if (filters.instituteId && filters.instituteId !== 'all') {
    where.instituteId = filters.instituteId;
  }

  if (filters.status && filters.status !== 'all') {
    where.accountStatus = filters.status as AccountStatus;
  }

  if (filters.search && filters.search.trim().length > 0) {
    const term = filters.search.trim();
    where.OR = [
      { fullName: { contains: term, mode: 'insensitive' } },
      { email: { contains: term, mode: 'insensitive' } },
      { institute: { code: { contains: term, mode: 'insensitive' } } },
      { institute: { name: { contains: term, mode: 'insensitive' } } },
    ];
  }

  try {
    const [total, items] = await withDbRetry(() =>
      Promise.all([
        prisma.profile.count({ where }),
        prisma.profile.findMany({
          where,
          select: SAFE_TPO_SELECT,
          orderBy: [{ createdAt: 'desc' }, { fullName: 'asc' }],
          skip,
          take: limit,
        }),
      ])
    );

    return {
      items,
      meta: {
        total,
        page,
        perPage: limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  } catch (err) {
    handleTpoPersistenceError(err, 'Unable to load TPO accounts.');
  }
}

export async function getTpoById(id: string): Promise<SafeTpoRecord> {
  try {
    const tpo = await withDbRetry(() =>
      prisma.profile.findUnique({
        where: { id },
        select: SAFE_TPO_SELECT,
      })
    );

    if (!tpo || tpo.role !== AppRole.tpo) {
      throw new AppError(404, 'TPO account not found.');
    }

    return tpo;
  } catch (err) {
    handleTpoPersistenceError(err, 'Unable to load TPO account details.');
  }
}

export async function createTpo(
  input: CreateTpoInput,
  actor: AuthenticatedSuperAdmin,
  ctx: TpoRequestContext = {}
): Promise<SafeTpoRecord> {
  const cleanEmail = input.email.trim().toLowerCase();

  try {
    const institute = await assertAssignableActiveInstitute(input.instituteId);

    const existing = await withDbRetry(() =>
      prisma.profile.findUnique({
        where: { email: cleanEmail },
        select: { id: true },
      })
    );
    if (existing) {
      throw new AppError(409, `An account with email '${cleanEmail}' already exists.`);
    }

    const passwordHash = await bcrypt.hash(input.initialPassword, BCRYPT_ROUNDS);

    const created = await withDbRetry(() =>
      prisma.profile.create({
        data: {
          email: cleanEmail,
          fullName: input.fullName.trim(),
          role: AppRole.tpo,
          accountStatus: AccountStatus.active,
          passwordHash,
          phone: input.phone ?? null,
          designation: input.designation ?? 'Institute TPO',
          instituteId: institute.id,
          tokenVersion: 0,
        },
        select: SAFE_TPO_SELECT,
      })
    );

    await safeWriteTpoAudit({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'TPO_CREATED',
      entityType: 'profile',
      entityId: created.id,
      ipAddress: ctx.ipAddress ?? null,
      details: {
        role: 'tpo',
        instituteId: institute.id,
        instituteCode: institute.code,
        designation: created.designation,
      },
    });

    return created;
  } catch (err) {
    handleTpoPersistenceError(err, 'Unable to create TPO account.');
  }
}

export async function updateTpo(
  id: string,
  input: UpdateTpoInput,
  actor: AuthenticatedSuperAdmin,
  ctx: TpoRequestContext = {}
): Promise<SafeTpoRecord> {
  try {
    const existing = await withDbRetry(() =>
      prisma.profile.findUnique({
        where: { id },
        select: SAFE_TPO_SELECT,
      })
    );

    if (!existing || existing.role !== AppRole.tpo) {
      throw new AppError(404, 'TPO account not found.');
    }

    if (input.email !== undefined && input.email !== existing.email) {
      const conflictEmail = await withDbRetry(() =>
        prisma.profile.findUnique({
          where: { email: input.email },
          select: { id: true },
        })
      );
      if (conflictEmail && conflictEmail.id !== id) {
        throw new AppError(409, `An account with email '${input.email}' already exists.`);
      }
    }

    let nextInstituteCode = existing.institute?.code ?? null;
    const instituteChanged =
      input.instituteId !== undefined && input.instituteId !== existing.instituteId;

    if (instituteChanged && input.instituteId) {
      const targetInstitute = await assertAssignableActiveInstitute(input.instituteId);
      nextInstituteCode = targetInstitute.code;
    }

    const updateData: Prisma.ProfileUpdateInput = {};
    const changedFields: string[] = [];

    if (input.fullName !== undefined && input.fullName !== existing.fullName) {
      updateData.fullName = input.fullName;
      changedFields.push('fullName');
    }
    if (input.email !== undefined && input.email !== existing.email) {
      updateData.email = input.email;
      changedFields.push('email');
    }
    if (input.phone !== undefined && input.phone !== existing.phone) {
      updateData.phone = input.phone;
      changedFields.push('phone');
    }
    if (input.designation !== undefined && input.designation !== existing.designation) {
      updateData.designation = input.designation;
      changedFields.push('designation');
    }
    if (instituteChanged && input.instituteId) {
      updateData.institute = { connect: { id: input.instituteId } };
      updateData.tokenVersion = { increment: 1 };
      changedFields.push('instituteId');
    }

    if (changedFields.length === 0) {
      return existing;
    }

    const updated = await withDbRetry(() =>
      prisma.profile.update({
        where: { id },
        data: updateData,
        select: SAFE_TPO_SELECT,
      })
    );

    await safeWriteTpoAudit({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'TPO_UPDATED',
      entityType: 'profile',
      entityId: updated.id,
      ipAddress: ctx.ipAddress ?? null,
      details: {
        changedFields,
        instituteChanged,
        previousInstituteId: existing.instituteId,
        newInstituteId: updated.instituteId,
        instituteCode: nextInstituteCode,
        sessionInvalidated: instituteChanged,
      },
    });

    return updated;
  } catch (err) {
    handleTpoPersistenceError(err, 'Unable to update TPO account.');
  }
}

export async function updateTpoStatus(
  id: string,
  status: 'active' | 'inactive',
  actor: AuthenticatedSuperAdmin,
  ctx: TpoRequestContext = {}
): Promise<SafeTpoRecord> {
  try {
    const existing = await withDbRetry(() =>
      prisma.profile.findUnique({
        where: { id },
        select: SAFE_TPO_SELECT,
      })
    );

    if (!existing || existing.role !== AppRole.tpo) {
      throw new AppError(404, 'TPO account not found.');
    }

    const nextStatus = status === 'inactive' ? AccountStatus.inactive : AccountStatus.active;
    const updateData: Prisma.ProfileUpdateInput = {
      accountStatus: nextStatus,
    };

    if (nextStatus === AccountStatus.inactive && existing.accountStatus !== AccountStatus.inactive) {
      updateData.tokenVersion = { increment: 1 };
    }

    const updated = await withDbRetry(() =>
      prisma.profile.update({
        where: { id },
        data: updateData,
        select: SAFE_TPO_SELECT,
      })
    );

    await safeWriteTpoAudit({
      actorId: actor.id,
      actorRole: actor.role,
      action:
        updated.accountStatus === AccountStatus.inactive
          ? 'TPO_DEACTIVATED'
          : 'TPO_ACTIVATED',
      entityType: 'profile',
      entityId: updated.id,
      ipAddress: ctx.ipAddress ?? null,
      details: {
        instituteId: updated.instituteId,
        instituteCode: updated.institute?.code ?? null,
        previousStatus: existing.accountStatus,
        newStatus: updated.accountStatus,
      },
    });

    return updated;
  } catch (err) {
    handleTpoPersistenceError(err, 'Unable to update TPO account status.');
  }
}
