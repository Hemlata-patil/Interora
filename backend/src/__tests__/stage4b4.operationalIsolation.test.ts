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

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { AccountStatus, AppRole, InstituteStatus } from '@prisma/client';
import { createApp } from '../app';
import prisma from '../services/prisma.service';
import { signToken, signSuperAdminToken } from '../utils/jwt';
import * as chatService from '../services/chat.service';
import * as ppoOfferService from '../services/ppoOffer.service';
import * as certificateService from '../services/certificate.service';
import * as learningResourceService from '../services/learningResource.service';
import * as placementReadinessService from '../services/placementReadiness.service';

// ─────────────────────────────────────────────────────────────────────────────
// Stage 4B-4 — Complete Operational Institute Isolation Regression Suite
// ─────────────────────────────────────────────────────────────────────────────

const INST_A_ID = crypto.randomUUID();
const INST_B_ID = crypto.randomUUID();
const INST_INACTIVE_ID = crypto.randomUUID();
const DEPT_A_ID = crypto.randomUUID();
const DEPT_B_ID = crypto.randomUUID();

const ADMIN_A_ID = crypto.randomUUID();
const ADMIN_B_ID = crypto.randomUUID();
const ADMIN_OFF_ID = crypto.randomUUID();
const STUDENT_A_ID = crypto.randomUUID();
const STUDENT_B_ID = crypto.randomUUID();
const FACULTY_A_ID = crypto.randomUUID();
const TPO_A_ID = crypto.randomUUID();
const SA_ID = crypto.randomUUID();

const ASSIGN_A_ID = crypto.randomUUID();
const ASSIGN_B_ID = crypto.randomUUID();
const CONV_ID = crypto.randomUUID();
const MSG_ID = crypto.randomUUID();
const TASK_B_ID = crypto.randomUUID();
const MILE_B_ID = crypto.randomUUID();
const WORKLOG_B_ID = crypto.randomUUID();
const REPORT_B_ID = crypto.randomUUID();
const EVAL_B_ID = crypto.randomUUID();
const HEALTH_B_ID = crypto.randomUUID();
const PPO_B_ID = crypto.randomUUID();
const CERT_B_ID = crypto.randomUUID();
const COMPANY_ID = crypto.randomUUID();

function makeCookie(id: string, email: string, role: AppRole): string {
  return `interora_session=${signToken({ sub: id, email, role, tokenVersion: 0 })}`;
}

function makeSaCookie(id: string, email: string): string {
  return `interora_sa_session=${signSuperAdminToken({ sub: id, email, role: 'super_admin', tokenVersion: 0 })}`;
}

describe('Stage 4B-4 — Operational Institute Isolation, Chat & Uploads', () => {
  let server: http.Server;
  let baseUrl: string;

  const institutes = new Map<string, any>([
    [INST_A_ID, { id: INST_A_ID, code: 'INST-A', name: 'Inst A', status: InstituteStatus.active }],
    [INST_B_ID, { id: INST_B_ID, code: 'INST-B', name: 'Inst B', status: InstituteStatus.active }],
    [INST_INACTIVE_ID, { id: INST_INACTIVE_ID, code: 'INST-OFF', name: 'Inst Off', status: InstituteStatus.inactive }],
  ]);

  const profiles = new Map<string, any>([
    [ADMIN_A_ID, { id: ADMIN_A_ID, email: 'admin.a@t.local', role: AppRole.admin, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_A_ID, institute: { status: 'active' } }],
    [ADMIN_B_ID, { id: ADMIN_B_ID, email: 'admin.b@t.local', role: AppRole.admin, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_B_ID, institute: { status: 'active' } }],
    [ADMIN_OFF_ID, { id: ADMIN_OFF_ID, email: 'admin.off@t.local', role: AppRole.admin, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_INACTIVE_ID, institute: { status: 'inactive' } }],
    [STUDENT_A_ID, { id: STUDENT_A_ID, email: 'stu.a@t.local', role: AppRole.student, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_A_ID, institute: { status: 'active' } }],
    [STUDENT_B_ID, { id: STUDENT_B_ID, email: 'stu.b@t.local', role: AppRole.student, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_B_ID, institute: { status: 'active' } }],
    [FACULTY_A_ID, { id: FACULTY_A_ID, email: 'fac.a@t.local', role: AppRole.faculty, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_A_ID, institute: { status: 'active' } }],
    [TPO_A_ID, { id: TPO_A_ID, email: 'tpo.a@t.local', role: AppRole.tpo, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_A_ID, institute: { status: 'active' } }],
    [SA_ID, { id: SA_ID, email: 'sa@t.local', role: AppRole.super_admin, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: null, institute: null }],
  ]);

  const students = new Map<string, any>([
    [STUDENT_A_ID, { id: STUDENT_A_ID, departmentId: DEPT_A_ID, department: { instituteId: INST_A_ID } }],
    [STUDENT_B_ID, { id: STUDENT_B_ID, departmentId: DEPT_B_ID, department: { instituteId: INST_B_ID } }],
  ]);

  const assignments = new Map<string, any>([
    [ASSIGN_A_ID, { id: ASSIGN_A_ID, studentId: STUDENT_A_ID, companyId: COMPANY_ID, facultyMentorId: FACULTY_A_ID, industryMentorId: null, student: students.get(STUDENT_A_ID) }],
    [ASSIGN_B_ID, { id: ASSIGN_B_ID, studentId: STUDENT_B_ID, companyId: COMPANY_ID, facultyMentorId: null, industryMentorId: null, student: students.get(STUDENT_B_ID) }],
  ]);

  const saved: Array<[any, string, any]> = [];
  function patch(obj: any, key: string, fn: any) {
    saved.push([obj, key, obj[key]]);
    obj[key] = fn;
  }

  before(async () => {
    patch(prisma.profile, 'findUnique', async ({ where }: any) => profiles.get(where?.id) ?? null);
    patch(prisma.institute, 'findUnique', async ({ where }: any) => institutes.get(where?.id) ?? null);
    patch(prisma.studentProfile, 'findUnique', async ({ where }: any) => students.get(where?.id) ?? null);
    patch(prisma.internshipAssignment, 'findUnique', async ({ where }: any) => assignments.get(where?.id) ?? null);
    patch(prisma.department, 'findMany', async ({ where }: any) =>
      where?.instituteId === INST_A_ID ? [{ id: DEPT_A_ID, code: 'CSE', name: 'CSE', program: 'B.Tech', instituteId: INST_A_ID, headOfDepartmentId: null, createdAt: new Date(), updatedAt: new Date() }] : []
    );
    patch(prisma.internshipPosting, 'findMany', async () => []);
    patch(prisma.facultyStudentAssignment, 'findUnique', async () => null);
    patch(prisma.chatConversation, 'findUnique', async ({ where }: any) =>
      where?.id === CONV_ID
        ? { id: CONV_ID, participants: [{ userId: STUDENT_A_ID }, { userId: FACULTY_A_ID }], messages: [] }
        : null
    );
    patch(prisma.chatConversation, 'findMany', async ({ where }: any) => {
      // Capture that participant filter is ALWAYS enforced (even for admin)
      assert.ok(where?.participants?.some?.userId, 'chat list must always filter by participant userId');
      return [];
    });
    patch(prisma.chatParticipant, 'findUnique', async () => null);
    patch(prisma.chatMessage, 'findUnique', async ({ where }: any) =>
      where?.id === MSG_ID ? { id: MSG_ID, senderId: STUDENT_A_ID, conversationId: CONV_ID } : null
    );
    patch(prisma.task, 'findUnique', async ({ where }: any) =>
      where?.id === TASK_B_ID ? { id: TASK_B_ID, assignmentId: ASSIGN_B_ID, assignment: assignments.get(ASSIGN_B_ID) } : null
    );
    patch(prisma.milestone, 'findUnique', async ({ where }: any) =>
      where?.id === MILE_B_ID ? { id: MILE_B_ID, assignmentId: ASSIGN_B_ID, assignment: assignments.get(ASSIGN_B_ID) } : null
    );
    patch(prisma.workLog, 'findUnique', async ({ where }: any) =>
      where?.id === WORKLOG_B_ID ? { id: WORKLOG_B_ID, assignmentId: ASSIGN_B_ID, assignment: assignments.get(ASSIGN_B_ID) } : null
    );
    patch(prisma.weeklyReport, 'findUnique', async ({ where }: any) =>
      where?.id === REPORT_B_ID ? { id: REPORT_B_ID, assignmentId: ASSIGN_B_ID, startDate: new Date(), endDate: new Date(), assignment: assignments.get(ASSIGN_B_ID) } : null
    );
    patch(prisma.evaluation, 'findUnique', async ({ where }: any) =>
      where?.id === EVAL_B_ID ? { id: EVAL_B_ID, assignmentId: ASSIGN_B_ID, status: 'draft', evaluatedById: FACULTY_A_ID, assignment: assignments.get(ASSIGN_B_ID) } : null
    );
    patch(prisma.healthScoreSnapshot, 'findUnique', async ({ where }: any) =>
      where?.id === HEALTH_B_ID ? { id: HEALTH_B_ID, assignmentId: ASSIGN_B_ID, assignment: assignments.get(ASSIGN_B_ID) } : null
    );

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    for (const [obj, key, orig] of saved) {
      obj[key] = orig;
    }
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('1. Blocks cross-institute admin reads across operational ID endpoints (task, milestone, worklog, report, evaluation, health)', async () => {
    const adminACookie = makeCookie(ADMIN_A_ID, 'admin.a@t.local', AppRole.admin);
    const paths = [
      `/api/tasks/${TASK_B_ID}`,
      `/api/milestones/${MILE_B_ID}`,
      `/api/work-logs/${WORKLOG_B_ID}`,
      `/api/weekly-reports/${REPORT_B_ID}`,
      `/api/evaluations/${EVAL_B_ID}`,
      `/api/health-scores/${HEALTH_B_ID}`,
    ];
    for (const p of paths) {
      const res = await fetch(`${baseUrl}${p}`, {
        headers: { Cookie: adminACookie, 'x-institute-id': INST_B_ID },
      });
      assert.equal(res.status, 403, `Expected 403 for cross-institute ${p}`);
    }
  });

  it('2. Enforces same-institute admin access checks on PPO, certificate, learning progress, and placement readiness', async () => {
    const adminA = { id: ADMIN_A_ID, role: 'admin', instituteId: INST_A_ID };
    const offerB = {
      id: PPO_B_ID,
      studentId: STUDENT_B_ID,
      companyId: COMPANY_ID,
      assignment: { facultyMentorId: null, industryMentorId: null },
      student: { departmentId: DEPT_B_ID },
    };
    const certB = {
      id: CERT_B_ID,
      studentId: STUDENT_B_ID,
      companyId: COMPANY_ID,
      assignment: { facultyMentorId: null, industryMentorId: null },
      student: { departmentId: DEPT_B_ID },
    };

    await assert.rejects(() => ppoOfferService.verifyPPOOfferReadAccess(offerB, adminA), (e: any) => e?.statusCode === 403);
    await assert.rejects(() => certificateService.verifyCertificateReadAccess(certB, adminA), (e: any) => e?.statusCode === 403);
    await assert.rejects(() => learningResourceService.verifyStudentAccess(STUDENT_B_ID, adminA), (e: any) => e?.statusCode === 403);
    await assert.rejects(() => placementReadinessService.verifyStudentAccess(STUDENT_B_ID, adminA), (e: any) => e?.statusCode === 403);

    // Same-institute allowed
    await learningResourceService.verifyStudentAccess(STUDENT_A_ID, adminA);
    await placementReadinessService.verifyStudentAccess(STUDENT_A_ID, adminA);
  });

  it('3. Keeps chat strictly participant-only (even admin cannot bypass)', async () => {
    const adminA = { id: ADMIN_A_ID, role: 'admin', instituteId: INST_A_ID };

    await chatService.listUserConversations(adminA);
    await assert.rejects(() => chatService.getConversationById(CONV_ID, adminA), (e: any) => e?.statusCode === 403);
    await assert.rejects(() => chatService.ensureConversationParticipant(CONV_ID, ADMIN_A_ID, 'admin'), (e: any) => e?.statusCode === 403);
    await assert.rejects(() => chatService.deleteMessage(MSG_ID, adminA), (e: any) => e?.statusCode === 403);
  });

  it('4. Protects uploaded resumes and attendance photos from unauthenticated and cross-institute access', async () => {
    const adminACookie = makeCookie(ADMIN_A_ID, 'admin.a@t.local', AppRole.admin);
    const stuBCookie = makeCookie(STUDENT_B_ID, 'stu.b@t.local', AppRole.student);
    const fileB = `${STUDENT_B_ID}_123456_resume.pdf`;

    assert.equal((await fetch(`${baseUrl}/uploads/resumes/${fileB}`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/uploads/resumes/${fileB}`, { headers: { Cookie: adminACookie } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/uploads/attendance/${fileB}`, { headers: { Cookie: adminACookie } })).status, 403);
    // Owner passes authz and hits 404 (not on disk in unit test)
    assert.equal((await fetch(`${baseUrl}/uploads/resumes/${fileB}`, { headers: { Cookie: stuBCookie } })).status, 404);
    // Non-UUID legacy filename fails closed
    assert.equal((await fetch(`${baseUrl}/uploads/resumes/legacy.pdf`, { headers: { Cookie: adminACookie } })).status, 403);
  });

  it('5. Rejects invalid/inactive-institute tokens on GET /api/departments while preserving public guest access', async () => {
    // Legitimate public guest access
    const guestRes = await fetch(`${baseUrl}/api/departments?instituteId=${INST_A_ID}`);
    assert.equal(guestRes.status, 200);

    // Invalid cookie must NOT silently fall back to guest
    const badRes = await fetch(`${baseUrl}/api/departments?instituteId=${INST_A_ID}`, {
      headers: { Cookie: 'interora_session=invalid.jwt.token' },
    });
    assert.equal(badRes.status, 401);

    // Inactive institute cookie must NOT silently fall back to guest
    const offCookie = makeCookie(ADMIN_OFF_ID, 'admin.off@t.local', AppRole.admin);
    const offRes = await fetch(`${baseUrl}/api/departments?instituteId=${INST_A_ID}`, {
      headers: { Cookie: offCookie },
    });
    assert.equal(offRes.status, 403);

    // Public postings guest access preserved; TPO/SA remain isolated
    assert.equal((await fetch(`${baseUrl}/api/postings`)).status, 200);
    const tpoCookie = makeCookie(TPO_A_ID, 'tpo.a@t.local', AppRole.tpo);
    const saCookie = makeSaCookie(SA_ID, 'sa@t.local');
    assert.equal((await fetch(`${baseUrl}/api/admin/users`, { headers: { Cookie: tpoCookie } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/super-admin/overview`, { headers: { Cookie: tpoCookie } })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: saCookie } })).status, 401);
  });
});
