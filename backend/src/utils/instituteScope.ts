import prisma from '../services/prisma.service';
import { AppError } from '../middleware/errorHandler';
import { assertSameInstitute, requireActiveInstituteId } from '../middleware/auth.middleware';
import type { AuthenticatedUser } from '../types';

export interface ScopedUserContext {
  id: string;
  role: string;
  instituteId?: string | null;
}

/**
 * Resolves the active institute ID for a caller from DB-backed profile context.
 * Falls back to querying profile.instituteId when a service is invoked with a
 * minimal { id, role } context missing instituteId.
 */
export async function resolveCallerActiveInstituteId(user: ScopedUserContext): Promise<string> {
  if (user.instituteId === undefined) {
    const profile = await prisma.profile.findUnique({
      where: { id: user.id },
      select: { id: true, email: true, role: true, instituteId: true },
    });
    if (!profile) {
      throw new AppError(401, 'Account not found. Please log in again.');
    }
    return requireActiveInstituteId({
      id: profile.id,
      email: profile.email,
      role: profile.role as AuthenticatedUser['role'],
      instituteId: profile.instituteId ?? null,
    });
  }
  return requireActiveInstituteId(user as AuthenticatedUser);
}

export async function assertAdminSameInstituteByStudent(
  user: ScopedUserContext,
  studentId: string,
  message = 'Access denied. Student belongs to a different institute.'
): Promise<string> {
  const callerInstituteId = await resolveCallerActiveInstituteId(user);
  const student = await prisma.studentProfile.findUnique({
    where: { id: studentId },
    select: { department: { select: { instituteId: true } } },
  });
  if (!student) {
    throw new AppError(404, 'Student profile not found.');
  }
  assertSameInstitute(callerInstituteId, student.department.instituteId, message);
  return callerInstituteId;
}

export async function assertAdminSameInstituteByAssignment(
  user: ScopedUserContext,
  assignmentId: string,
  message = 'Access denied. Assignment belongs to a different institute.'
): Promise<string> {
  const callerInstituteId = await resolveCallerActiveInstituteId(user);
  const assignment = await prisma.internshipAssignment.findUnique({
    where: { id: assignmentId },
    select: { student: { select: { department: { select: { instituteId: true } } } } },
  });
  if (!assignment) {
    throw new AppError(404, 'Internship assignment not found.');
  }
  assertSameInstitute(callerInstituteId, assignment.student.department.instituteId, message);
  return callerInstituteId;
}

export async function assertAdminSameInstituteByDepartment(
  user: ScopedUserContext,
  departmentId: string,
  message = 'Access denied. Department belongs to a different institute.'
): Promise<string> {
  const callerInstituteId = await resolveCallerActiveInstituteId(user);
  const department = await prisma.department.findUnique({
    where: { id: departmentId },
    select: { instituteId: true },
  });
  if (!department) {
    throw new AppError(404, 'Department not found.');
  }
  assertSameInstitute(callerInstituteId, department.instituteId, message);
  return callerInstituteId;
}
