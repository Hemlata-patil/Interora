import { Prisma } from '@prisma/client';
import prisma from './prisma.service';
import { AppError } from '../middleware/errorHandler';
import { assertSameInstitute } from '../middleware/auth.middleware';

// ─────────────────────────────────────────────────────────────────────────────
// Department Service — institute-scoped department management & discovery.
// ─────────────────────────────────────────────────────────────────────────────

export interface DepartmentRecord {
  id: string;
  code: string;
  name: string;
  program: string;
  instituteId: string | null;
  headOfDepartmentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateDepartmentInput {
  code: string;
  name: string;
  program?: string;
  headOfDepartmentId?: string | null;
}

export interface UpdateDepartmentInput {
  code?: string;
  name?: string;
  program?: string;
  headOfDepartmentId?: string | null;
}

const DEPARTMENT_SELECT = {
  id: true,
  code: true,
  name: true,
  program: true,
  instituteId: true,
  headOfDepartmentId: true,
  createdAt: true,
  updatedAt: true,
} as const;

async function assertValidDepartmentHod(
  headOfDepartmentId: string,
  instituteId: string
): Promise<void> {
  const hod = await prisma.profile.findUnique({
    where: { id: headOfDepartmentId },
    select: {
      id: true,
      role: true,
      accountStatus: true,
      instituteId: true,
    },
  });
  if (!hod) {
    throw new AppError(404, `Profile with ID '${headOfDepartmentId}' not found.`);
  }
  if (hod.role !== 'hod') {
    throw new AppError(400, 'Assigned head of department must have the hod role.');
  }
  if (hod.accountStatus !== 'active') {
    throw new AppError(400, 'Assigned head of department must be an active account.');
  }
  assertSameInstitute(
    instituteId,
    hod.instituteId,
    'Head of department must belong to the same institute.'
  );
}

/**
 * Lists departments belonging to an institute.
 * Never returns unscoped global department lists across institutes.
 */
export async function listDepartments(options: {
  instituteId: string;
  sortBy?: 'name' | 'code';
  sortOrder?: 'asc' | 'desc';
  requireActiveInstitute?: boolean;
}): Promise<DepartmentRecord[]> {
  const orderField = options.sortBy === 'code' ? 'code' : 'name';
  const orderDirection = options.sortOrder === 'desc' ? 'desc' : 'asc';

  if (options.requireActiveInstitute) {
    const inst = await prisma.institute.findUnique({
      where: { id: options.instituteId },
      select: { id: true, status: true },
    });
    if (!inst || inst.status !== 'active') {
      throw new AppError(404, 'Active institute not found.');
    }
  }

  return prisma.department.findMany({
    where: { instituteId: options.instituteId },
    select: DEPARTMENT_SELECT,
    orderBy: {
      [orderField]: orderDirection,
    },
  });
}

/**
 * Retrieves a single department by UUID, enforcing caller institute scope.
 */
export async function getDepartmentById(
  id: string,
  callerInstituteId: string
): Promise<DepartmentRecord> {
  const department = await prisma.department.findUnique({
    where: { id },
    select: DEPARTMENT_SELECT,
  });

  if (!department) {
    throw new AppError(404, `Department with ID '${id}' not found.`);
  }

  assertSameInstitute(callerInstituteId, department.instituteId);
  return department;
}

/**
 * Creates a new department within the caller's institute.
 * Uses findFirst({ instituteId, code }) for compatibility before and after
 * Stage 4B-2D replaces global Department.code @unique with @@unique([instituteId, code]).
 */
export async function createDepartment(
  input: CreateDepartmentInput,
  callerInstituteId: string
): Promise<DepartmentRecord> {
  const trimmedCode = input.code.trim().toUpperCase();
  const trimmedName = input.name.trim();
  const program = input.program?.trim() || 'B.Tech';

  const existingInInstitute = await prisma.department.findFirst({
    where: {
      instituteId: callerInstituteId,
      code: trimmedCode,
    },
    select: { id: true },
  });
  if (existingInInstitute) {
    throw new AppError(
      409,
      `Department with code '${trimmedCode}' already exists in this institute.`
    );
  }

  if (input.headOfDepartmentId) {
    await assertValidDepartmentHod(input.headOfDepartmentId, callerInstituteId);
  }

  try {
    return await prisma.department.create({
      data: {
        code: trimmedCode,
        name: trimmedName,
        program,
        instituteId: callerInstituteId,
        headOfDepartmentId: input.headOfDepartmentId ?? null,
      },
      select: DEPARTMENT_SELECT,
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError(
        409,
        `Department with code '${trimmedCode}' already exists. (Cross-institute duplicate codes require Stage 4B-2D composite unique migration.)`
      );
    }
    throw err;
  }
}

/**
 * Updates an existing department within the caller's institute.
 */
export async function updateDepartment(
  id: string,
  input: UpdateDepartmentInput,
  callerInstituteId: string
): Promise<DepartmentRecord> {
  const department = await prisma.department.findUnique({
    where: { id },
    select: DEPARTMENT_SELECT,
  });

  if (!department) {
    throw new AppError(404, `Department with ID '${id}' not found.`);
  }

  assertSameInstitute(callerInstituteId, department.instituteId);

  let codeToUpdate: string | undefined;
  if (input.code !== undefined) {
    const trimmedCode = input.code.trim().toUpperCase();
    if (trimmedCode !== department.code) {
      const codeExists = await prisma.department.findFirst({
        where: {
          instituteId: callerInstituteId,
          code: trimmedCode,
          id: { not: id },
        },
        select: { id: true },
      });
      if (codeExists) {
        throw new AppError(
          409,
          `Department with code '${trimmedCode}' already exists in this institute.`
        );
      }
    }
    codeToUpdate = trimmedCode;
  }

  if (input.headOfDepartmentId) {
    await assertValidDepartmentHod(input.headOfDepartmentId, callerInstituteId);
  }

  try {
    return await prisma.department.update({
      where: { id },
      data: {
        ...(codeToUpdate !== undefined && { code: codeToUpdate }),
        ...(input.name !== undefined && { name: input.name.trim() }),
        ...(input.program !== undefined && { program: input.program.trim() }),
        ...(input.headOfDepartmentId !== undefined && {
          headOfDepartmentId: input.headOfDepartmentId,
        }),
      },
      select: DEPARTMENT_SELECT,
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError(
        409,
        `Department code conflict. (Cross-institute duplicate codes require Stage 4B-2D composite unique migration.)`
      );
    }
    throw err;
  }
}

/**
 * Deletes a department belonging to the caller's institute.
 */
export async function deleteDepartment(
  id: string,
  callerInstituteId: string
): Promise<{ id: string; code: string; name: string }> {
  const department = await prisma.department.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          students: true,
          facultyMembers: true,
        },
      },
    },
  });

  if (!department) {
    throw new AppError(404, `Department with ID '${id}' not found.`);
  }

  assertSameInstitute(callerInstituteId, department.instituteId);

  const studentCount = department._count.students;
  const facultyCount = department._count.facultyMembers;

  if (studentCount > 0 || facultyCount > 0) {
    throw new AppError(
      409,
      `Cannot delete department '${department.name}' (${department.code}) because it is currently assigned to ${studentCount} student(s) and ${facultyCount} faculty member(s).`
    );
  }

  await prisma.department.delete({
    where: { id },
  });

  return {
    id: department.id,
    code: department.code,
    name: department.name,
  };
}
