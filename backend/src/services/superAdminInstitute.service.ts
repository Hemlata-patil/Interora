import { InstituteStatus, Prisma } from '@prisma/client';
import prisma, { isDatabaseConnectionError, withDbRetry } from './prisma.service';
import { createAuditLog } from './auditLog.service';
import { AppError } from '../middleware/errorHandler';
import type { AuthenticatedSuperAdmin, PaginationMeta } from '../types';
import type {
  CreateInstituteInput,
  ListInstitutesQueryInput,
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
} as const;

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
      items,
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

    return institute;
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

    const created = await withDbRetry(() =>
      prisma.institute.create({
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
        select: INSTITUTE_SELECT,
      })
    );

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
      return existing;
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

    return updated;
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

    return updated;
  } catch (err) {
    handleInstitutePersistenceError(err, 'Unable to update institute status.');
  }
}
