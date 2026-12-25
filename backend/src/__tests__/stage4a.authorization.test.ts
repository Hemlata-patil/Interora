// Set isolated test environment variables BEFORE importing app/env
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test-regular-jwt-secret-must-be-long-enough-for-tests-0123456789';
process.env.SUPER_ADMIN_JWT_SECRET =
  process.env.SUPER_ADMIN_JWT_SECRET ||
  'test-super-admin-jwt-secret-distinct-and-long-enough-for-tests-9876543210';
process.env.JWT_EXPIRES_IN = '7d';
process.env.SUPER_ADMIN_JWT_EXPIRES_IN = '8h';
process.env.COOKIE_NAME = 'interora_session';
process.env.SUPER_ADMIN_COOKIE_NAME = 'interora_sa_session';
process.env.REQUIRE_TOKEN_VERSION = 'false';
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/interora_test';
process.env.GROQ_API_KEY = process.env.GROQ_API_KEY || 'test-groq-key';

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { AccountStatus, AppRole } from '@prisma/client';
import { createApp } from '../app';
import prisma from '../services/prisma.service';
import { signToken } from '../utils/jwt';
import * as applicationService from '../services/application.service';
import * as assignmentService from '../services/assignment.service';

// ─────────────────────────────────────────────────────────────────────────────
// Stage 4A Regression Tests — Default-Deny TPO Authorization & UUID Isolation
// ─────────────────────────────────────────────────────────────────────────────

interface TestProfile {
  id: string;
  email: string;
  role: AppRole;
  accountStatus: AccountStatus;
  tokenVersion: number;
  instituteId?: string | null;
  institute?: { status: 'active' | 'inactive' } | null;
}

const TEST_INSTITUTE_ID = crypto.randomUUID();

const TPO_ID = crypto.randomUUID();
const ADMIN_ID = crypto.randomUUID();
const STUDENT_OWNER_ID = crypto.randomUUID();
const STUDENT_OTHER_ID = crypto.randomUUID();
const COMPANY_OWNER_ID = crypto.randomUUID();
const COMPANY_OTHER_ID = crypto.randomUUID();
const FACULTY_ASSIGNED_ID = crypto.randomUUID();
const FACULTY_OTHER_ID = crypto.randomUUID();
const MENTOR_ASSIGNED_ID = crypto.randomUUID();
const MENTOR_OTHER_ID = crypto.randomUUID();
const HOD_ID = crypto.randomUUID();

const EXISTING_APP_ID = crypto.randomUUID();
const EXISTING_ASSIGNMENT_ID = crypto.randomUUID();
const RANDOM_GUESSED_UUID_1 = crypto.randomUUID();
const RANDOM_GUESSED_UUID_2 = crypto.randomUUID();
const SHARED_RECORD_ID = crypto.randomUUID();

const PROFILES = new Map<string, TestProfile>([
  [TPO_ID, { id: TPO_ID, email: 'tpo@inst.test', role: AppRole.tpo, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: TEST_INSTITUTE_ID, institute: { status: 'active' } }],
  [ADMIN_ID, { id: ADMIN_ID, email: 'admin@inst.test', role: AppRole.admin, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: TEST_INSTITUTE_ID, institute: { status: 'active' } }],
  [STUDENT_OWNER_ID, { id: STUDENT_OWNER_ID, email: 'student1@inst.test', role: AppRole.student, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: TEST_INSTITUTE_ID, institute: { status: 'active' } }],
  [STUDENT_OTHER_ID, { id: STUDENT_OTHER_ID, email: 'student2@inst.test', role: AppRole.student, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: TEST_INSTITUTE_ID, institute: { status: 'active' } }],
  [COMPANY_OWNER_ID, { id: COMPANY_OWNER_ID, email: 'comp1@corp.test', role: AppRole.company, accountStatus: AccountStatus.active, tokenVersion: 0 }],
  [COMPANY_OTHER_ID, { id: COMPANY_OTHER_ID, email: 'comp2@corp.test', role: AppRole.company, accountStatus: AccountStatus.active, tokenVersion: 0 }],
  [FACULTY_ASSIGNED_ID, { id: FACULTY_ASSIGNED_ID, email: 'fac1@inst.test', role: AppRole.faculty, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: TEST_INSTITUTE_ID, institute: { status: 'active' } }],
  [FACULTY_OTHER_ID, { id: FACULTY_OTHER_ID, email: 'fac2@inst.test', role: AppRole.faculty, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: TEST_INSTITUTE_ID, institute: { status: 'active' } }],
  [MENTOR_ASSIGNED_ID, { id: MENTOR_ASSIGNED_ID, email: 'mentor1@corp.test', role: AppRole.mentor, accountStatus: AccountStatus.active, tokenVersion: 0 }],
  [MENTOR_OTHER_ID, { id: MENTOR_OTHER_ID, email: 'mentor2@corp.test', role: AppRole.mentor, accountStatus: AccountStatus.active, tokenVersion: 0 }],
  [HOD_ID, { id: HOD_ID, email: 'hod@inst.test', role: AppRole.hod, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: TEST_INSTITUTE_ID, institute: { status: 'active' } }],
]);

const SAMPLE_APPLICATION = {
  id: EXISTING_APP_ID,
  internshipId: crypto.randomUUID(),
  studentId: STUDENT_OWNER_ID,
  coverLetter: 'Interested',
  resumeUrl: null,
  status: 'pending',
  facultyRating: null,
  facultyFeedback: null,
  facultyReviewedAt: null,
  facultyReviewedById: null,
  allocatorMatchScore: null,
  allocatorScoreBreakdown: null,
  companyRemarks: null,
  appliedAt: new Date(),
  updatedAt: new Date(),
  internship: {
    id: crypto.randomUUID(),
    companyId: COMPANY_OWNER_ID,
    title: 'Software Intern',
    industryDomain: 'Tech',
    location: 'Remote',
    workMode: 'remote',
    internshipType: 'summer',
    duration: '12 weeks',
    stipend: '25000',
    status: 'open',
    applicationDeadline: new Date(),
    vacancies: 2,
    company: { id: COMPANY_OWNER_ID, companyName: 'Acme Corp', industryDomain: 'Tech', website: null },
  },
  student: {
    id: STUDENT_OWNER_ID,
    studentId: 'STU-001',
    course: 'B.Tech',
    batchYear: 2027,
    batchDivision: 'A',
    currentSemester: 6,
    cgpa: 8.5,
    skills: ['TypeScript'],
    resumeUrl: null,
    department: { id: crypto.randomUUID(), code: 'CSE', name: 'Computer Science', instituteId: TEST_INSTITUTE_ID },
    profile: { id: STUDENT_OWNER_ID, fullName: 'Student One', email: 'student1@inst.test', phone: null, avatarUrl: null },
  },
};

const SAMPLE_ASSIGNMENT = {
  id: EXISTING_ASSIGNMENT_ID,
  applicationId: EXISTING_APP_ID,
  studentId: STUDENT_OWNER_ID,
  companyId: COMPANY_OWNER_ID,
  internshipId: SAMPLE_APPLICATION.internshipId,
  facultyMentorId: FACULTY_ASSIGNED_ID,
  industryMentorId: MENTOR_ASSIGNED_ID,
  startDate: new Date(),
  endDate: new Date(),
  actualCompletionDate: null,
  status: 'active',
  terminationReason: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  student: SAMPLE_APPLICATION.student,
  internship: { id: SAMPLE_APPLICATION.internshipId, title: 'Software Intern' },
  company: { id: COMPANY_OWNER_ID, companyName: 'Acme Corp' },
  facultyMentor: { id: FACULTY_ASSIGNED_ID, employeeId: 'FAC-1', designation: 'Professor' },
  industryMentor: { id: MENTOR_ASSIGNED_ID, designation: 'Lead Engineer' },
};

function makeSessionCookie(profileId: string): string {
  const p = PROFILES.get(profileId)!;
  const token = signToken({
    sub: p.id,
    email: p.email,
    role: p.role,
    tokenVersion: p.tokenVersion,
  });
  return `interora_session=${token}`;
}

async function apiGet(baseUrl: string, route: string, cookie?: string) {
  const res = await fetch(`${baseUrl}${route}`, {
    method: 'GET',
    headers: cookie ? { Cookie: cookie } : undefined,
  });
  const body = (await res.json()) as { success: boolean; message?: string; data?: any };
  return { status: res.status, body };
}

describe('Stage 4A — TPO Default-Deny Authorization & UUID Guessing Protection', () => {
  let server: http.Server;
  let baseUrl: string;
  let dbLookupCountForTarget = 0;

  const origProfileFindUnique = prisma.profile.findUnique;
  const origInstituteFindUnique = prisma.institute.findUnique;
  const origAppFindUnique = prisma.studentApplication.findUnique;
  const origAssignFindUnique = prisma.internshipAssignment.findUnique;
  const origAssignFindMany = prisma.internshipAssignment.findMany;
  const origAttendanceFindUnique = prisma.attendanceRecord.findUnique;
  const origTaskFindUnique = prisma.task.findUnique;
  const origMilestoneFindUnique = prisma.milestone.findUnique;
  const origWorkLogFindUnique = prisma.workLog.findUnique;
  const origWeeklyReportFindUnique = prisma.weeklyReport.findUnique;
  const origEvaluationFindUnique = prisma.evaluation.findUnique;
  const origHealthScoreFindUnique = prisma.healthScoreSnapshot.findUnique;
  const origRiskFlagFindUnique = prisma.riskFlag.findUnique;
  const origPpoFindUnique = prisma.pPOOffer.findUnique;
  const origCertFindUnique = prisma.certificate.findUnique;
  const origProgressFindUnique = prisma.studentLearningProgress.findUnique;
  const origReadinessFindUnique = prisma.placementReadinessSnapshot.findUnique;

  before(async () => {
    (prisma.profile as any).findUnique = async ({ where }: any) => {
      if (where?.id) return PROFILES.get(where.id) ?? null;
      return null;
    };

    (prisma.institute as any).findUnique = async ({ where }: any) => {
      if (where?.id === TEST_INSTITUTE_ID) return { id: TEST_INSTITUTE_ID, status: 'active' };
      return null;
    };

    (prisma.studentApplication as any).findUnique = async ({ where }: any) => {
      dbLookupCountForTarget += 1;
      if (where?.id === EXISTING_APP_ID) return SAMPLE_APPLICATION;
      return null;
    };

    (prisma.internshipAssignment as any).findUnique = async ({ where }: any) => {
      dbLookupCountForTarget += 1;
      if (where?.id === EXISTING_ASSIGNMENT_ID) return SAMPLE_ASSIGNMENT;
      return null;
    };

    (prisma.internshipAssignment as any).findMany = async () => [SAMPLE_ASSIGNMENT];

    const sharedAssignmentRecord = {
      id: SHARED_RECORD_ID,
      studentId: STUDENT_OWNER_ID,
      companyId: COMPANY_OWNER_ID,
      assignmentId: EXISTING_ASSIGNMENT_ID,
      assignment: {
        id: EXISTING_ASSIGNMENT_ID,
        studentId: STUDENT_OWNER_ID,
        companyId: COMPANY_OWNER_ID,
        facultyMentorId: FACULTY_ASSIGNED_ID,
        industryMentorId: MENTOR_ASSIGNED_ID,
      },
      student: { departmentId: crypto.randomUUID() },
    };

    (prisma.attendanceRecord as any).findUnique = async () => sharedAssignmentRecord;
    (prisma.task as any).findUnique = async () => sharedAssignmentRecord;
    (prisma.milestone as any).findUnique = async () => sharedAssignmentRecord;
    (prisma.workLog as any).findUnique = async () => sharedAssignmentRecord;
    (prisma.weeklyReport as any).findUnique = async () => sharedAssignmentRecord;
    (prisma.evaluation as any).findUnique = async () => sharedAssignmentRecord;
    (prisma.healthScoreSnapshot as any).findUnique = async () => sharedAssignmentRecord;
    (prisma.riskFlag as any).findUnique = async () => sharedAssignmentRecord;
    (prisma.pPOOffer as any).findUnique = async () => sharedAssignmentRecord;
    (prisma.certificate as any).findUnique = async () => sharedAssignmentRecord;
    (prisma.studentLearningProgress as any).findUnique = async () => sharedAssignmentRecord;
    (prisma.placementReadinessSnapshot as any).findUnique = async () => sharedAssignmentRecord;

    const app = createApp();
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  beforeEach(() => {
    dbLookupCountForTarget = 0;
  });

  after(async () => {
    (prisma.profile as any).findUnique = origProfileFindUnique;
    (prisma.institute as any).findUnique = origInstituteFindUnique;
    (prisma.studentApplication as any).findUnique = origAppFindUnique;
    (prisma.internshipAssignment as any).findUnique = origAssignFindUnique;
    (prisma.internshipAssignment as any).findMany = origAssignFindMany;
    (prisma.attendanceRecord as any).findUnique = origAttendanceFindUnique;
    (prisma.task as any).findUnique = origTaskFindUnique;
    (prisma.milestone as any).findUnique = origMilestoneFindUnique;
    (prisma.workLog as any).findUnique = origWorkLogFindUnique;
    (prisma.weeklyReport as any).findUnique = origWeeklyReportFindUnique;
    (prisma.evaluation as any).findUnique = origEvaluationFindUnique;
    (prisma.healthScoreSnapshot as any).findUnique = origHealthScoreFindUnique;
    (prisma.riskFlag as any).findUnique = origRiskFlagFindUnique;
    (prisma.pPOOffer as any).findUnique = origPpoFindUnique;
    (prisma.certificate as any).findUnique = origCertFindUnique;
    (prisma.studentLearningProgress as any).findUnique = origProgressFindUnique;
    (prisma.placementReadinessSnapshot as any).findUnique = origReadinessFindUnique;

    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('1. Blocks TPO from reading existing or guessed application records via GET /api/applications/:id', async () => {
    const tpoCookie = makeSessionCookie(TPO_ID);
    const hodCookie = makeSessionCookie(HOD_ID);

    // Existing record UUID
    const resExisting = await apiGet(baseUrl, `/api/applications/${EXISTING_APP_ID}`, tpoCookie);
    assert.equal(resExisting.status, 403);
    assert.equal(resExisting.body.data, undefined);

    // Random non-existent UUID guess must also return 403 (no 404 oracle) and avoid DB record lookup
    const resGuess = await apiGet(baseUrl, `/api/applications/${RANDOM_GUESSED_UUID_1}`, tpoCookie);
    assert.equal(resGuess.status, 403);
    assert.equal(resGuess.body.data, undefined);
    assert.equal(dbLookupCountForTarget, 0);

    // Unpermitted roles (e.g. hod) also fail closed
    const resHod = await apiGet(baseUrl, `/api/applications/${EXISTING_APP_ID}`, hodCookie);
    assert.equal(resHod.status, 403);
  });

  it('2. Preserves legitimate student, company, and admin permissions on GET /api/applications/:id', async () => {
    const resStudentOwner = await apiGet(
      baseUrl,
      `/api/applications/${EXISTING_APP_ID}`,
      makeSessionCookie(STUDENT_OWNER_ID)
    );
    assert.equal(resStudentOwner.status, 200);
    assert.equal(resStudentOwner.body.data.id, EXISTING_APP_ID);

    const resStudentOther = await apiGet(
      baseUrl,
      `/api/applications/${EXISTING_APP_ID}`,
      makeSessionCookie(STUDENT_OTHER_ID)
    );
    assert.equal(resStudentOther.status, 404);

    const resCompanyOwner = await apiGet(
      baseUrl,
      `/api/applications/${EXISTING_APP_ID}`,
      makeSessionCookie(COMPANY_OWNER_ID)
    );
    assert.equal(resCompanyOwner.status, 200);

    const resCompanyOther = await apiGet(
      baseUrl,
      `/api/applications/${EXISTING_APP_ID}`,
      makeSessionCookie(COMPANY_OTHER_ID)
    );
    assert.equal(resCompanyOther.status, 403);

    const resAdmin = await apiGet(
      baseUrl,
      `/api/applications/${EXISTING_APP_ID}`,
      makeSessionCookie(ADMIN_ID)
    );
    assert.equal(resAdmin.status, 200);
  });

  it('3. Blocks TPO from reading assignments or guessing UUIDs via GET /api/assignments*', async () => {
    const tpoCookie = makeSessionCookie(TPO_ID);
    const hodCookie = makeSessionCookie(HOD_ID);

    const resList = await apiGet(baseUrl, '/api/assignments', tpoCookie);
    assert.equal(resList.status, 403);

    const resExisting = await apiGet(baseUrl, `/api/assignments/${EXISTING_ASSIGNMENT_ID}`, tpoCookie);
    assert.equal(resExisting.status, 403);
    assert.equal(resExisting.body.data, undefined);

    const resGuess = await apiGet(baseUrl, `/api/assignments/${RANDOM_GUESSED_UUID_2}`, tpoCookie);
    assert.equal(resGuess.status, 403);
    assert.equal(resGuess.body.data, undefined);
    assert.equal(dbLookupCountForTarget, 0);

    const resHod = await apiGet(baseUrl, `/api/assignments/${EXISTING_ASSIGNMENT_ID}`, hodCookie);
    assert.equal(resHod.status, 403);
  });

  it('4. Preserves legitimate student, company, faculty, mentor, and admin permissions on GET /api/assignments/:id', async () => {
    for (const allowedId of [
      STUDENT_OWNER_ID,
      COMPANY_OWNER_ID,
      FACULTY_ASSIGNED_ID,
      MENTOR_ASSIGNED_ID,
      ADMIN_ID,
    ]) {
      const res = await apiGet(
        baseUrl,
        `/api/assignments/${EXISTING_ASSIGNMENT_ID}`,
        makeSessionCookie(allowedId)
      );
      assert.equal(res.status, 200, `Expected 200 for allowed profile ${allowedId}`);
    }

    for (const forbiddenId of [
      STUDENT_OTHER_ID,
      COMPANY_OTHER_ID,
      FACULTY_OTHER_ID,
      MENTOR_OTHER_ID,
    ]) {
      const res = await apiGet(
        baseUrl,
        `/api/assignments/${EXISTING_ASSIGNMENT_ID}`,
        makeSessionCookie(forbiddenId)
      );
      assert.equal(res.status, 403, `Expected 403 for out-of-scope profile ${forbiddenId}`);
    }
  });

  it('5. Enforces default-deny (403) at the service layer even if invoked directly for TPO', async () => {
    const tpoUser = { id: TPO_ID, role: 'tpo' };

    await assert.rejects(
      () => applicationService.getApplicationById(EXISTING_APP_ID, tpoUser),
      (err: any) => err?.statusCode === 403
    );
    await assert.rejects(
      () => applicationService.getApplicationById(RANDOM_GUESSED_UUID_1, tpoUser),
      (err: any) => err?.statusCode === 403
    );
    await assert.rejects(
      () => applicationService.getPostingApplications(SAMPLE_APPLICATION.internshipId, tpoUser),
      (err: any) => err?.statusCode === 403
    );
    await assert.rejects(
      () => applicationService.updateApplicationStatus(EXISTING_APP_ID, { status: 'selected' }, tpoUser),
      (err: any) => err?.statusCode === 403
    );

    await assert.rejects(
      () => assignmentService.getAssignmentById(EXISTING_ASSIGNMENT_ID, tpoUser),
      (err: any) => err?.statusCode === 403
    );
    await assert.rejects(
      () => assignmentService.getAssignmentById(RANDOM_GUESSED_UUID_2, tpoUser),
      (err: any) => err?.statusCode === 403
    );
    await assert.rejects(
      () => assignmentService.updateAssignment(EXISTING_ASSIGNMENT_ID, {}, tpoUser),
      (err: any) => err?.statusCode === 403
    );
    await assert.rejects(
      () => assignmentService.updateAssignmentStatus(EXISTING_ASSIGNMENT_ID, { status: 'completed' }, tpoUser),
      (err: any) => err?.statusCode === 403
    );
    await assert.rejects(
      () => assignmentService.deleteAssignment(EXISTING_ASSIGNMENT_ID, tpoUser),
      (err: any) => err?.statusCode === 403
    );

    assert.equal(dbLookupCountForTarget, 0);
  });

  it('6. Confirms TPO receives 403 across all sibling operational ID endpoints and /api/admin/*', async () => {
    const tpoCookie = makeSessionCookie(TPO_ID);

    const siblingGetRoutes = [
      `/api/attendance/${SHARED_RECORD_ID}`,
      `/api/attendance/summary/${EXISTING_ASSIGNMENT_ID}`,
      `/api/assignments/${EXISTING_ASSIGNMENT_ID}/attendance`,
      `/api/tasks/${SHARED_RECORD_ID}`,
      `/api/milestones/${SHARED_RECORD_ID}`,
      `/api/work-logs/${SHARED_RECORD_ID}`,
      `/api/weekly-reports/${SHARED_RECORD_ID}`,
      `/api/evaluations/${SHARED_RECORD_ID}`,
      `/api/health-scores/${SHARED_RECORD_ID}`,
      `/api/risk-flags/${SHARED_RECORD_ID}`,
      `/api/ppo-offers/${SHARED_RECORD_ID}`,
      `/api/certificates/${SHARED_RECORD_ID}`,
      `/api/certificates/${SHARED_RECORD_ID}/logs`,
      `/api/learning-progress/${SHARED_RECORD_ID}`,
      `/api/placement-readiness/${SHARED_RECORD_ID}`,
      `/api/admin/companies`,
      `/api/admin/users`,
      `/api/admin/metrics`,
      `/api/admin/applications`,
    ];

    for (const route of siblingGetRoutes) {
      const res = await apiGet(baseUrl, route, tpoCookie);
      assert.equal(res.status, 403, `Expected HTTP 403 for TPO on ${route}, got ${res.status}`);
    }
  });
});
