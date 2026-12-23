import prisma from './prisma.service';
import { AppError } from '../middleware/errorHandler';
import bcrypt from 'bcryptjs';

const BCRYPT_ROUNDS = 10;
const HOD_CACHE_TTL_MS = 30_000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const hodCache = new Map<string, CacheEntry<unknown>>();
const inflightQueries = new Map<string, Promise<unknown>>();

function getCacheKey(hodId: string, scope: string): string {
  return `${hodId}:${scope}`;
}

async function getCachedOrLoad<T>(
  hodId: string,
  scope: string,
  loader: () => Promise<T>,
  forceRefresh = false
): Promise<T> {
  const key = getCacheKey(hodId, scope);

  if (!forceRefresh) {
    const cached = hodCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as T;
    }
  }

  const inflight = inflightQueries.get(key);
  if (inflight && !forceRefresh) {
    return inflight as Promise<T>;
  }

  const promise = (async () => {
    try {
      const result = await loader();
      hodCache.set(key, {
        value: result,
        expiresAt: Date.now() + HOD_CACHE_TTL_MS,
      });
      return result;
    } finally {
      inflightQueries.delete(key);
    }
  })();

  inflightQueries.set(key, promise);
  return promise;
}

export function invalidateHodCache(hodId: string): void {
  const prefix = `${hodId}:`;
  for (const key of hodCache.keys()) {
    if (key.startsWith(prefix)) {
      hodCache.delete(key);
    }
  }
}

export async function getDashboardMetrics(
  hodId: string,
  instituteId: string,
  forceRefresh = false
) {
  return getCachedOrLoad(
    hodId,
    `${instituteId}:dashboard`,
    async () => {
      const rows = await prisma.$queryRaw<
        Array<{
          departmentName: string;
          totalFaculty: number;
          totalStudents: number;
          unassignedStudents: number;
          totalInterns: number;
          activeInternships: number;
        }>
      >`
        SELECT
          d.name AS "departmentName",
          (SELECT COUNT(*)::int FROM faculty_profiles fp WHERE fp.department_id = d.id) AS "totalFaculty",
          (SELECT COUNT(*)::int FROM student_profiles sp WHERE sp.department_id = d.id) AS "totalStudents",
          (SELECT COUNT(*)::int FROM student_profiles sp
            WHERE sp.department_id = d.id
              AND NOT EXISTS (
                SELECT 1 FROM faculty_student_assignments fsa
                WHERE fsa.student_id = sp.id AND LOWER(fsa.status) = 'active'
              )
          ) AS "unassignedStudents",
          (SELECT COUNT(*)::int FROM student_profiles sp
            WHERE sp.department_id = d.id
              AND EXISTS (SELECT 1 FROM internship_assignments ia WHERE ia.student_id = sp.id)
          ) AS "totalInterns",
          (SELECT COUNT(*)::int FROM internship_assignments ia
            JOIN student_profiles sp ON sp.id = ia.student_id
            WHERE ia.status = 'active' AND sp.department_id = d.id
          ) AS "activeInternships"
        FROM departments d
        JOIN institutes i ON i.id = d.institute_id AND i.status = 'active'
        WHERE d.head_of_department_id = ${hodId}::uuid
          AND d.institute_id = ${instituteId}::uuid
        LIMIT 1
      `;

      const row = rows[0];
      if (!row) {
        throw new AppError(404, 'HOD is not assigned to any department.');
      }

      const totalStudents = Number(row.totalStudents) || 0;
      const unassignedStudents = Number(row.unassignedStudents) || 0;

      return {
        totalFaculty: Number(row.totalFaculty) || 0,
        totalStudents,
        unassignedStudents,
        assignedStudents: Math.max(0, totalStudents - unassignedStudents),
        totalInterns: Number(row.totalInterns) || 0,
        activeInternships: Number(row.activeInternships) || 0,
        departmentName: row.departmentName,
      };
    },
    forceRefresh
  );
}

export async function getDepartmentFaculty(
  hodId: string,
  instituteId: string,
  forceRefresh = false
) {
  return getCachedOrLoad(
    hodId,
    `${instituteId}:faculty`,
    async () => {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string | null;
          facultyId: string | null;
          departmentId: string | null;
          designation: string | null;
          cabinLocation: string | null;
          officePhone: string | null;
          createdAt: Date | null;
          updatedAt: Date | null;
          fullName: string | null;
          email: string | null;
          accountStatus: string | null;
        }>
      >`
        SELECT
          fp.id,
          fp.faculty_id AS "facultyId",
          fp.department_id AS "departmentId",
          fp.designation,
          fp.cabin_location AS "cabinLocation",
          fp.office_phone AS "officePhone",
          fp.created_at AS "createdAt",
          fp.updated_at AS "updatedAt",
          p.full_name AS "fullName",
          p.email,
          p.account_status::text AS "accountStatus"
        FROM departments d
        JOIN institutes i ON i.id = d.institute_id AND i.status = 'active'
        LEFT JOIN faculty_profiles fp ON fp.department_id = d.id
        LEFT JOIN profiles p ON p.id = fp.id
        WHERE d.head_of_department_id = ${hodId}::uuid
          AND d.institute_id = ${instituteId}::uuid
        ORDER BY p.full_name ASC NULLS LAST
      `;

      if (rows.length === 0) {
        throw new AppError(404, 'No department assigned.');
      }

      return rows
        .filter((r) => r.id !== null)
        .map((r) => ({
          id: r.id!,
          facultyId: r.facultyId!,
          departmentId: r.departmentId!,
          designation: r.designation!,
          cabinLocation: r.cabinLocation,
          officePhone: r.officePhone,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          profile: {
            fullName: r.fullName!,
            email: r.email!,
            accountStatus: r.accountStatus!,
          },
        }));
    },
    forceRefresh
  );
}

export async function getDepartmentStudents(
  hodId: string,
  instituteId: string,
  forceRefresh = false
) {
  return getCachedOrLoad(
    hodId,
    `${instituteId}:students`,
    async () => {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string | null;
          studentId: string | null;
          departmentId: string | null;
          course: string | null;
          batchYear: string | null;
          batchDivision: string | null;
          currentSemester: string | null;
          fullName: string | null;
          email: string | null;
          facultyMappings: unknown;
        }>
      >`
        SELECT
          sp.id,
          sp.student_id AS "studentId",
          sp.department_id AS "departmentId",
          sp.course,
          sp.batch_year AS "batchYear",
          sp.batch_division AS "batchDivision",
          sp.current_semester AS "currentSemester",
          p.full_name AS "fullName",
          p.email,
          COALESCE(fm.mappings, '[]'::json) AS "facultyMappings"
        FROM departments d
        JOIN institutes i ON i.id = d.institute_id AND i.status = 'active'
        LEFT JOIN student_profiles sp ON sp.department_id = d.id
        LEFT JOIN profiles p ON p.id = sp.id
        LEFT JOIN LATERAL (
          SELECT json_agg(
            json_build_object(
              'id', fsa.id,
              'facultyId', fsa.faculty_id,
              'studentId', fsa.student_id,
              'assignedAt', fsa.assigned_at,
              'status', fsa.status,
              'faculty', json_build_object(
                'id', fp.id,
                'facultyId', fp.faculty_id,
                'designation', fp.designation,
                'profile', json_build_object('fullName', fp_prof.full_name)
              )
            )
            ORDER BY (CASE WHEN LOWER(fsa.status) = 'active' THEN 0 ELSE 1 END), fsa.assigned_at DESC
          ) AS mappings
          FROM faculty_student_assignments fsa
          JOIN faculty_profiles fp ON fp.id = fsa.faculty_id
          JOIN profiles fp_prof ON fp_prof.id = fp.id
          WHERE fsa.student_id = sp.id
        ) fm ON sp.id IS NOT NULL
        WHERE d.head_of_department_id = ${hodId}::uuid
          AND d.institute_id = ${instituteId}::uuid
        ORDER BY p.full_name ASC NULLS LAST
      `;

      if (rows.length === 0) {
        throw new AppError(404, 'No department assigned.');
      }

      return rows
        .filter((r) => r.id !== null)
        .map((r) => ({
          id: r.id!,
          studentId: r.studentId!,
          departmentId: r.departmentId!,
          course: r.course!,
          batchYear: r.batchYear!,
          batchDivision: r.batchDivision!,
          currentSemester: r.currentSemester!,
          profile: {
            fullName: r.fullName!,
            email: r.email!,
          },
          facultyMappings: Array.isArray(r.facultyMappings) ? r.facultyMappings : [],
        }));
    },
    forceRefresh
  );
}

export async function getDepartmentInternships(
  hodId: string,
  instituteId: string,
  forceRefresh = false
) {
  return getCachedOrLoad(
    hodId,
    `${instituteId}:internships`,
    async () => {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string | null;
          applicationId: string | null;
          studentId: string | null;
          companyId: string | null;
          internshipId: string | null;
          startDate: Date | null;
          endDate: Date | null;
          status: string | null;
          studentCode: string | null;
          studentFullName: string | null;
          studentEmail: string | null;
          companyName: string | null;
          industryDomain: string | null;
          facultyFullName: string | null;
        }>
      >`
        SELECT
          ia.id,
          ia.application_id AS "applicationId",
          ia.student_id AS "studentId",
          ia.company_id AS "companyId",
          ia.internship_id AS "internshipId",
          ia.start_date AS "startDate",
          ia.end_date AS "endDate",
          ia.status::text AS "status",
          sp.student_id AS "studentCode",
          sp_prof.full_name AS "studentFullName",
          sp_prof.email AS "studentEmail",
          cp.company_name AS "companyName",
          cp.industry_domain AS "industryDomain",
          fp_prof.full_name AS "facultyFullName"
        FROM departments d
        JOIN institutes i ON i.id = d.institute_id AND i.status = 'active'
        LEFT JOIN student_profiles sp ON sp.department_id = d.id
        LEFT JOIN internship_assignments ia ON ia.student_id = sp.id
        LEFT JOIN profiles sp_prof ON sp_prof.id = sp.id
        LEFT JOIN company_profiles cp ON cp.id = ia.company_id
        LEFT JOIN faculty_profiles fp ON fp.id = ia.faculty_mentor_id
        LEFT JOIN profiles fp_prof ON fp_prof.id = fp.id
        WHERE d.head_of_department_id = ${hodId}::uuid
          AND d.institute_id = ${instituteId}::uuid
        ORDER BY ia.created_at DESC NULLS LAST
      `;

      if (rows.length === 0) {
        throw new AppError(404, 'No department assigned.');
      }

      return rows
        .filter((r) => r.id !== null)
        .map((r) => ({
          id: r.id!,
          applicationId: r.applicationId!,
          studentId: r.studentId!,
          companyId: r.companyId!,
          internshipId: r.internshipId!,
          startDate: r.startDate!,
          endDate: r.endDate!,
          status: r.status!,
          student: {
            id: r.studentId!,
            studentId: r.studentCode!,
            profile: {
              fullName: r.studentFullName!,
              email: r.studentEmail!,
            },
          },
          company: {
            companyName: r.companyName!,
            industryDomain: r.industryDomain!,
          },
          facultyMentor: {
            profile: {
              fullName: r.facultyFullName || 'Unassigned',
            },
          },
        }));
    },
    forceRefresh
  );
}

export async function getDashboardOverview(
  hodId: string,
  instituteId: string,
  forceRefresh = false
) {
  const [metrics, students, faculty, internships] = await Promise.all([
    getDashboardMetrics(hodId, instituteId, forceRefresh),
    getDepartmentStudents(hodId, instituteId, forceRefresh),
    getDepartmentFaculty(hodId, instituteId, forceRefresh),
    getDepartmentInternships(hodId, instituteId, forceRefresh),
  ]);

  return { metrics, students, faculty, internships };
}

export async function getDepartmentStudentProgress(
  hodId: string,
  instituteId: string,
  forceRefresh = false
) {
  return getCachedOrLoad(
    hodId,
    `${instituteId}:progress`,
    async () => {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string | null;
          studentId: string | null;
          fullName: string | null;
          email: string | null;
          assignmentId: string | null;
          companyName: string | null;
          facultyMentorName: string | null;
          internshipTitle: string | null;
          totalTasks: number;
          completedTasks: number;
          totalMilestones: number;
          completedMilestones: number;
          totalAttendance: number;
          presentAttendance: number;
          workLogsCount: number;
          avgEvaluationRating: number | null;
        }>
      >`
        SELECT
          sp.id,
          sp.student_id AS "studentId",
          pr.full_name AS "fullName",
          pr.email,
          ia.id AS "assignmentId",
          cp.company_name AS "companyName",
          fp_prof.full_name AS "facultyMentorName",
          ip.title AS "internshipTitle",
          COALESCE(t.total, 0)::int AS "totalTasks",
          COALESCE(t.completed, 0)::int AS "completedTasks",
          COALESCE(m.total, 0)::int AS "totalMilestones",
          COALESCE(m.completed, 0)::int AS "completedMilestones",
          COALESCE(a.total, 0)::int AS "totalAttendance",
          COALESCE(a.present, 0)::int AS "presentAttendance",
          COALESCE(w.total, 0)::int AS "workLogsCount",
          e.avg_rating AS "avgEvaluationRating"
        FROM departments d
        JOIN institutes i ON i.id = d.institute_id AND i.status = 'active'
        LEFT JOIN student_profiles sp ON sp.department_id = d.id
        LEFT JOIN profiles pr ON pr.id = sp.id
        LEFT JOIN LATERAL (
          SELECT ia2.id, ia2.company_id, ia2.faculty_mentor_id, ia2.internship_id
          FROM internship_assignments ia2
          WHERE ia2.student_id = sp.id
          ORDER BY ia2.created_at DESC
          LIMIT 1
        ) ia ON sp.id IS NOT NULL
        LEFT JOIN company_profiles cp ON cp.id = ia.company_id
        LEFT JOIN faculty_profiles fp ON fp.id = ia.faculty_mentor_id
        LEFT JOIN profiles fp_prof ON fp_prof.id = fp.id
        LEFT JOIN internship_postings ip ON ip.id = ia.internship_id
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS total,
                 COUNT(*) FILTER (WHERE status::text IN ('approved', 'completed'))::int AS completed
          FROM tasks WHERE assignment_id = ia.id
        ) t ON ia.id IS NOT NULL
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS total,
                 COUNT(*) FILTER (WHERE status::text IN ('completed', 'verified'))::int AS completed
          FROM milestones WHERE assignment_id = ia.id
        ) m ON ia.id IS NOT NULL
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS total,
                 COUNT(*) FILTER (WHERE status = 'present')::int AS present
          FROM attendance_records WHERE assignment_id = ia.id
        ) a ON ia.id IS NOT NULL
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS total FROM work_logs WHERE assignment_id = ia.id
        ) w ON ia.id IS NOT NULL
        LEFT JOIN LATERAL (
          SELECT ROUND(AVG(overall_rating)::numeric, 1)::float8 AS avg_rating
          FROM evaluations WHERE assignment_id = ia.id
        ) e ON ia.id IS NOT NULL
        WHERE d.head_of_department_id = ${hodId}::uuid
          AND d.institute_id = ${instituteId}::uuid
        ORDER BY (ia.id IS NULL) ASC, pr.full_name ASC NULLS LAST
      `;

      if (rows.length === 0) {
        throw new AppError(404, 'No department assigned.');
      }

      return rows
        .filter((r) => r.id !== null)
        .map((r) => ({
          id: r.id!,
          studentId: r.studentId!,
          profile: {
            fullName: r.fullName!,
            email: r.email!,
          },
          assignments: r.assignmentId
            ? [
              {
                id: r.assignmentId,
                company: { companyName: r.companyName },
                facultyMentor: r.facultyMentorName
                  ? { profile: { fullName: r.facultyMentorName } }
                  : null,
                internship: r.internshipTitle ? { title: r.internshipTitle } : null,
                progressStats: {
                  totalTasks: Number(r.totalTasks) || 0,
                  completedTasks: Number(r.completedTasks) || 0,
                  totalMilestones: Number(r.totalMilestones) || 0,
                  completedMilestones: Number(r.completedMilestones) || 0,
                  totalAttendance: Number(r.totalAttendance) || 0,
                  presentAttendance: Number(r.presentAttendance) || 0,
                  workLogsCount: Number(r.workLogsCount) || 0,
                  avgEvaluationRating:
                    r.avgEvaluationRating !== null ? Number(r.avgEvaluationRating) : null,
                },
              },
            ]
            : [],
        }));
    },
    forceRefresh
  );
}

export async function assignFacultyToStudent(
  hodId: string,
  instituteId: string,
  studentId: string,
  facultyId: string
) {
  const department = await prisma.department.findFirst({
    where: { headOfDepartmentId: hodId, instituteId },
  });
  if (!department) throw new AppError(404, 'No department assigned in your institute.');

  // Validate student is in dept
  const student = await prisma.studentProfile.findFirst({
    where: { id: studentId, departmentId: department.id },
  });
  if (!student) throw new AppError(404, 'Student not found in this department.');

  // Validate faculty is in dept
  const faculty = await prisma.facultyProfile.findFirst({
    where: { id: facultyId, departmentId: department.id },
  });
  if (!faculty) throw new AppError(404, 'Faculty not found in this department.');

  const result = await prisma.$transaction(async (tx) => {
    // Check if the student already has an active assignment with another faculty
    // Mark prior active assignments as 'Inactive' (preserving historical records)
    await tx.facultyStudentAssignment.updateMany({
      where: {
        studentId,
        facultyId: { not: facultyId },
        status: 'Active',
      },
      data: { status: 'Inactive' },
    });

    // Check if assignment with target faculty exists
    const existing = await tx.facultyStudentAssignment.findFirst({
      where: { studentId, facultyId },
    });

    if (existing) {
      if (existing.status !== 'Active') {
        return tx.facultyStudentAssignment.update({
          where: { id: existing.id },
          data: { status: 'Active', assignedAt: new Date() },
        });
      }
      return existing;
    }

    return tx.facultyStudentAssignment.create({
      data: {
        studentId,
        facultyId,
        status: 'Active',
      },
    });
  });

  invalidateHodCache(hodId);
  return result;
}

export interface BulkAssignInput {
  studentIds: string[];
  facultyId: string;
  reassignExisting?: boolean;
}

export async function bulkAssignFacultyToStudents(
  hodId: string,
  instituteId: string,
  input: BulkAssignInput
) {
  const { studentIds, facultyId, reassignExisting = false } = input;

  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    throw new AppError(400, 'studentIds array is required and must not be empty.');
  }

  const department = await prisma.department.findFirst({
    where: { headOfDepartmentId: hodId, instituteId },
  });
  if (!department) throw new AppError(404, 'No department assigned in your institute.');

  // Verify faculty belongs to HOD's department and is active
  const faculty = await prisma.facultyProfile.findFirst({
    where: { id: facultyId, departmentId: department.id },
    include: { profile: { select: { fullName: true, accountStatus: true } } },
  });
  if (!faculty) {
    throw new AppError(404, 'Target faculty member not found in your department.');
  }
  if (faculty.profile?.accountStatus !== 'active') {
    throw new AppError(400, 'Cannot assign students to an inactive faculty member.');
  }

  // Deduplicate requested studentIds
  const uniqueStudentIds = Array.from(new Set(studentIds));

  // Verify all students belong to the HOD's department
  const validStudents = await prisma.studentProfile.findMany({
    where: {
      id: { in: uniqueStudentIds },
      departmentId: department.id,
    },
    select: { id: true },
  });

  if (validStudents.length !== uniqueStudentIds.length) {
    throw new AppError(400, 'One or more selected students do not belong to your department.');
  }

  // Find existing active assignments for these students
  const existingActiveAssignments = await prisma.facultyStudentAssignment.findMany({
    where: {
      studentId: { in: uniqueStudentIds },
      status: 'Active',
    },
    select: { id: true, studentId: true, facultyId: true },
  });

  const studentsWithActiveAssignment = new Set(existingActiveAssignments.map((a) => a.studentId));

  // Determine which students will actually be assigned
  let studentsToProcess: string[] = [];
  if (reassignExisting) {
    studentsToProcess = uniqueStudentIds;
  } else {
    // Only assign currently unassigned students
    studentsToProcess = uniqueStudentIds.filter((id) => !studentsWithActiveAssignment.has(id));
  }

  if (studentsToProcess.length === 0) {
    return {
      totalRequested: uniqueStudentIds.length,
      assignedCount: 0,
      reassignedCount: 0,
      skippedCount: uniqueStudentIds.length,
      facultyName: faculty.profile?.fullName || 'Faculty Member',
      message:
        'All selected students already have active faculty assignments. Explicitly confirm reassignment to change them.',
    };
  }

  // Execute in atomic transaction
  const result = await prisma.$transaction(async (tx) => {
    let reassignedCount = 0;
    let newlyAssignedCount = 0;

    for (const sId of studentsToProcess) {
      const hadPriorAssignment = studentsWithActiveAssignment.has(sId);

      if (hadPriorAssignment) {
        // Reassignment: Preserve assignment history by setting prior active assignments to Inactive
        await tx.facultyStudentAssignment.updateMany({
          where: {
            studentId: sId,
            facultyId: { not: facultyId },
            status: 'Active',
          },
          data: { status: 'Inactive' },
        });
        reassignedCount++;
      } else {
        newlyAssignedCount++;
      }

      // Check if mapping for this student and target faculty already exists
      const existingMapping = await tx.facultyStudentAssignment.findFirst({
        where: { studentId: sId, facultyId },
      });

      if (existingMapping) {
        await tx.facultyStudentAssignment.update({
          where: { id: existingMapping.id },
          data: { status: 'Active', assignedAt: new Date() },
        });
      } else {
        await tx.facultyStudentAssignment.create({
          data: {
            studentId: sId,
            facultyId,
            status: 'Active',
          },
        });
      }
    }

    return {
      totalRequested: uniqueStudentIds.length,
      assignedCount: newlyAssignedCount + reassignedCount,
      newlyAssignedCount,
      reassignedCount,
      skippedCount: uniqueStudentIds.length - studentsToProcess.length,
      facultyName: faculty.profile?.fullName || 'Faculty Member',
      message: `Successfully assigned ${newlyAssignedCount + reassignedCount} students to ${faculty.profile?.fullName}.`,
    };
  });

  invalidateHodCache(hodId);
  return result;
}

export interface CreateFacultyInput {
  name: string;
  email: string;
  designation?: string;
  phone?: string;
  password?: string;
}

export async function createDepartmentFaculty(
  hodId: string,
  instituteId: string,
  input: CreateFacultyInput
) {
  const department = await prisma.department.findFirst({
    where: { headOfDepartmentId: hodId, instituteId },
  });
  if (!department) throw new AppError(404, 'No department assigned in your institute.');

  const cleanEmail = input.email.trim().toLowerCase();

  const existingProfile = await prisma.profile.findUnique({
    where: { email: cleanEmail },
  });
  if (existingProfile) {
    throw new AppError(409, 'An account with this email already exists.');
  }

  if (!input.password || input.password.length < 12) {
    throw new AppError(400, 'A strong password of at least 12 characters is required.');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  const result = await prisma.$transaction(async (tx) => {
    const profile = await tx.profile.create({
      data: {
        email: cleanEmail,
        fullName: input.name.trim(),
        role: 'faculty',
        accountStatus: 'active',
        passwordHash,
        phone: input.phone?.trim() || null,
        instituteId,
      },
    });

    const faculty = await tx.facultyProfile.create({
      data: {
        id: profile.id,
        facultyId: profile.id,
        departmentId: department.id,
        designation: input.designation?.trim() || 'Professor',
      },
    });

    return { profile, faculty };
  });

  invalidateHodCache(hodId);
  return {
    id: result.profile.id,
    name: result.profile.fullName,
    email: result.profile.email,
    instituteId,
  };
}

export async function updateFacultyStatus(
  hodId: string,
  instituteId: string,
  facultyId: string,
  status: 'active' | 'inactive'
) {
  const department = await prisma.department.findFirst({
    where: { headOfDepartmentId: hodId, instituteId },
  });
  if (!department) throw new AppError(404, 'No department assigned in your institute.');

  // Verify faculty belongs to HOD's department and institute
  const faculty = await prisma.facultyProfile.findFirst({
    where: { id: facultyId, departmentId: department.id },
  });
  if (!faculty) throw new AppError(404, 'Faculty not found in your department.');

  const updated = await prisma.profile.update({
    where: { id: facultyId },
    data: {
      accountStatus: status,
      ...(status === 'inactive' ? { tokenVersion: { increment: 1 } } : {}),
    },
  });

  invalidateHodCache(hodId);
  return updated;
}
