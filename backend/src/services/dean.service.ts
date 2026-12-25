import bcrypt from 'bcryptjs';
import { AccountStatus, AppRole, Prisma } from '@prisma/client';
import prisma from './prisma.service';
import { createAuditLog } from './auditLog.service';
import { AppError } from '../middleware/errorHandler';
import { assertSameInstitute } from '../middleware/auth.middleware';

// ─────────────────────────────────────────────────────────────────────────────
// Dean Service (Stage 5) — strictly scoped to the authenticated Dean's
// DB-backed instituteId. Never trusts client-supplied instituteId.
// ─────────────────────────────────────────────────────────────────────────────

const BCRYPT_ROUNDS = 12;

const TPO_SELECT = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  designation: true,
  accountStatus: true,
  role: true,
  instituteId: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface DeanTpoInput {
  fullName: string;
  email: string;
  password: string;
  phone?: string | null;
  designation?: string | null;
}

export interface DeanUpdateTpoInput {
  fullName?: string;
  phone?: string | null;
  designation?: string | null;
}

async function safeAudit(input: Parameters<typeof createAuditLog>[0]): Promise<void> {
  try {
    await createAuditLog(input);
  } catch (err) {
    console.error('[DeanService] Audit log write failed:', err instanceof Error ? err.name : 'UnknownError');
  }
}

export async function getDeanOverview(instituteId: string) {
  const [
    institute,
    departmentsCount,
    hodsCount,
    facultyCount,
    studentsCount,
    activeTposCount,
    inactiveTposCount,
    applicationsCount,
    activeAssignmentsCount,
  ] = await Promise.all([
    prisma.institute.findUnique({
      where: { id: instituteId },
      select: { id: true, code: true, name: true, city: true, state: true, status: true },
    }),
    prisma.department.count({ where: { instituteId } }),
    prisma.profile.count({ where: { instituteId, role: AppRole.hod } }),
    prisma.profile.count({ where: { instituteId, role: AppRole.faculty } }),
    prisma.profile.count({ where: { instituteId, role: AppRole.student } }),
    prisma.profile.count({ where: { instituteId, role: AppRole.tpo, accountStatus: AccountStatus.active } }),
    prisma.profile.count({ where: { instituteId, role: AppRole.tpo, accountStatus: { not: AccountStatus.active } } }),
    prisma.studentApplication.count({ where: { student: { department: { instituteId } } } }),
    prisma.internshipAssignment.count({
      where: { status: 'active', student: { department: { instituteId } } },
    }),
  ]);

  if (!institute) {
    throw new AppError(404, 'Institute not found.');
  }

  return {
    institute,
    metrics: {
      departments: departmentsCount,
      hods: hodsCount,
      faculty: facultyCount,
      students: studentsCount,
      tpos: {
        active: activeTposCount,
        inactive: inactiveTposCount,
        total: activeTposCount + inactiveTposCount,
      },
      applications: applicationsCount,
      activeAssignments: activeAssignmentsCount,
    },
  };
}

export async function listDeanDepartments(instituteId: string) {
  return prisma.department.findMany({
    where: { instituteId },
    select: {
      id: true,
      code: true,
      name: true,
      program: true,
      instituteId: true,
      headOfDepartment: { select: { id: true, fullName: true, email: true, accountStatus: true } },
      _count: { select: { students: true, facultyMembers: true } },
    },
    orderBy: { code: 'asc' },
  });
}

export async function listDeanHods(instituteId: string) {
  return prisma.profile.findMany({
    where: { instituteId, role: AppRole.hod },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      accountStatus: true,
      headOfDepartments: { select: { id: true, code: true, name: true } },
      createdAt: true,
    },
    orderBy: { fullName: 'asc' },
  });
}

export async function listDeanFaculty(instituteId: string) {
  return prisma.profile.findMany({
    where: { instituteId, role: AppRole.faculty },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      designation: true,
      accountStatus: true,
      facultyProfile: {
        select: {
          facultyId: true,
          department: { select: { id: true, code: true, name: true } },
        },
      },
      createdAt: true,
    },
    orderBy: { fullName: 'asc' },
  });
}

export async function listDeanTpos(instituteId: string) {
  return prisma.profile.findMany({
    where: { instituteId, role: AppRole.tpo },
    select: TPO_SELECT,
    orderBy: [{ accountStatus: 'asc' }, { createdAt: 'desc' }],
  });
}

export async function createDeanTpo(
  deanId: string,
  instituteId: string,
  input: DeanTpoInput,
  ipAddress: string | null = null
) {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.profile.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    throw new AppError(409, 'A user with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  try {
    const created = await prisma.profile.create({
      data: {
        email,
        fullName: input.fullName.trim(),
        passwordHash,
        phone: input.phone?.trim() || null,
        designation: input.designation?.trim() || 'Training & Placement Officer',
        role: AppRole.tpo,
        accountStatus: AccountStatus.active,
        instituteId,
        tokenVersion: 0,
      },
      select: TPO_SELECT,
    });

    await safeAudit({
      actorId: deanId,
      actorRole: AppRole.dean,
      action: 'DEAN_TPO_CREATED',
      entityType: 'profile',
      entityId: created.id,
      instituteId,
      ipAddress,
      details: { email: created.email, fullName: created.fullName },
    });

    return created;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError(409, 'A user with this email already exists.');
    }
    throw err;
  }
}

export async function updateDeanTpo(
  deanId: string,
  instituteId: string,
  tpoId: string,
  input: DeanUpdateTpoInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.profile.findUnique({
    where: { id: tpoId },
    select: { id: true, role: true, instituteId: true },
  });
  if (!existing || existing.role !== AppRole.tpo) {
    throw new AppError(404, 'TPO account not found.');
  }
  assertSameInstitute(
    instituteId,
    existing.instituteId,
    'You cannot modify a TPO belonging to another institute.'
  );

  const updated = await prisma.profile.update({
    where: { id: tpoId },
    data: {
      ...(input.fullName !== undefined && { fullName: input.fullName.trim() }),
      ...(input.phone !== undefined && { phone: input.phone ? input.phone.trim() : null }),
      ...(input.designation !== undefined && {
        designation: input.designation ? input.designation.trim() : null,
      }),
    },
    select: TPO_SELECT,
  });

  await safeAudit({
    actorId: deanId,
    actorRole: AppRole.dean,
    action: 'DEAN_TPO_UPDATED',
    entityType: 'profile',
    entityId: updated.id,
    instituteId,
    ipAddress,
    details: { fields: Object.keys(input) },
  });

  return updated;
}

export async function updateDeanTpoStatus(
  deanId: string,
  instituteId: string,
  tpoId: string,
  status: 'active' | 'inactive',
  ipAddress: string | null = null
) {
  const existing = await prisma.profile.findUnique({
    where: { id: tpoId },
    select: { id: true, role: true, instituteId: true, accountStatus: true },
  });
  if (!existing || existing.role !== AppRole.tpo) {
    throw new AppError(404, 'TPO account not found.');
  }
  assertSameInstitute(
    instituteId,
    existing.instituteId,
    'You cannot modify a TPO belonging to another institute.'
  );

  const nextStatus = status === 'inactive' ? AccountStatus.inactive : AccountStatus.active;
  const updated = await prisma.profile.update({
    where: { id: tpoId },
    data: {
      accountStatus: nextStatus,
      ...(nextStatus === AccountStatus.inactive ? { tokenVersion: { increment: 1 } } : {}),
    },
    select: TPO_SELECT,
  });

  await safeAudit({
    actorId: deanId,
    actorRole: AppRole.dean,
    action: nextStatus === AccountStatus.inactive ? 'DEAN_TPO_DEACTIVATED' : 'DEAN_TPO_ACTIVATED',
    entityType: 'profile',
    entityId: updated.id,
    instituteId,
    ipAddress,
    details: { previousStatus: existing.accountStatus, newStatus: nextStatus },
  });

  return updated;
}
