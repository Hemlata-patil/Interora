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
import bcrypt from 'bcryptjs';
import { AccountStatus, AppRole, InstituteStatus } from '@prisma/client';
import { createApp } from '../app';
import prisma from '../services/prisma.service';
import { signToken, signSuperAdminToken } from '../utils/jwt';

// ─────────────────────────────────────────────────────────────────────────────
// Stage 4B-3 — Institute-Aware Authorization Hardening Regression Suite
// ─────────────────────────────────────────────────────────────────────────────

const INST_A_ID = crypto.randomUUID();
const INST_B_ID = crypto.randomUUID();
const INST_INACTIVE_ID = crypto.randomUUID();

const DEPT_A_ID = crypto.randomUUID();
const DEPT_B_ID = crypto.randomUUID();

const ADMIN_A_ID = crypto.randomUUID();
const ADMIN_UNASSIGNED_ID = crypto.randomUUID();
const ADMIN_INACTIVE_INST_ID = crypto.randomUUID();
const STUDENT_A_ID = crypto.randomUUID();
const STUDENT_B_ID = crypto.randomUUID();
const STUDENT_INACTIVE_INST_ID = crypto.randomUUID();
const TPO_A_ID = crypto.randomUUID();
const TPO_UNASSIGNED_ID = crypto.randomUUID();
const HOD_INACTIVE_ID = crypto.randomUUID();
const SUPER_ADMIN_ID = crypto.randomUUID();

const APP_A_ID = crypto.randomUUID();
const APP_B_ID = crypto.randomUUID();
const ASSIGN_A_ID = crypto.randomUUID();
const ASSIGN_B_ID = crypto.randomUUID();
const POSTING_ID = crypto.randomUUID();
const COMPANY_ID = crypto.randomUUID();

const TEST_PW = 'StrongTest!123';

function makeCookie(id: string, email: string, role: AppRole, tokenVersion = 0): string {
  const token = signToken({ sub: id, email, role, tokenVersion });
  return `interora_session=${token}`;
}

function makeSaCookie(id: string, email: string, tokenVersion = 0): string {
  const token = signSuperAdminToken({ sub: id, email, role: 'super_admin', tokenVersion });
  return `interora_sa_session=${token}`;
}

describe('Stage 4B-3 — Institute-Aware Authorization Hardening', () => {
  let server: http.Server;
  let baseUrl: string;
  let passwordHash: string;

  const institutes = new Map<string, { id: string; code: string; name: string; status: InstituteStatus }>();
  const profiles = new Map<string, any>();
  const departments = new Map<string, any>();
  const applications = new Map<string, any>();
  const assignments = new Map<string, any>();

  const origProfileFindUnique = prisma.profile.findUnique;
  const origInstituteFindUnique = prisma.institute.findUnique;
  const origDeptFindUnique = prisma.department.findUnique;
  const origDeptFindFirst = prisma.department.findFirst;
  const origDeptFindMany = prisma.department.findMany;
  const origDeptCreate = prisma.department.create;
  const origAppFindUnique = prisma.studentApplication.findUnique;
  const origAssignFindUnique = prisma.internshipAssignment.findUnique;
  const origAuditCreate = prisma.auditLog.create;

  before(async () => {
    passwordHash = await bcrypt.hash(TEST_PW, 4);

    institutes.set(INST_A_ID, { id: INST_A_ID, code: 'INST-A', name: 'Institute A', status: InstituteStatus.active });
    institutes.set(INST_B_ID, { id: INST_B_ID, code: 'INST-B', name: 'Institute B', status: InstituteStatus.active });
    institutes.set(INST_INACTIVE_ID, {
      id: INST_INACTIVE_ID,
      code: 'INST-OFF',
      name: 'Inactive Institute',
      status: InstituteStatus.inactive,
    });

    departments.set(DEPT_A_ID, {
      id: DEPT_A_ID,
      code: 'CSE',
      name: 'Computer Science',
      program: 'B.Tech',
      instituteId: INST_A_ID,
      headOfDepartmentId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    departments.set(DEPT_B_ID, {
      id: DEPT_B_ID,
      code: 'CSE',
      name: 'Computer Science',
      program: 'B.Tech',
      instituteId: INST_B_ID,
      headOfDepartmentId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const addProfile = (
      id: string,
      email: string,
      role: AppRole,
      accountStatus: AccountStatus,
      instituteId: string | null
    ) => {
      const inst = instituteId ? institutes.get(instituteId) : null;
      profiles.set(id, {
        id,
        email,
        fullName: email,
        role,
        accountStatus,
        passwordHash,
        phone: null,
        avatarUrl: null,
        designation: null,
        qualification: null,
        tokenVersion: 0,
        instituteId,
        institute: inst ? { status: inst.status } : null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    };

    addProfile(ADMIN_A_ID, 'admin.a@test.local', AppRole.admin, AccountStatus.active, INST_A_ID);
    addProfile(ADMIN_UNASSIGNED_ID, 'admin.demo@test.local', AppRole.admin, AccountStatus.active, null);
    addProfile(ADMIN_INACTIVE_INST_ID, 'admin.off@test.local', AppRole.admin, AccountStatus.active, INST_INACTIVE_ID);
    addProfile(STUDENT_A_ID, 'stu.a@test.local', AppRole.student, AccountStatus.active, INST_A_ID);
    addProfile(STUDENT_B_ID, 'stu.b@test.local', AppRole.student, AccountStatus.active, INST_B_ID);
    addProfile(STUDENT_INACTIVE_INST_ID, 'stu.off@test.local', AppRole.student, AccountStatus.active, INST_INACTIVE_ID);
    addProfile(TPO_A_ID, 'tpo.a@test.local', AppRole.tpo, AccountStatus.active, INST_A_ID);
    addProfile(TPO_UNASSIGNED_ID, 'tpo.none@test.local', AppRole.tpo, AccountStatus.active, null);
    addProfile(HOD_INACTIVE_ID, 'hod.off@test.local', AppRole.hod, AccountStatus.inactive, null);
    addProfile(SUPER_ADMIN_ID, 'sa@test.local', AppRole.super_admin, AccountStatus.active, null);

    applications.set(APP_A_ID, {
      id: APP_A_ID,
      internshipId: POSTING_ID,
      studentId: STUDENT_A_ID,
      status: 'pending',
      internship: { id: POSTING_ID, companyId: COMPANY_ID, title: 'Intern' },
      student: {
        id: STUDENT_A_ID,
        department: { id: DEPT_A_ID, code: 'CSE', name: 'Computer Science', instituteId: INST_A_ID },
        profile: { id: STUDENT_A_ID, fullName: 'Student A', email: 'stu.a@test.local' },
      },
    });
    applications.set(APP_B_ID, {
      id: APP_B_ID,
      internshipId: POSTING_ID,
      studentId: STUDENT_B_ID,
      status: 'pending',
      internship: { id: POSTING_ID, companyId: COMPANY_ID, title: 'Intern' },
      student: {
        id: STUDENT_B_ID,
        department: { id: DEPT_B_ID, code: 'CSE', name: 'Computer Science', instituteId: INST_B_ID },
        profile: { id: STUDENT_B_ID, fullName: 'Student B', email: 'stu.b@test.local' },
      },
    });

    assignments.set(ASSIGN_A_ID, {
      id: ASSIGN_A_ID,
      applicationId: APP_A_ID,
      studentId: STUDENT_A_ID,
      companyId: COMPANY_ID,
      internshipId: POSTING_ID,
      facultyMentorId: null,
      industryMentorId: null,
      student: applications.get(APP_A_ID).student,
    });
    assignments.set(ASSIGN_B_ID, {
      id: ASSIGN_B_ID,
      applicationId: APP_B_ID,
      studentId: STUDENT_B_ID,
      companyId: COMPANY_ID,
      internshipId: POSTING_ID,
      facultyMentorId: null,
      industryMentorId: null,
      student: applications.get(APP_B_ID).student,
    });

    (prisma.profile as any).findUnique = async ({ where }: any) => {
      if (where?.id) return profiles.get(where.id) ?? null;
      if (where?.email) {
        for (const p of profiles.values()) {
          if (p.email === where.email) return p;
        }
      }
      return null;
    };
    (prisma.institute as any).findUnique = async ({ where }: any) => {
      if (where?.id) return institutes.get(where.id) ?? null;
      return null;
    };
    (prisma.department as any).findUnique = async ({ where }: any) => {
      if (where?.id) return departments.get(where.id) ?? null;
      return null;
    };
    (prisma.department as any).findFirst = async ({ where }: any) => {
      for (const d of departments.values()) {
        if (where?.instituteId && d.instituteId !== where.instituteId) continue;
        if (where?.code && d.code !== where.code) continue;
        return d;
      }
      return null;
    };
    (prisma.department as any).findMany = async ({ where }: any) => {
      return [...departments.values()].filter(
        (d) => !where?.instituteId || d.instituteId === where.instituteId
      );
    };
    (prisma.department as any).create = async ({ data }: any) => {
      const rec = {
        id: crypto.randomUUID(),
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      departments.set(rec.id, rec);
      return rec;
    };
    (prisma.studentApplication as any).findUnique = async ({ where }: any) => {
      if (where?.id) return applications.get(where.id) ?? null;
      return null;
    };
    (prisma.internshipAssignment as any).findUnique = async ({ where }: any) => {
      if (where?.id) return assignments.get(where.id) ?? null;
      return null;
    };
    (prisma.auditLog as any).create = async () => ({ id: crypto.randomUUID() });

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
    (prisma.profile as any).findUnique = origProfileFindUnique;
    (prisma.institute as any).findUnique = origInstituteFindUnique;
    (prisma.department as any).findUnique = origDeptFindUnique;
    (prisma.department as any).findFirst = origDeptFindFirst;
    (prisma.department as any).findMany = origDeptFindMany;
    (prisma.department as any).create = origDeptCreate;
    (prisma.studentApplication as any).findUnique = origAppFindUnique;
    (prisma.internshipAssignment as any).findUnique = origAssignFindUnique;
    (prisma.auditLog as any).create = origAuditCreate;

    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('1. Allows same-institute access and denies cross-institute access via guessed UUIDs', async () => {
    const adminACookie = makeCookie(ADMIN_A_ID, 'admin.a@test.local', AppRole.admin);

    // Same institute allowed
    assert.equal((await fetch(`${baseUrl}/api/departments/${DEPT_A_ID}`, { headers: { Cookie: adminACookie } })).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/applications/${APP_A_ID}`, { headers: { Cookie: adminACookie } })).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/assignments/${ASSIGN_A_ID}`, { headers: { Cookie: adminACookie } })).status, 200);

    // Cross-institute denied (403)
    assert.equal((await fetch(`${baseUrl}/api/departments/${DEPT_B_ID}`, { headers: { Cookie: adminACookie } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/applications/${APP_B_ID}`, { headers: { Cookie: adminACookie } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/assignments/${ASSIGN_B_ID}`, { headers: { Cookie: adminACookie } })).status, 403);
  });

  it('2. Never trusts forged instituteId from query, body, or headers', async () => {
    const adminACookie = makeCookie(ADMIN_A_ID, 'admin.a@test.local', AppRole.admin);

    // Forged query param -> 403
    const qRes = await fetch(`${baseUrl}/api/departments?instituteId=${INST_B_ID}`, {
      headers: { Cookie: adminACookie },
    });
    assert.equal(qRes.status, 403);

    // Forged header -> ignored; caller still gets Institute A scope and is denied Institute B record
    const hRes = await fetch(`${baseUrl}/api/departments/${DEPT_B_ID}`, {
      headers: { Cookie: adminACookie, 'x-institute-id': INST_B_ID },
    });
    assert.equal(hRes.status, 403);

    // Forged body instituteId -> ignored; created department is always bound to caller's DB instituteId (INST_A_ID)
    const bRes = await fetch(`${baseUrl}/api/departments`, {
      method: 'POST',
      headers: { Cookie: adminACookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'ME', name: 'Mechanical', instituteId: INST_B_ID }),
    });
    assert.equal(bRes.status, 201);
    const created = (await bRes.json()) as { data: { instituteId: string } };
    assert.equal(created.data.instituteId, INST_A_ID);
  });

  it('3. Rejects users assigned to inactive institutes on login and authenticated routes', async () => {
    // Login rejected for student and admin in inactive institute
    for (const email of ['stu.off@test.local', 'admin.off@test.local']) {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: TEST_PW }),
      });
      assert.equal(loginRes.status, 403, `Expected 403 on login for ${email}`);
    }

    // Existing session cookie rejected at authenticate middleware
    const stuOffCookie = makeCookie(STUDENT_INACTIVE_INST_ID, 'stu.off@test.local', AppRole.student);
    const meRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: stuOffCookie } });
    assert.equal(meRes.status, 403);

    const adminOffCookie = makeCookie(ADMIN_INACTIVE_INST_ID, 'admin.off@test.local', AppRole.admin);
    const deptRes = await fetch(`${baseUrl}/api/departments/${DEPT_A_ID}`, { headers: { Cookie: adminOffCookie } });
    assert.equal(deptRes.status, 403);
  });

  it('4. Rejects unassigned TPO and inactive HOD while keeping unassigned legacy Admin restricted', async () => {
    // Unassigned TPO rejected at login and authenticate middleware
    const tpoLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'tpo.none@test.local', password: TEST_PW }),
    });
    assert.equal(tpoLogin.status, 403);
    const tpoNoneCookie = makeCookie(TPO_UNASSIGNED_ID, 'tpo.none@test.local', AppRole.tpo);
    assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: tpoNoneCookie } })).status, 403);

    // Inactive HOD rejected (401)
    const hodLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'hod.off@test.local', password: TEST_PW }),
    });
    assert.equal(hodLogin.status, 401);
    const hodCookie = makeCookie(HOD_INACTIVE_ID, 'hod.off@test.local', AppRole.hod);
    assert.equal((await fetch(`${baseUrl}/api/hod/faculty`, { headers: { Cookie: hodCookie } })).status, 401);

    // Unassigned legacy Admin can view own identity (not promoted to dean/super_admin), but fails closed on institute-scoped routes
    const legacyCookie = makeCookie(ADMIN_UNASSIGNED_ID, 'admin.demo@test.local', AppRole.admin);
    const meRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: legacyCookie } });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as { data: { role: string; instituteId: string | null } };
    assert.equal(meBody.data.role, 'admin');
    assert.equal(meBody.data.instituteId, null);
    assert.equal((await fetch(`${baseUrl}/api/departments`, { headers: { Cookie: legacyCookie } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/applications/${APP_A_ID}`, { headers: { Cookie: legacyCookie } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/assignments/${ASSIGN_A_ID}`, { headers: { Cookie: legacyCookie } })).status, 403);
  });

  it('5. Preserves strict TPO and Super Admin authentication boundary isolation', async () => {
    const tpoCookie = makeCookie(TPO_A_ID, 'tpo.a@test.local', AppRole.tpo);
    const saCookie = makeSaCookie(SUPER_ADMIN_ID, 'sa@test.local');

    // TPO blocked from global /api/admin/* and operational ID routes
    assert.equal((await fetch(`${baseUrl}/api/admin/users`, { headers: { Cookie: tpoCookie } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/admin/faculty`, { headers: { Cookie: tpoCookie } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/applications/${APP_A_ID}`, { headers: { Cookie: tpoCookie } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/assignments/${ASSIGN_A_ID}`, { headers: { Cookie: tpoCookie } })).status, 403);

    // TPO and regular tokens rejected from Super Admin routes
    assert.equal((await fetch(`${baseUrl}/api/super-admin/overview`, { headers: { Cookie: tpoCookie } })).status, 401);

    // Super Admin token rejected from regular routes; Super Admin login rejected on regular login
    assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: saCookie } })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/departments/${DEPT_A_ID}`, { headers: { Cookie: saCookie } })).status, 401);
    const saRegularLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sa@test.local', password: TEST_PW }),
    });
    assert.equal(saRegularLogin.status, 401);
  });
});
