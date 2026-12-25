import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  AccountStatus,
  ApplicationStatus,
  AppRole,
  InternshipType,
  PostingStatus,
  PriorityLevel,
  WorkMode,
} from '@prisma/client';
import prisma from '../services/prisma.service';
import { authenticate, requireRole } from '../middleware/auth.middleware';
import { AppError } from '../middleware/errorHandler';
import { createAuditLog } from '../services/auditLog.service';
import {
  TPO_READ_ALLOWED_ROLES,
  TPO_TEAM_SUB_ROLES,
  getTpoPermissions,
  hasTpoPermission,
  requireTpoPermission,
  type TpoTeamSubRole,
} from '../utils/tpoPermissions';

// ─────────────────────────────────────────────────────────────────────────────
// TPO Placement Operations & Team Management Routes — mounted at /api/tpo
// Strictly isolated to authorized TPO roles (and read-only Dean) and DB-backed
// req.user.instituteId. NEVER trusts client-supplied instituteId.
// ─────────────────────────────────────────────────────────────────────────────

const tpoRouter = Router();

tpoRouter.use(authenticate, requireRole(...TPO_READ_ALLOWED_ROLES));

const BCRYPT_ROUNDS = 12;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getAuthorizedInstituteId(req: Request): string {
  const instituteId = req.user?.instituteId;
  if (!instituteId) {
    throw new AppError(403, 'TPO account is not assigned to an active institute.');
  }
  return instituteId;
}

function assertValidUuid(value: string, label = 'ID'): void {
  if (!UUID_REGEX.test(value)) {
    throw new AppError(400, `Invalid ${label} format.`);
  }
}

// Valid drive status transitions
const ALLOWED_DRIVE_TRANSITIONS: Record<PostingStatus, PostingStatus[]> = {
  draft: ['open', 'closed', 'archived'],
  open: ['closed', 'archived'],
  closed: ['open', 'archived'],
  archived: [],
};

// Valid TPO application status transitions (strictly prevents invalid/duplicate moves)
const ALLOWED_APPLICATION_TRANSITIONS: Partial<Record<ApplicationStatus, ApplicationStatus[]>> = {
  submitted: ['shortlisted', 'rejected'],
  faculty_review: ['shortlisted', 'rejected'],
  faculty_approved: ['shortlisted', 'rejected'],
  shortlisted: ['selected', 'rejected'],
  // Terminal / non-TPO states (selected, rejected, faculty_rejected, withdrawn) cannot transition
};

const createDriveSchema = z.object({
  companyId: z.string().uuid(),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(10).max(5000),
  industryDomain: z.string().trim().min(2).max(100),
  location: z.string().trim().min(2).max(150).default('Remote / On-site'),
  workMode: z.nativeEnum(WorkMode).default('hybrid'),
  internshipType: z.nativeEnum(InternshipType).default('full_time'),
  duration: z.string().trim().min(2).max(50).default('Full-Time / Drive'),
  stipend: z.string().trim().min(1).max(100),
  eligibility: z.string().trim().min(2).max(255).default('All Eligible'),
  vacancies: z.coerce.number().int().min(1).max(1000).default(1),
  skills: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  applicationDeadline: z.string().datetime({ offset: true }).optional().nullable(),
  startDate: z.string().datetime({ offset: true }).optional().nullable(),
  endDate: z.string().datetime({ offset: true }).optional().nullable(),
  status: z.enum(['draft', 'open']).default('draft'),
});

const updateDriveSchema = createDriveSchema
  .omit({ companyId: true, status: true })
  .partial();

const updateDriveStatusSchema = z.object({
  status: z.nativeEnum(PostingStatus),
});

const updateApplicationStatusSchema = z.object({
  status: z.enum(['shortlisted', 'selected', 'rejected']),
  remarks: z.string().trim().max(1000).optional(),
});

const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(200),
  message: z.string().trim().min(5).max(3000),
  priority: z.nativeEnum(PriorityLevel).default('medium'),
  departmentId: z.string().uuid().optional().nullable(),
});

const tpoSubRoleEnum = z.enum(['tpo_coordinator', 'tpo_staff', 'tpo_viewer']);

const createTeamMemberSchema = z.object({
  fullName: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(255),
  password: z.string().min(12, 'Password must be at least 12 characters.').max(72),
  role: tpoSubRoleEnum,
  phone: z.string().trim().max(30).optional().nullable(),
  designation: z.string().trim().max(150).optional().nullable(),
});

const updateTeamMemberSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  role: tpoSubRoleEnum.optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  designation: z.string().trim().max(150).optional().nullable(),
});

const updateTeamMemberStatusSchema = z.object({
  status: z.enum(['active', 'inactive']),
});

function parseOptionalDate(val: string | null | undefined): Date | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) {
    throw new AppError(400, 'Invalid date value provided.');
  }
  return d;
}

// GET /api/tpo/profile
tpoRouter.get('/profile', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const profile = await prisma.profile.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        designation: true,
        role: true,
        accountStatus: true,
        instituteId: true,
        avatarUrl: true,
        institute: {
          select: {
            id: true,
            code: true,
            name: true,
            domain: true,
            city: true,
            state: true,
            status: true,
          },
        },
      },
    });

    if (!profile || profile.instituteId !== instituteId) {
      throw new AppError(403, 'Access denied.');
    }

    res.json({
      success: true,
      data: {
        ...profile,
        permissions: getTpoPermissions(profile.role),
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/tpo/overview
tpoRouter.get('/overview', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);

    const [
      institute,
      totalStudents,
      eligibleStudents,
      activeDrives,
      totalApplications,
      studentsPlaced,
    ] = await Promise.all([
      prisma.institute.findUnique({
        where: { id: instituteId },
        select: {
          id: true,
          code: true,
          name: true,
          city: true,
          state: true,
          status: true,
        },
      }),
      prisma.studentProfile.count({
        where: { department: { instituteId } },
      }),
      prisma.studentProfile.count({
        where: {
          department: { instituteId },
          profile: { accountStatus: 'active' },
        },
      }),
      prisma.internshipPosting.count({
        where: { status: 'open' },
      }),
      prisma.studentApplication.count({
        where: { student: { department: { instituteId } } },
      }),
      prisma.studentProfile.count({
        where: {
          department: { instituteId },
          OR: [
            { assignments: { some: { status: { in: ['active', 'completed'] } } } },
            { ppoOffers: { some: { studentResponse: 'accepted' } } },
            { applications: { some: { status: 'selected' } } },
          ],
        },
      }),
    ]);

    const placementPercentage =
      totalStudents > 0 ? Math.round((studentsPlaced / totalStudents) * 1000) / 10 : 0;

    res.json({
      success: true,
      data: {
        institute,
        metrics: {
          totalStudents,
          eligibleStudents,
          activeDrives,
          totalApplications,
          studentsPlaced,
          placementPercentage,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/tpo/companies (approved companies for drive creation selector)
tpoRouter.get('/companies', async (req: Request, res: Response, next: NextFunction) => {
  try {
    getAuthorizedInstituteId(req);
    const companies = await prisma.companyProfile.findMany({
      where: { approvalStatus: 'approved' },
      orderBy: { companyName: 'asc' },
      select: {
        id: true,
        companyName: true,
        industryDomain: true,
      },
    });
    res.json({ success: true, data: companies });
  } catch (err) {
    next(err);
  }
});

// GET /api/tpo/students
tpoRouter.get('/students', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const departmentId =
      typeof req.query.departmentId === 'string' && req.query.departmentId !== 'all'
        ? req.query.departmentId.trim()
        : '';

    const students = await prisma.studentProfile.findMany({
      where: {
        department: { instituteId },
        ...(departmentId ? { departmentId } : {}),
        ...(search
          ? {
              OR: [
                { studentId: { contains: search, mode: 'insensitive' } },
                { course: { contains: search, mode: 'insensitive' } },
                { profile: { fullName: { contains: search, mode: 'insensitive' } } },
                { profile: { email: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        studentId: true,
        course: true,
        batchYear: true,
        batchDivision: true,
        currentSemester: true,
        cgpa: true,
        skills: true,
        department: {
          select: { id: true, code: true, name: true },
        },
        profile: {
          select: {
            fullName: true,
            email: true,
            accountStatus: true,
          },
        },
        _count: {
          select: { applications: true },
        },
        assignments: {
          where: { status: { in: ['active', 'completed'] } },
          select: { id: true, status: true },
          take: 1,
        },
        ppoOffers: {
          where: { studentResponse: 'accepted' },
          select: { id: true },
          take: 1,
        },
        applications: {
          where: { status: 'selected' },
          select: { id: true },
          take: 1,
        },
      },
    });

    const formatted = students.map((s) => ({
      id: s.id,
      studentId: s.studentId,
      fullName: s.profile.fullName,
      email: s.profile.email,
      accountStatus: s.profile.accountStatus,
      course: s.course,
      batchYear: s.batchYear,
      batchDivision: s.batchDivision,
      currentSemester: s.currentSemester,
      cgpa: s.cgpa !== null ? Number(s.cgpa) : null,
      skills: s.skills,
      department: s.department,
      applicationCount: s._count.applications,
      isEligible: s.profile.accountStatus === 'active',
      isPlaced: s.assignments.length > 0 || s.ppoOffers.length > 0 || s.applications.length > 0,
    }));

    res.json({ success: true, data: formatted });
  } catch (err) {
    next(err);
  }
});

// GET /api/tpo/drives
tpoRouter.get('/drives', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const statusFilter =
      typeof req.query.status === 'string' && req.query.status !== 'all'
        ? req.query.status.trim()
        : '';

    const validStatuses: PostingStatus[] = ['draft', 'open', 'closed', 'archived'];
    if (statusFilter && !validStatuses.includes(statusFilter as PostingStatus)) {
      throw new AppError(400, 'Invalid drive status filter.');
    }

    const drives = await prisma.internshipPosting.findMany({
      where: {
        ...(statusFilter ? { status: statusFilter as PostingStatus } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { industryDomain: { contains: search, mode: 'insensitive' } },
                { company: { companyName: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        companyId: true,
        title: true,
        description: true,
        industryDomain: true,
        location: true,
        workMode: true,
        internshipType: true,
        duration: true,
        stipend: true,
        eligibility: true,
        vacancies: true,
        skills: true,
        applicationDeadline: true,
        startDate: true,
        endDate: true,
        status: true,
        company: {
          select: {
            companyName: true,
            industryDomain: true,
          },
        },
        _count: {
          select: {
            applications: {
              where: { student: { department: { instituteId } } },
            },
          },
        },
      },
    });

    const formatted = drives.map((d) => ({
      id: d.id,
      companyId: d.companyId,
      title: d.title,
      description: d.description,
      industryDomain: d.industryDomain,
      location: d.location,
      workMode: d.workMode,
      internshipType: d.internshipType,
      duration: d.duration,
      stipend: d.stipend,
      eligibility: d.eligibility,
      vacancies: d.vacancies,
      skills: d.skills,
      applicationDeadline: d.applicationDeadline,
      startDate: d.startDate,
      endDate: d.endDate,
      status: d.status,
      companyName: d.company.companyName,
      instituteApplicationCount: d._count.applications,
    }));

    res.json({ success: true, data: formatted });
  } catch (err) {
    next(err);
  }
});

// POST /api/tpo/drives
tpoRouter.post('/drives', requireTpoPermission('drives:write'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const parsed = createDriveSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.errors.map((e) => e.message).join('; '));
    }

    const input = parsed.data;
    const company = await prisma.companyProfile.findUnique({
      where: { id: input.companyId },
      select: { id: true, companyName: true, approvalStatus: true },
    });
    if (!company || company.approvalStatus !== 'approved') {
      throw new AppError(404, 'Approved company not found.');
    }

    const created = await prisma.internshipPosting.create({
      data: {
        companyId: input.companyId,
        title: input.title,
        description: input.description,
        industryDomain: input.industryDomain,
        location: input.location,
        workMode: input.workMode,
        internshipType: input.internshipType,
        duration: input.duration,
        stipend: input.stipend,
        eligibility: input.eligibility,
        vacancies: input.vacancies,
        skills: input.skills,
        applicationDeadline: parseOptionalDate(input.applicationDeadline) ?? null,
        startDate: parseOptionalDate(input.startDate) ?? null,
        endDate: parseOptionalDate(input.endDate) ?? null,
        status: input.status,
      },
      select: {
        id: true,
        companyId: true,
        title: true,
        description: true,
        industryDomain: true,
        location: true,
        workMode: true,
        internshipType: true,
        duration: true,
        stipend: true,
        eligibility: true,
        vacancies: true,
        skills: true,
        applicationDeadline: true,
        startDate: true,
        endDate: true,
        status: true,
      },
    });

    await createAuditLog({
      actorId: req.user!.id,
      actorRole: 'tpo',
      instituteId,
      action: 'TPO_DRIVE_CREATED',
      entityType: 'internship_posting',
      entityId: created.id,
      details: { title: created.title, companyId: company.id, status: created.status },
    });

    res.status(201).json({
      success: true,
      data: {
        ...created,
        companyName: company.companyName,
        instituteApplicationCount: 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/tpo/drives/:id
tpoRouter.patch('/drives/:id', requireTpoPermission('drives:write'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const id = String(req.params.id || '');
    assertValidUuid(id, 'drive ID');

    const parsed = updateDriveSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.errors.map((e) => e.message).join('; '));
    }

    const existing = await prisma.internshipPosting.findUnique({
      where: { id },
      select: { id: true, status: true, company: { select: { companyName: true } } },
    });
    if (!existing) {
      throw new AppError(404, 'Placement drive not found.');
    }

    const input = parsed.data;
    const updated = await prisma.internshipPosting.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.industryDomain !== undefined ? { industryDomain: input.industryDomain } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.workMode !== undefined ? { workMode: input.workMode } : {}),
        ...(input.internshipType !== undefined ? { internshipType: input.internshipType } : {}),
        ...(input.duration !== undefined ? { duration: input.duration } : {}),
        ...(input.stipend !== undefined ? { stipend: input.stipend } : {}),
        ...(input.eligibility !== undefined ? { eligibility: input.eligibility } : {}),
        ...(input.vacancies !== undefined ? { vacancies: input.vacancies } : {}),
        ...(input.skills !== undefined ? { skills: input.skills } : {}),
        ...(input.applicationDeadline !== undefined
          ? { applicationDeadline: parseOptionalDate(input.applicationDeadline) }
          : {}),
        ...(input.startDate !== undefined ? { startDate: parseOptionalDate(input.startDate) } : {}),
        ...(input.endDate !== undefined ? { endDate: parseOptionalDate(input.endDate) } : {}),
      },
      select: {
        id: true,
        companyId: true,
        title: true,
        description: true,
        industryDomain: true,
        location: true,
        workMode: true,
        internshipType: true,
        duration: true,
        stipend: true,
        eligibility: true,
        vacancies: true,
        skills: true,
        applicationDeadline: true,
        startDate: true,
        endDate: true,
        status: true,
        _count: {
          select: {
            applications: {
              where: { student: { department: { instituteId } } },
            },
          },
        },
      },
    });

    await createAuditLog({
      actorId: req.user!.id,
      actorRole: 'tpo',
      instituteId,
      action: 'TPO_DRIVE_UPDATED',
      entityType: 'internship_posting',
      entityId: updated.id,
      details: { updatedFields: Object.keys(input) },
    });

    res.json({
      success: true,
      data: {
        ...updated,
        companyName: existing.company.companyName,
        instituteApplicationCount: updated._count.applications,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/tpo/drives/:id/status
tpoRouter.patch('/drives/:id/status', requireTpoPermission('drives:write'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const id = String(req.params.id || '');
    assertValidUuid(id, 'drive ID');

    const parsed = updateDriveStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'Invalid target drive status.');
    }

    const existing = await prisma.internshipPosting.findUnique({
      where: { id },
      select: { id: true, status: true, title: true },
    });
    if (!existing) {
      throw new AppError(404, 'Placement drive not found.');
    }

    const nextStatus = parsed.data.status;
    if (existing.status === nextStatus) {
      throw new AppError(409, `Drive is already in '${nextStatus}' status.`);
    }

    const allowed = ALLOWED_DRIVE_TRANSITIONS[existing.status] || [];
    if (!allowed.includes(nextStatus)) {
      throw new AppError(
        400,
        `Cannot transition drive status from '${existing.status}' to '${nextStatus}'.`
      );
    }

    const updated = await prisma.internshipPosting.update({
      where: { id },
      data: { status: nextStatus },
      select: { id: true, status: true, title: true },
    });

    await createAuditLog({
      actorId: req.user!.id,
      actorRole: 'tpo',
      instituteId,
      action: 'TPO_DRIVE_STATUS_UPDATED',
      entityType: 'internship_posting',
      entityId: updated.id,
      details: { previousStatus: existing.status, newStatus: nextStatus },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// GET /api/tpo/applications
tpoRouter.get('/applications', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const driveId = typeof req.query.driveId === 'string' ? req.query.driveId.trim() : '';

    if (driveId && driveId !== 'all') {
      assertValidUuid(driveId, 'drive ID');
    }

    const applications = await prisma.studentApplication.findMany({
      where: {
        student: { department: { instituteId } },
        ...(driveId && driveId !== 'all' ? { internshipId: driveId } : {}),
        ...(status && status !== 'all' ? { status: status as ApplicationStatus } : {}),
        ...(search
          ? {
              OR: [
                { student: { profile: { fullName: { contains: search, mode: 'insensitive' } } } },
                { student: { studentId: { contains: search, mode: 'insensitive' } } },
                { internship: { title: { contains: search, mode: 'insensitive' } } },
                { internship: { company: { companyName: { contains: search, mode: 'insensitive' } } } },
              ],
            }
          : {}),
      },
      orderBy: { appliedAt: 'desc' },
      select: {
        id: true,
        status: true,
        appliedAt: true,
        updatedAt: true,
        companyRemarks: true,
        facultyRating: true,
        allocatorMatchScore: true,
        student: {
          select: {
            studentId: true,
            department: { select: { code: true, name: true } },
            profile: { select: { fullName: true, email: true } },
          },
        },
        internship: {
          select: {
            id: true,
            title: true,
            stipend: true,
            location: true,
            company: { select: { companyName: true } },
          },
        },
      },
    });

    const formatted = applications.map((a) => ({
      id: a.id,
      status: a.status,
      appliedAt: a.appliedAt,
      updatedAt: a.updatedAt,
      companyRemarks: a.companyRemarks,
      facultyRating: a.facultyRating !== null ? Number(a.facultyRating) : null,
      allocatorMatchScore: a.allocatorMatchScore !== null ? Number(a.allocatorMatchScore) : null,
      studentName: a.student.profile.fullName,
      studentEmail: a.student.profile.email,
      studentCode: a.student.studentId,
      departmentCode: a.student.department.code,
      internshipId: a.internship.id,
      internshipTitle: a.internship.title,
      companyName: a.internship.company.companyName,
      stipend: a.internship.stipend,
      location: a.internship.location,
    }));

    res.json({ success: true, data: formatted });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/tpo/applications/:id/status
tpoRouter.patch('/applications/:id/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const id = String(req.params.id || '');
    assertValidUuid(id, 'application ID');

    const parsed = updateApplicationStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.errors.map((e) => e.message).join('; '));
    }

    const { status: nextStatus, remarks } = parsed.data;
    const neededPerm =
      nextStatus === 'shortlisted'
        ? 'applications:shortlist'
        : nextStatus === 'selected'
          ? 'applications:select'
          : 'applications:reject';
    if (!hasTpoPermission(req.user?.role, neededPerm)) {
      throw new AppError(403, `Forbidden: your role cannot set application status to '${nextStatus}'.`);
    }
    if (nextStatus === 'rejected' && (!remarks || remarks.trim().length < 3)) {
      throw new AppError(400, 'A rejection reason of at least 3 characters is required.');
    }

    const existing = await prisma.studentApplication.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        student: {
          select: {
            id: true,
            department: { select: { instituteId: true } },
          },
        },
        internship: { select: { id: true, title: true } },
      },
    });

    if (!existing) {
      throw new AppError(404, 'Application not found.');
    }

    if (existing.student.department.instituteId !== instituteId) {
      throw new AppError(403, 'Cross-institute application access is denied.');
    }

    if (existing.status === nextStatus) {
      throw new AppError(409, `Application is already '${nextStatus}'.`);
    }

    const allowed = ALLOWED_APPLICATION_TRANSITIONS[existing.status] || [];
    if (!allowed.includes(nextStatus)) {
      throw new AppError(
        400,
        `Cannot transition application status from '${existing.status}' to '${nextStatus}'.`
      );
    }

    const updated = await prisma.studentApplication.update({
      where: { id },
      data: {
        status: nextStatus,
        ...(remarks !== undefined ? { companyRemarks: remarks } : {}),
      },
      select: {
        id: true,
        status: true,
        companyRemarks: true,
        updatedAt: true,
      },
    });

    await createAuditLog({
      actorId: req.user!.id,
      actorRole: 'tpo',
      instituteId,
      action: 'TPO_APPLICATION_STATUS_UPDATED',
      entityType: 'student_application',
      entityId: updated.id,
      details: {
        previousStatus: existing.status,
        newStatus: nextStatus,
        remarks: remarks || null,
        internshipId: existing.internship.id,
      },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// GET /api/tpo/announcements (real AuditLog-backed institute broadcast history)
tpoRouter.get('/announcements', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const logs = await prisma.auditLog.findMany({
      where: {
        instituteId,
        action: 'TPO_ANNOUNCEMENT_SENT',
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        details: true,
        createdAt: true,
      },
    });

    const data = logs.map((l) => {
      const d = (l.details || {}) as Record<string, any>;
      return {
        id: l.id,
        title: String(d.title || 'Placement Announcement'),
        message: String(d.message || ''),
        priority: String(d.priority || 'medium'),
        recipientCount: Number(d.recipientCount || 0),
        departmentId: d.departmentId || null,
        createdAt: l.createdAt,
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// POST /api/tpo/announcements (institute-wide broadcast to active students)
tpoRouter.post('/announcements', requireTpoPermission('announcements:write'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const parsed = createAnnouncementSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.errors.map((e) => e.message).join('; '));
    }

    const { title, message, priority, departmentId } = parsed.data;

    if (departmentId) {
      const dept = await prisma.department.findUnique({
        where: { id: departmentId },
        select: { id: true, instituteId: true },
      });
      if (!dept || dept.instituteId !== instituteId) {
        throw new AppError(403, 'Target department does not belong to your institute.');
      }
    }

    const recipients = await prisma.studentProfile.findMany({
      where: {
        department: { instituteId },
        ...(departmentId ? { departmentId } : {}),
        profile: { accountStatus: 'active' },
      },
      select: { id: true },
    });

    if (recipients.length > 0) {
      await prisma.notification.createMany({
        data: recipients.map((r) => ({
          recipientId: r.id,
          category: 'system',
          title,
          message,
          priority,
          actionUrl: '/student/internships',
        })),
      });
    }

    await createAuditLog({
      actorId: req.user!.id,
      actorRole: 'tpo',
      instituteId,
      action: 'TPO_ANNOUNCEMENT_SENT',
      entityType: 'institute',
      entityId: instituteId,
      details: {
        title,
        message,
        priority,
        departmentId: departmentId || null,
        recipientCount: recipients.length,
      },
    });

    res.status(201).json({
      success: true,
      data: {
        title,
        message,
        priority,
        departmentId: departmentId || null,
        recipientCount: recipients.length,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ── Stage 7: TPO Team Management & Activity (Head TPO write, Dean read-only) ─

// GET /api/tpo/team
tpoRouter.get('/team', requireTpoPermission('team:read'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const allowedRoles: AppRole[] = ['tpo', ...(TPO_TEAM_SUB_ROLES as unknown as AppRole[])];
    const targetRoles =
      roleFilter && roleFilter !== 'all' && allowedRoles.includes(roleFilter as AppRole)
        ? [roleFilter as AppRole]
        : allowedRoles;

    const members = await prisma.profile.findMany({
      where: {
        instituteId,
        role: { in: targetRoles },
        ...(statusFilter && statusFilter !== 'all'
          ? { accountStatus: statusFilter as AccountStatus }
          : {}),
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { designation: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        accountStatus: true,
        phone: true,
        designation: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    res.json({
      success: true,
      data: members.map((m) => ({
        ...m,
        permissions: getTpoPermissions(m.role),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/tpo/team/activity
tpoRouter.get('/team/activity', requireTpoPermission('audit:read'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const logs = await prisma.auditLog.findMany({
      where: {
        instituteId,
        actorRole: { in: ['tpo', 'tpo_coordinator', 'tpo_staff', 'tpo_viewer'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        actorId: true,
        actorRole: true,
        action: true,
        entityType: true,
        entityId: true,
        details: true,
        createdAt: true,
      },
    });
    res.json({ success: true, data: logs });
  } catch (err) {
    next(err);
  }
});

// POST /api/tpo/team (Head TPO only)
tpoRouter.post('/team', requireTpoPermission('team:manage'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const parsed = createTeamMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.errors.map((e) => e.message).join('; '));
    }

    const input = parsed.data;
    const cleanEmail = input.email.toLowerCase();

    const existing = await prisma.profile.findUnique({ where: { email: cleanEmail } });
    if (existing) {
      throw new AppError(409, 'An account with this email already exists.');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const created = await prisma.profile.create({
      data: {
        email: cleanEmail,
        fullName: input.fullName,
        role: input.role as AppRole,
        accountStatus: AccountStatus.active,
        passwordHash,
        phone: input.phone || null,
        designation: input.designation || null,
        instituteId,
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        accountStatus: true,
        phone: true,
        designation: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await createAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      instituteId,
      action: 'TPO_TEAM_MEMBER_CREATED',
      entityType: 'profile',
      entityId: created.id,
      details: { memberRole: created.role, email: created.email },
    });

    res.status(201).json({
      success: true,
      data: { ...created, permissions: getTpoPermissions(created.role) },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/tpo/team/:id (Head TPO only)
tpoRouter.patch('/team/:id', requireTpoPermission('team:manage'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const id = String(req.params.id || '');
    assertValidUuid(id, 'team member ID');

    const parsed = updateTeamMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.errors.map((e) => e.message).join('; '));
    }

    const existing = await prisma.profile.findUnique({
      where: { id },
      select: { id: true, role: true, instituteId: true },
    });
    if (!existing) {
      throw new AppError(404, 'Team member not found.');
    }
    if (existing.instituteId !== instituteId) {
      throw new AppError(403, 'Cross-institute team access is denied.');
    }
    if (!TPO_TEAM_SUB_ROLES.includes(existing.role as TpoTeamSubRole)) {
      throw new AppError(403, 'Head TPO can only modify TPO team member accounts.');
    }

    const input = parsed.data;
    const updated = await prisma.profile.update({
      where: { id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.role !== undefined ? { role: input.role as AppRole } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.designation !== undefined ? { designation: input.designation } : {}),
        ...(input.role !== undefined && input.role !== existing.role
          ? { tokenVersion: { increment: 1 } }
          : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        accountStatus: true,
        phone: true,
        designation: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await createAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      instituteId,
      action: 'TPO_TEAM_MEMBER_UPDATED',
      entityType: 'profile',
      entityId: updated.id,
      details: { previousRole: existing.role, newRole: updated.role },
    });

    res.json({
      success: true,
      data: { ...updated, permissions: getTpoPermissions(updated.role) },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/tpo/team/:id/status (Head TPO only)
tpoRouter.patch('/team/:id/status', requireTpoPermission('team:manage'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const id = String(req.params.id || '');
    assertValidUuid(id, 'team member ID');

    const parsed = updateTeamMemberStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'Invalid account status.');
    }

    const existing = await prisma.profile.findUnique({
      where: { id },
      select: { id: true, role: true, instituteId: true, accountStatus: true },
    });
    if (!existing) {
      throw new AppError(404, 'Team member not found.');
    }
    if (existing.instituteId !== instituteId) {
      throw new AppError(403, 'Cross-institute team access is denied.');
    }
    if (!TPO_TEAM_SUB_ROLES.includes(existing.role as TpoTeamSubRole)) {
      throw new AppError(403, 'Head TPO can only change status of TPO team member accounts.');
    }

    const nextStatus = parsed.data.status;
    const updated = await prisma.profile.update({
      where: { id },
      data: {
        accountStatus: nextStatus as AccountStatus,
        ...(nextStatus === 'inactive' ? { tokenVersion: { increment: 1 } } : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        accountStatus: true,
        phone: true,
        designation: true,
        updatedAt: true,
      },
    });

    await createAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      instituteId,
      action: 'TPO_TEAM_MEMBER_STATUS_UPDATED',
      entityType: 'profile',
      entityId: updated.id,
      details: { previousStatus: existing.accountStatus, newStatus: nextStatus },
    });

    res.json({
      success: true,
      data: { ...updated, permissions: getTpoPermissions(updated.role) },
    });
  } catch (err) {
    next(err);
  }
});

export default tpoRouter;
