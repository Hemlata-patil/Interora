import bcrypt from 'bcryptjs';
import { AccountStatus, AppRole, InstituteStatus, Prisma } from '@prisma/client';
import prisma, { isDatabaseConnectionError, withDbRetry } from './prisma.service';
import { createAuditLog } from './auditLog.service';
import { AppError } from '../middleware/errorHandler';
import type { AuthenticatedSuperAdmin, PaginationMeta } from '../types';
import type {
  CreateInstituteInput,
  ListInstitutesQueryInput,
  ReplaceInstituteDeanInput,
  UpdateInstituteInput,
} from '../validators/superAdmin.validators';

// ─────────────────────────────────────────────────────────────────────────────
// Super Admin Institute Management Service (Stage 3A)
//
// Strictly isolated to authenticated Super Admin operations.
// - Never trusts client-supplied IDs, creators, or timestamps.
// - Normalizes code to UPPERCASE and non-null domain to lowercase.
// - Prevents hard deletion (lifecycle managed strictly via active/inactive).
// - Records sanitized audit logs via auditLog.service.ts.
// ─────────────────────────────────────────────────────────────────────────────

const BCRYPT_ROUNDS = 12;

const DEAN_SUMMARY_SELECT = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  accountStatus: true,
  tokenVersion: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface SafeDeanSummary {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  accountStatus: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}

const INSTITUTE_SELECT = {
  id: true,
  code: true,
  name: true,
  domain: true,
  city: true,
  state: true,
  contactEmail: true,
  contactPhone: true,
  status: true,
  deactivatedAt: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
  profiles: {
    where: { role: AppRole.dean },
    orderBy: [{ accountStatus: 'asc' }, { updatedAt: 'desc' }],
    take: 1,
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      accountStatus: true,
      createdAt: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.InstituteSelect;

export interface InstituteRecord {
  id: string;
  code: string;
  name: string;
  domain: string | null;
  city: string | null;
  state: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  status: InstituteStatus;
  deactivatedAt: Date | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
  dean?: SafeDeanSummary | null;
}

function toInstituteRecord(raw: any): InstituteRecord {
  const { profiles, ...rest } = raw;
  const dean = Array.isArray(profiles) && profiles.length > 0 ? profiles[0] : null;
  return { ...rest, dean };
}

export interface PaginatedInstitutesResult {
  items: InstituteRecord[];
  meta: PaginationMeta;
}

export interface InstituteRequestContext {
  ipAddress?: string | null;
}

function handleInstitutePersistenceError(err: unknown, fallbackMessage: string): never {
  if (err instanceof AppError) {
    throw err;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target)
        ? err.meta.target.map(String)
        : [String(err.meta?.target ?? '')];
      if (target.some((t) => t.toLowerCase().includes('email'))) {
        throw new AppError(409, 'A user with this Dean email already exists.');
      }
      if (target.some((t) => t.toLowerCase().includes('one_active_dean'))) {
        throw new AppError(409, 'This institute already has an active Dean.');
      }
      if (target.some((t) => t.toLowerCase().includes('domain'))) {
        throw new AppError(409, 'An institute with this domain already exists.');
      }
      if (target.some((t) => t.toLowerCase().includes('code'))) {
        throw new AppError(409, 'An institute with this code already exists.');
      }
      throw new AppError(409, 'An institute with this code or domain already exists.');
    }
    if (err.code === 'P2025') {
      throw new AppError(404, 'Institute not found.');
    }
  }

  if (isDatabaseConnectionError(err)) {
    const safeCode =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code)
        : 'CONNECTION_ERROR';
    console.error('[SuperAdminInstitute] Database connectivity failure:', safeCode);
    throw new AppError(
      503,
      'Database service is temporarily unavailable. Please try again shortly.'
    );
  }

  const safeName = err instanceof Error ? err.name : 'UnknownError';
  console.error('[SuperAdminInstitute] Unexpected failure:', safeName);
  throw new AppError(500, fallbackMessage);
}

async function safeWriteInstituteAudit(input: Parameters<typeof createAuditLog>[0]): Promise<void> {
  try {
    await createAuditLog(input);
  } catch (err) {
    const safeName = err instanceof Error ? err.name : 'UnknownError';
    console.error('[SuperAdminInstitute] Failed to record audit log:', safeName);
  }
}

export async function listInstitutes(
  filters: ListInstitutesQueryInput
): Promise<PaginatedInstitutesResult> {
  const page = filters.page;
  const limit = filters.limit;
  const skip = (page - 1) * limit;

  const where: Prisma.InstituteWhereInput = {};
  if (filters.status && filters.status !== 'all') {
    where.status = filters.status as InstituteStatus;
  }

  if (filters.search && filters.search.trim().length > 0) {
    const term = filters.search.trim();
    where.OR = [
      { name: { contains: term, mode: 'insensitive' } },
      { code: { contains: term, mode: 'insensitive' } },
    ];
  }

  try {
    const [total, items] = await withDbRetry(() =>
      Promise.all([
        prisma.institute.count({ where }),
        prisma.institute.findMany({
          where,
          select: INSTITUTE_SELECT,
          orderBy: [{ createdAt: 'desc' }, { code: 'asc' }],
          skip,
          take: limit,
        }),
      ])
    );

    return {
      items: items.map(toInstituteRecord),
      meta: {
        total,
        page,
        perPage: limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  } catch (err) {
    handleInstitutePersistenceError(err, 'Unable to load institutes.');
  }
}

export async function getInstituteById(id: string): Promise<InstituteRecord> {
  try {
    const institute = await withDbRetry(() =>
      prisma.institute.findUnique({
        where: { id },
        select: INSTITUTE_SELECT,
      })
    );

    if (!institute) {
      throw new AppError(404, 'Institute not found.');
    }

    return toInstituteRecord(institute);
  } catch (err) {
    handleInstitutePersistenceError(err, 'Unable to load institute details.');
  }
}

export async function createInstitute(
  input: CreateInstituteInput,
  actor: AuthenticatedSuperAdmin,
  ctx: InstituteRequestContext = {}
): Promise<InstituteRecord> {
  const code = input.code.trim().toUpperCase();
  const domain = input.domain ?? null;

  try {
    const existingByCode = await withDbRetry(() =>
      prisma.institute.findUnique({
        where: { code },
        select: { id: true },
      })
    );
    if (existingByCode) {
      throw new AppError(409, `An institute with code '${code}' already exists.`);
    }

    if (domain !== null) {
      const existingByDomain = await withDbRetry(() =>
        prisma.institute.findFirst({
          where: { domain },
          select: { id: true },
        })
      );
      if (existingByDomain) {
        throw new AppError(409, `An institute with domain '${domain}' already exists.`);
      }
    }

    const deanEmail = input.dean.email.trim().toLowerCase();
    const existingDeanEmail = await withDbRetry(() =>
      prisma.profile.findUnique({
        where: { email: deanEmail },
        select: { id: true },
      })
    );
    if (existingDeanEmail) {
      throw new AppError(409, 'A user with this Dean email already exists.');
    }

    const deanPasswordHash = await bcrypt.hash(input.dean.password, BCRYPT_ROUNDS);

    const created = await prisma.$transaction(async (tx) => {
      const institute = await tx.institute.create({
        data: {
          code,
          name: input.name.trim(),
          domain,
          city: input.city ?? null,
          state: input.state ?? null,
          contactEmail: input.contactEmail ?? null,
          contactPhone: input.contactPhone ?? null,
          status: InstituteStatus.active,
          deactivatedAt: null,
          createdById: actor.id,
        },
      });

      const dean = await tx.profile.create({
        data: {
          email: deanEmail,
          fullName: input.dean.fullName.trim(),
          passwordHash: deanPasswordHash,
          phone: input.dean.phone ?? null,
          role: AppRole.dean,
          accountStatus: AccountStatus.active,
          instituteId: institute.id,
          tokenVersion: 0,
        },
        select: DEAN_SUMMARY_SELECT,
      });

      return {
        ...institute,
        dean: {
          id: dean.id,
          fullName: dean.fullName,
          email: dean.email,
          phone: dean.phone,
          accountStatus: dean.accountStatus,
          createdAt: dean.createdAt,
          updatedAt: dean.updatedAt,
        },
      };
    });

    await safeWriteInstituteAudit({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'INSTITUTE_CREATED',
      entityType: 'institute',
      entityId: created.id,
      ipAddress: ctx.ipAddress ?? null,
      details: {
        code: created.code,
        name: created.name,
        domain: created.domain,
        city: created.city,
        state: created.state,
        status: created.status,
        deanId: created.dean.id,
        deanEmail: created.dean.email,
      },
    });

    return created;
  } catch (err) {
    handleInstitutePersistenceError(err, 'Unable to create institute.');
  }
}

export async function updateInstitute(
  id: string,
  input: UpdateInstituteInput,
  actor: AuthenticatedSuperAdmin,
  ctx: InstituteRequestContext = {}
): Promise<InstituteRecord> {
  try {
    const existing = await withDbRetry(() =>
      prisma.institute.findUnique({
        where: { id },
        select: INSTITUTE_SELECT,
      })
    );
    if (!existing) {
      throw new AppError(404, 'Institute not found.');
    }

    if (input.code !== undefined && input.code !== existing.code) {
      const conflictCode = await withDbRetry(() =>
        prisma.institute.findFirst({
          where: {
            code: input.code,
            NOT: { id },
          },
          select: { id: true },
        })
      );
      if (conflictCode) {
        throw new AppError(409, `An institute with code '${input.code}' already exists.`);
      }
    }

    if (input.domain !== undefined && input.domain !== null && input.domain !== existing.domain) {
      const conflictDomain = await withDbRetry(() =>
        prisma.institute.findFirst({
          where: {
            domain: input.domain,
            NOT: { id },
          },
          select: { id: true },
        })
      );
      if (conflictDomain) {
        throw new AppError(409, `An institute with domain '${input.domain}' already exists.`);
      }
    }

    const updateData: Prisma.InstituteUpdateInput = {};
    const changedFields: string[] = [];

    if (input.code !== undefined && input.code !== existing.code) {
      updateData.code = input.code;
      changedFields.push('code');
    }
    if (input.name !== undefined && input.name !== existing.name) {
      updateData.name = input.name;
      changedFields.push('name');
    }
    if (input.domain !== undefined && input.domain !== existing.domain) {
      updateData.domain = input.domain;
      changedFields.push('domain');
    }
    if (input.city !== undefined && input.city !== existing.city) {
      updateData.city = input.city;
      changedFields.push('city');
    }
    if (input.state !== undefined && input.state !== existing.state) {
      updateData.state = input.state;
      changedFields.push('state');
    }
    if (input.contactEmail !== undefined && input.contactEmail !== existing.contactEmail) {
      updateData.contactEmail = input.contactEmail;
      changedFields.push('contactEmail');
    }
    if (input.contactPhone !== undefined && input.contactPhone !== existing.contactPhone) {
      updateData.contactPhone = input.contactPhone;
      changedFields.push('contactPhone');
    }

    if (changedFields.length === 0) {
      return toInstituteRecord(existing);
    }

    const updated = await withDbRetry(() =>
      prisma.institute.update({
        where: { id },
        data: updateData,
        select: INSTITUTE_SELECT,
      })
    );

    await safeWriteInstituteAudit({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'INSTITUTE_UPDATED',
      entityType: 'institute',
      entityId: updated.id,
      ipAddress: ctx.ipAddress ?? null,
      details: {
        code: updated.code,
        changedFields,
        previousValues: {
          code: existing.code,
          name: existing.name,
          domain: existing.domain,
          city: existing.city,
          state: existing.state,
        },
        newValues: {
          code: updated.code,
          name: updated.name,
          domain: updated.domain,
          city: updated.city,
          state: updated.state,
        },
      },
    });

    return toInstituteRecord(updated);
  } catch (err) {
    handleInstitutePersistenceError(err, 'Unable to update institute.');
  }
}

export async function updateInstituteStatus(
  id: string,
  status: 'active' | 'inactive',
  actor: AuthenticatedSuperAdmin,
  ctx: InstituteRequestContext = {}
): Promise<InstituteRecord> {
  try {
    const existing = await withDbRetry(() =>
      prisma.institute.findUnique({
        where: { id },
        select: INSTITUTE_SELECT,
      })
    );
    if (!existing) {
      throw new AppError(404, 'Institute not found.');
    }

    const nextStatus =
      status === 'inactive' ? InstituteStatus.inactive : InstituteStatus.active;
    const nextDeactivatedAt = nextStatus === InstituteStatus.inactive ? new Date() : null;

    const updated = await withDbRetry(() =>
      prisma.institute.update({
        where: { id },
        data: {
          status: nextStatus,
          deactivatedAt: nextDeactivatedAt,
        },
        select: INSTITUTE_SELECT,
      })
    );

    await safeWriteInstituteAudit({
      actorId: actor.id,
      actorRole: actor.role,
      action:
        updated.status === InstituteStatus.inactive
          ? 'INSTITUTE_DEACTIVATED'
          : 'INSTITUTE_ACTIVATED',
      entityType: 'institute',
      entityId: updated.id,
      ipAddress: ctx.ipAddress ?? null,
      details: {
        code: updated.code,
        previousStatus: existing.status,
        newStatus: updated.status,
        deactivatedAt: updated.deactivatedAt ? updated.deactivatedAt.toISOString() : null,
      },
    });

    return toInstituteRecord(updated);
  } catch (err) {
    handleInstitutePersistenceError(err, 'Unable to update institute status.');
  }
}

export async function replaceInstituteDean(
  instituteId: string,
  input: ReplaceInstituteDeanInput,
  actor: AuthenticatedSuperAdmin,
  ctx: InstituteRequestContext = {}
): Promise<InstituteRecord> {
  const newEmail = input.email.trim().toLowerCase();

  try {
    const institute = await withDbRetry(() =>
      prisma.institute.findUnique({
        where: { id: instituteId },
        select: { id: true, code: true, status: true },
      })
    );
    if (!institute) {
      throw new AppError(404, 'Institute not found.');
    }

    const emailTaken = await withDbRetry(() =>
      prisma.profile.findUnique({
        where: { email: newEmail },
        select: { id: true },
      })
    );
    if (emailTaken) {
      throw new AppError(409, 'A user with this Dean email already exists.');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

    const { previousDeanIds, newDean } = await prisma.$transaction(async (tx) => {
      const activeDeans = await tx.profile.findMany({
        where: {
          instituteId,
          role: AppRole.dean,
          accountStatus: AccountStatus.active,
        },
        select: { id: true },
      });

      const prevIds = activeDeans.map((d) => d.id);
      if (prevIds.length > 0) {
        await tx.profile.updateMany({
          where: { id: { in: prevIds } },
          data: {
            accountStatus: AccountStatus.inactive,
            tokenVersion: { increment: 1 },
          },
        });
      }

      const createdDean = await tx.profile.create({
        data: {
          email: newEmail,
          fullName: input.fullName.trim(),
          passwordHash,
          phone: input.phone ?? null,
          role: AppRole.dean,
          accountStatus: AccountStatus.active,
          instituteId,
          tokenVersion: 0,
        },
        select: DEAN_SUMMARY_SELECT,
      });

      return { previousDeanIds: prevIds, newDean: createdDean };
    });

    await safeWriteInstituteAudit({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'INSTITUTE_DEAN_REPLACED',
      entityType: 'institute',
      entityId: instituteId,
      instituteId,
      ipAddress: ctx.ipAddress ?? null,
      details: {
        code: institute.code,
        deactivatedDeanIds: previousDeanIds,
        newDeanId: newDean.id,
        newDeanEmail: newDean.email,
      },
    });

    return getInstituteById(instituteId);
  } catch (err) {
    handleInstitutePersistenceError(err, 'Unable to replace institute Dean.');
  }
}

export async function updateInstituteDeanStatus(
  instituteId: string,
  status: 'active' | 'inactive',
  actor: AuthenticatedSuperAdmin,
  ctx: InstituteRequestContext = {}
): Promise<InstituteRecord> {
  try {
    const dean = await withDbRetry(() =>
      prisma.profile.findFirst({
        where: { instituteId, role: AppRole.dean },
        orderBy: [{ accountStatus: 'asc' }, { updatedAt: 'desc' }],
        select: { id: true, email: true, accountStatus: true },
      })
    );
    if (!dean) {
      throw new AppError(404, 'No Dean account found for this institute.');
    }

    const nextStatus = status === 'inactive' ? AccountStatus.inactive : AccountStatus.active;
    if (nextStatus === AccountStatus.active) {
      const otherActive = await withDbRetry(() =>
        prisma.profile.findFirst({
          where: {
            instituteId,
            role: AppRole.dean,
            accountStatus: AccountStatus.active,
            id: { not: dean.id },
          },
          select: { id: true },
        })
      );
      if (otherActive) {
        throw new AppError(409, 'This institute already has an active Dean.');
      }
    }

    await withDbRetry(() =>
      prisma.profile.update({
        where: { id: dean.id },
        data: {
          accountStatus: nextStatus,
          ...(nextStatus === AccountStatus.inactive ? { tokenVersion: { increment: 1 } } : {}),
        },
        select: { id: true },
      })
    );

    await safeWriteInstituteAudit({
      actorId: actor.id,
      actorRole: actor.role,
      action:
        nextStatus === AccountStatus.inactive
          ? 'INSTITUTE_DEAN_DEACTIVATED'
          : 'INSTITUTE_DEAN_ACTIVATED',
      entityType: 'profile',
      entityId: dean.id,
      instituteId,
      ipAddress: ctx.ipAddress ?? null,
      details: {
        deanEmail: dean.email,
        previousStatus: dean.accountStatus,
        newStatus: nextStatus,
      },
    });

    return getInstituteById(instituteId);
  } catch (err) {
    handleInstitutePersistenceError(err, 'Unable to update Dean status.');
  }
}
