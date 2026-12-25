import { Router, Request, Response, NextFunction } from 'express';
import prisma from '../services/prisma.service';
import { authenticate, requireRole } from '../middleware/auth.middleware';
import { AppError } from '../middleware/errorHandler';

// ─────────────────────────────────────────────────────────────────────────────
// TPO Placement Operations Routes — mounted at /api/tpo
// Strictly isolated to authenticated 'tpo' role and DB-backed req.user.instituteId.
// NEVER trusts client-supplied instituteId. Read-only operations only.
// ─────────────────────────────────────────────────────────────────────────────

const tpoRouter = Router();

tpoRouter.use(authenticate, requireRole('tpo'));

function getAuthorizedInstituteId(req: Request): string {
  const instituteId = req.user?.instituteId;
  if (!instituteId) {
    throw new AppError(403, 'TPO account is not assigned to an active institute.');
  }
  return instituteId;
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

    res.json({ success: true, data: profile });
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
          ],
        },
      }),
    ]);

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
        },
      },
    });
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
      isPlaced: s.assignments.length > 0 || s.ppoOffers.length > 0,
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

    const drives = await prisma.internshipPosting.findMany({
      where: {
        status: 'open',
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

// GET /api/tpo/applications
tpoRouter.get('/applications', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const instituteId = getAuthorizedInstituteId(req);
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const applications = await prisma.studentApplication.findMany({
      where: {
        student: { department: { instituteId } },
        ...(status && status !== 'all' ? { status: status as any } : {}),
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

export default tpoRouter;
