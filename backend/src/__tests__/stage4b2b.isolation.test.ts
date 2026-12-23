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
import bcrypt from 'bcryptjs';
import { AccountStatus, AppRole, InstituteStatus } from '@prisma/client';
import { createApp } from '../app';
import prisma from '../services/prisma.service';
import { signToken } from '../utils/jwt';

// ─────────────────────────────────────────────────────────────────────────────
// Stage 4B-2B Tests — Institute-Scoped Departments, Registration & Isolation
// ─────────────────────────────────────────────────────────────────────────────

interface MockInstitute {
  id: string;
  code: string;
  name: string;
  city: string | null;
  state: string | null;
  domain: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  status: InstituteStatus;
  createdById: string | null;
  deactivatedAt: Date | null;
}

interface MockDepartment {
  id: string;
  code: string;
  name: string;
  program: string;
  instituteId: string | null;
  headOfDepartmentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface MockProfile {
  id: string;
  email: string;
  fullName: string;
  role: AppRole;
  accountStatus: AccountStatus;
  passwordHash: string | null;
  phone: string | null;
  instituteId: string | null;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

interface MockFaculty {
  id: string;
  facultyId: string;
  departmentId: string;
  designation: string;
  createdAt: Date;
  updatedAt: Date;
}

const INST_A_ID = crypto.randomUUID();
const INST_B_ID = crypto.randomUUID();
const INST_INACTIVE_ID = crypto.randomUUID();

const DEPT_A_CSE_ID = crypto.randomUUID();
const DEPT_B_ECE_ID = crypto.randomUUID();

const ADMIN_A_ID = crypto.randomUUID();
const ADMIN_B_ID = crypto.randomUUID();
const ADMIN_UNASSIGNED_ID = crypto.randomUUID();
const HOD_A_ID = crypto.randomUUID();
const HOD_B_ID = crypto.randomUUID();
const HOD_INACTIVE_UNASSIGNED_ID = 'a5f95cda-4d4b-4a39-a586-771c2981c9a8';
const TPO_A_ID = crypto.randomUUID();

const STRONG_PW = 'StrongPass!2026#';

describe('Stage 4B-2B — Institute Isolation, Public Discovery & Registration', () => {
  let server: http.Server;
  let baseUrl: string;
  let deptUpsertCalled = 0;

  const institutes = new Map<string, MockInstitute>();
  const departments = new Map<string, MockDepartment>();
  const profiles = new Map<string, MockProfile>();
  const faculties = new Map<string, MockFaculty>();
  const students = new Map<string, any>();

  const origInstFindMany = prisma.institute.findMany;
  const origInstFindUnique = prisma.institute.findUnique;
  const origDeptFindMany = prisma.department.findMany;
  const origDeptFindUnique = prisma.department.findUnique;
  const origDeptFindFirst = prisma.department.findFirst;
  const origDeptCreate = prisma.department.create;
  const origDeptUpdate = prisma.department.update;
  const origDeptUpdateMany = prisma.department.updateMany;
  const origDeptDelete = prisma.department.delete;
  const origDeptUpsert = prisma.department.upsert;
  const origProfFindUnique = prisma.profile.findUnique;
  const origProfCreate = prisma.profile.create;
  const origProfUpdate = prisma.profile.update;
  const origProfFindMany = prisma.profile.findMany;
  const origFacFindUnique = prisma.facultyProfile.findUnique;
  const origFacFindFirst = prisma.facultyProfile.findFirst;
  const origFacFindMany = prisma.facultyProfile.findMany;
  const origFacCreate = prisma.facultyProfile.create;
  const origStudCreate = prisma.studentProfile.create;
  const origStudFindFirst = prisma.studentProfile.findFirst;
  const origTransaction = prisma.$transaction;

  function cookieFor(profileId: string): string {
    const p = profiles.get(profileId)!;
    return `interora_session=${signToken({ sub: p.id, email: p.email, role: p.role, tokenVersion: p.tokenVersion })}`;
  }

  async function reqJson(route: string, { method = 'GET', body, cookie }: { method?: string; body?: unknown; cookie?: string } = {}) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as any;
    return { status: res.status, body: json };
  }

  beforeEach(() => {
    deptUpsertCalled = 0;
    institutes.clear();
    departments.clear();
    profiles.clear();
    faculties.clear();
    students.clear();

    institutes.set(INST_A_ID, {
      id: INST_A_ID,
      code: 'INST-A',
      name: 'Alpha Institute',
      city: 'Pune',
      state: 'Maharashtra',
      domain: 'alpha.edu',
      contactEmail: 'secret-alpha@alpha.edu',
      contactPhone: '+91-9999999991',
      status: InstituteStatus.active,
      createdById: crypto.randomUUID(),
      deactivatedAt: null,
    });
    institutes.set(INST_B_ID, {
      id: INST_B_ID,
      code: 'INST-B',
      name: 'Beta Institute',
      city: 'Mumbai',
      state: 'Maharashtra',
      domain: 'beta.edu',
      contactEmail: 'secret-beta@beta.edu',
      contactPhone: '+91-9999999992',
      status: InstituteStatus.active,
      createdById: crypto.randomUUID(),
      deactivatedAt: null,
    });
    institutes.set(INST_INACTIVE_ID, {
      id: INST_INACTIVE_ID,
      code: 'INST-OFF',
      name: 'Closed Institute',
      city: 'Delhi',
      state: 'Delhi',
      domain: 'closed.edu',
      contactEmail: 'closed@closed.edu',
      contactPhone: null,
      status: InstituteStatus.inactive,
      createdById: null,
      deactivatedAt: new Date(),
    });

    const now = new Date();
    departments.set(DEPT_A_CSE_ID, {
      id: DEPT_A_CSE_ID,
      code: 'CSE',
      name: 'Computer Science A',
      program: 'B.Tech',
      instituteId: INST_A_ID,
      headOfDepartmentId: HOD_A_ID,
      createdAt: now,
      updatedAt: now,
    });
    departments.set(DEPT_B_ECE_ID, {
      id: DEPT_B_ECE_ID,
      code: 'ECE',
      name: 'Electronics B',
      program: 'B.Tech',
      instituteId: INST_B_ID,
      headOfDepartmentId: HOD_B_ID,
      createdAt: now,
      updatedAt: now,
    });

    const hash = bcrypt.hashSync(STRONG_PW, 4);
    profiles.set(ADMIN_A_ID, { id: ADMIN_A_ID, email: 'admin.a@alpha.edu', fullName: 'Admin A', role: AppRole.admin, accountStatus: AccountStatus.active, passwordHash: hash, phone: null, instituteId: INST_A_ID, tokenVersion: 0, createdAt: now, updatedAt: now });
    profiles.set(ADMIN_B_ID, { id: ADMIN_B_ID, email: 'admin.b@beta.edu', fullName: 'Admin B', role: AppRole.admin, accountStatus: AccountStatus.active, passwordHash: hash, phone: null, instituteId: INST_B_ID, tokenVersion: 0, createdAt: now, updatedAt: now });
    profiles.set(ADMIN_UNASSIGNED_ID, { id: ADMIN_UNASSIGNED_ID, email: 'admin.demo@interora.local', fullName: 'Legacy Admin', role: AppRole.admin, accountStatus: AccountStatus.active, passwordHash: hash, phone: null, instituteId: null, tokenVersion: 0, createdAt: now, updatedAt: now });
    profiles.set(HOD_A_ID, { id: HOD_A_ID, email: 'hod.a@alpha.edu', fullName: 'HOD A', role: AppRole.hod, accountStatus: AccountStatus.active, passwordHash: hash, phone: null, instituteId: INST_A_ID, tokenVersion: 0, createdAt: now, updatedAt: now });
    profiles.set(HOD_B_ID, { id: HOD_B_ID, email: 'hod.b@beta.edu', fullName: 'HOD B', role: AppRole.hod, accountStatus: AccountStatus.active, passwordHash: hash, phone: null, instituteId: INST_B_ID, tokenVersion: 0, createdAt: now, updatedAt: now });
    profiles.set(HOD_INACTIVE_UNASSIGNED_ID, { id: HOD_INACTIVE_UNASSIGNED_ID, email: 'inactive.hod@legacy.edu', fullName: 'Inactive HOD', role: AppRole.hod, accountStatus: AccountStatus.inactive, passwordHash: hash, phone: null, instituteId: null, tokenVersion: 0, createdAt: now, updatedAt: now });
    profiles.set(TPO_A_ID, { id: TPO_A_ID, email: 'tpo.a@alpha.edu', fullName: 'TPO A', role: AppRole.tpo, accountStatus: AccountStatus.active, passwordHash: hash, phone: null, instituteId: INST_A_ID, tokenVersion: 0, createdAt: now, updatedAt: now });
  });

  before(async () => {
    (prisma.institute as any).findMany = async ({ where }: any) => {
      return Array.from(institutes.values())
        .filter((i) => !where?.status || i.status === where.status)
        .map((i) => ({ id: i.id, code: i.code, name: i.name, city: i.city, state: i.state }));
    };
    (prisma.institute as any).findUnique = async ({ where }: any) => {
      return where?.id ? institutes.get(where.id) ?? null : null;
    };

    (prisma.department as any).findMany = async ({ where }: any) => {
      return Array.from(departments.values()).filter((d) => !where?.instituteId || d.instituteId === where.instituteId);
    };
    (prisma.department as any).findUnique = async ({ where }: any) => {
      if (where?.id) {
        const d = departments.get(where.id);
        if (!d) return null;
        return { ...d, _count: { students: 0, facultyMembers: 0 } };
      }
      return null;
    };
    (prisma.department as any).findFirst = async ({ where }: any) => {
      return (
        Array.from(departments.values()).find((d) => {
          if (where?.instituteId !== undefined && d.instituteId !== where.instituteId) return false;
          if (where?.code !== undefined && d.code !== where.code) return false;
          if (where?.headOfDepartmentId !== undefined && d.headOfDepartmentId !== where.headOfDepartmentId) return false;
          if (where?.id?.not && d.id === where.id.not) return false;
          return true;
        }) ?? null
      );
    };
    (prisma.department as any).create = async ({ data }: any) => {
      const id = crypto.randomUUID();
      const now = new Date();
      const rec: MockDepartment = {
        id,
        code: data.code,
        name: data.name,
        program: data.program ?? 'B.Tech',
        instituteId: data.instituteId ?? null,
        headOfDepartmentId: data.headOfDepartmentId ?? null,
        createdAt: now,
        updatedAt: now,
      };
      departments.set(id, rec);
      return rec;
    };
    (prisma.department as any).update = async ({ where, data }: any) => {
      const d = departments.get(where.id)!;
      const updated = { ...d, ...data, updatedAt: new Date() };
      departments.set(where.id, updated);
      return updated;
    };
    (prisma.department as any).updateMany = async ({ where, data }: any) => {
      let count = 0;
      for (const [k, d] of departments.entries()) {
        if (where?.headOfDepartmentId && d.headOfDepartmentId !== where.headOfDepartmentId) continue;
        if (where?.instituteId && d.instituteId !== where.instituteId) continue;
        departments.set(k, { ...d, ...data });
        count++;
      }
      return { count };
    };
    (prisma.department as any).delete = async ({ where }: any) => {
      const d = departments.get(where.id)!;
      departments.delete(where.id);
      return d;
    };
    (prisma.department as any).upsert = async () => {
      deptUpsertCalled += 1;
      throw new Error('department.upsert must NEVER be called during registration');
    };

    (prisma.profile as any).findUnique = async ({ where }: any) => {
      if (where?.id) {
        const p = profiles.get(where.id);
        if (!p) return null;
        return {
          ...p,
          headOfDepartments: Array.from(departments.values()).filter((d) => d.headOfDepartmentId === p.id),
        };
      }
      if (where?.email) {
        const p = Array.from(profiles.values()).find((x) => x.email === where.email);
        return p ?? null;
      }
      return null;
    };
    (prisma.profile as any).findMany = async () => [];
    (prisma.profile as any).create = async ({ data }: any) => {
      const id = crypto.randomUUID();
      const now = new Date();
      const p: MockProfile = {
        id,
        email: data.email,
        fullName: data.fullName,
        role: data.role,
        accountStatus: data.accountStatus,
        passwordHash: data.passwordHash ?? null,
        phone: data.phone ?? null,
        instituteId: data.instituteId ?? null,
        tokenVersion: 0,
        createdAt: now,
        updatedAt: now,
      };
      profiles.set(id, p);
      return p;
    };
    (prisma.profile as any).update = async ({ where, data }: any) => {
      const p = profiles.get(where.id)!;
      const nextTV = data.tokenVersion?.increment ? p.tokenVersion + data.tokenVersion.increment : p.tokenVersion;
      const updated = { ...p, ...data, tokenVersion: nextTV, updatedAt: new Date() };
      profiles.set(where.id, updated);
      return updated;
    };

    (prisma.facultyProfile as any).findUnique = async ({ where }: any) => {
      if (where?.facultyId) {
        return Array.from(faculties.values()).find((f) => f.facultyId === where.facultyId) ?? null;
      }
      if (where?.id) {
        const f = faculties.get(where.id);
        if (!f) return null;
        return { ...f, profile: profiles.get(f.id), department: departments.get(f.departmentId), studentSupervisions: [] };
      }
      return null;
    };
    (prisma.facultyProfile as any).findFirst = async ({ where }: any) => {
      return (
        Array.from(faculties.values()).find((f) => {
          if (where?.id && f.id !== where.id) return false;
          if (where?.departmentId && f.departmentId !== where.departmentId) return false;
          return true;
        }) ?? null
      );
    };
    (prisma.facultyProfile as any).findMany = async () => [];
    (prisma.facultyProfile as any).create = async ({ data }: any) => {
      const now = new Date();
      const f: MockFaculty = {
        id: data.id,
        facultyId: data.facultyId,
        departmentId: data.departmentId,
        designation: data.designation,
        createdAt: now,
        updatedAt: now,
      };
      faculties.set(f.id, f);
      return f;
    };

    (prisma.studentProfile as any).create = async ({ data }: any) => {
      students.set(data.id, data);
      return data;
    };
    (prisma.studentProfile as any).findFirst = async () => null;
    (prisma.$transaction as any) = async (fn: any) => fn(prisma);

    const app = createApp();
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    (prisma.institute as any).findMany = origInstFindMany;
    (prisma.institute as any).findUnique = origInstFindUnique;
    (prisma.department as any).findMany = origDeptFindMany;
    (prisma.department as any).findUnique = origDeptFindUnique;
    (prisma.department as any).findFirst = origDeptFindFirst;
    (prisma.department as any).create = origDeptCreate;
    (prisma.department as any).update = origDeptUpdate;
    (prisma.department as any).updateMany = origDeptUpdateMany;
    (prisma.department as any).delete = origDeptDelete;
    (prisma.department as any).upsert = origDeptUpsert;
    (prisma.profile as any).findUnique = origProfFindUnique;
    (prisma.profile as any).findMany = origProfFindMany;
    (prisma.profile as any).create = origProfCreate;
    (prisma.profile as any).update = origProfUpdate;
    (prisma.facultyProfile as any).findUnique = origFacFindUnique;
    (prisma.facultyProfile as any).findFirst = origFacFindFirst;
    (prisma.facultyProfile as any).findMany = origFacFindMany;
    (prisma.facultyProfile as any).create = origFacCreate;
    (prisma.studentProfile as any).create = origStudCreate;
    (prisma.studentProfile as any).findFirst = origStudFindFirst;
    (prisma.$transaction as any) = origTransaction;

    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('1. GET /api/institutes/public exposes ONLY active institutes with safe fields', async () => {
    const res = await reqJson('/api/institutes/public');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 2);
    for (const inst of res.body.data) {
      assert.notEqual(inst.id, INST_INACTIVE_ID);
      assert.deepEqual(Object.keys(inst).sort(), ['city', 'code', 'id', 'name', 'state']);
      assert.equal(inst.contactEmail, undefined);
      assert.equal(inst.domain, undefined);
      assert.equal(inst.createdById, undefined);
    }
  });

  it('2. Department listing & CRUD enforce institute scope and allow duplicate codes in separate institutes (service layer)', async () => {
    // Public missing instituteId -> 400
    assert.equal((await reqJson('/api/departments')).status, 400);
    // Public inactive institute -> 404
    assert.equal((await reqJson(`/api/departments?instituteId=${INST_INACTIVE_ID}`)).status, 404);
    // Public active institute -> scoped list
    const pubA = await reqJson(`/api/departments?instituteId=${INST_A_ID}`);
    assert.equal(pubA.status, 200);
    assert.equal(pubA.body.data.length, 1);
    assert.equal(pubA.body.data[0].id, DEPT_A_CSE_ID);

    // Cross-institute access blocked
    assert.equal((await reqJson(`/api/departments?instituteId=${INST_B_ID}`, { cookie: cookieFor(ADMIN_A_ID) })).status, 403);
    assert.equal((await reqJson(`/api/departments/${DEPT_B_ECE_ID}`, { cookie: cookieFor(ADMIN_A_ID) })).status, 403);
    assert.equal((await reqJson(`/api/departments/${DEPT_B_ECE_ID}`, { method: 'PATCH', body: { name: 'Hacked' }, cookie: cookieFor(ADMIN_A_ID) })).status, 403);
    assert.equal((await reqJson(`/api/departments/${DEPT_B_ECE_ID}`, { method: 'DELETE', cookie: cookieFor(ADMIN_A_ID) })).status, 403);

    // Unassigned legacy admin fails closed
    assert.equal((await reqJson('/api/departments', { cookie: cookieFor(ADMIN_UNASSIGNED_ID) })).status, 403);
    assert.equal((await reqJson('/api/departments', { method: 'POST', body: { code: 'ME', name: 'Mech' }, cookie: cookieFor(ADMIN_UNASSIGNED_ID) })).status, 403);

    // Duplicate CSE in INST_B succeeds at service layer; duplicate CSE in INST_A rejected (409)
    const dupInB = await reqJson('/api/departments', { method: 'POST', body: { code: 'CSE', name: 'CS Beta' }, cookie: cookieFor(ADMIN_B_ID) });
    assert.equal(dupInB.status, 201);
    assert.equal(dupInB.body.data.instituteId, INST_B_ID);

    const dupInA = await reqJson('/api/departments', { method: 'POST', body: { code: 'CSE', name: 'CS Dup' }, cookie: cookieFor(ADMIN_A_ID) });
    assert.equal(dupInA.status, 409);

    // Assigning HOD from INST_B or inactive unassigned HOD to INST_A dept blocked
    assert.equal((await reqJson(`/api/departments/${DEPT_A_CSE_ID}`, { method: 'PATCH', body: { headOfDepartmentId: HOD_B_ID }, cookie: cookieFor(ADMIN_A_ID) })).status, 403);
    assert.equal((await reqJson(`/api/departments/${DEPT_A_CSE_ID}`, { method: 'PATCH', body: { headOfDepartmentId: HOD_INACTIVE_UNASSIGNED_ID }, cookie: cookieFor(ADMIN_A_ID) })).status, 400);
  });

  it('3. Student registration requires active instituteId + matching departmentId with NO CSE/upsert fallback', async () => {
    // Missing instituteId + departmentCode='CSE' -> 400, zero upsert
    const legacy = await reqJson('/api/auth/register', {
      method: 'POST',
      body: { email: 's1@alpha.edu', password: STRONG_PW, fullName: 'Student 1', role: 'student', departmentCode: 'CSE' },
    });
    assert.equal(legacy.status, 400);
    assert.equal(deptUpsertCalled, 0);

    // Inactive institute -> 400
    const inactive = await reqJson('/api/auth/register', {
      method: 'POST',
      body: { email: 's2@alpha.edu', password: STRONG_PW, fullName: 'Student 2', role: 'student', instituteId: INST_INACTIVE_ID, departmentId: DEPT_A_CSE_ID },
    });
    assert.equal(inactive.status, 400);

    // Cross-institute dept mismatch -> 400
    const mismatch = await reqJson('/api/auth/register', {
      method: 'POST',
      body: { email: 's3@alpha.edu', password: STRONG_PW, fullName: 'Student 3', role: 'student', instituteId: INST_A_ID, departmentId: DEPT_B_ECE_ID },
    });
    assert.equal(mismatch.status, 400);

    // Valid registration sets Profile.instituteId === Department.instituteId
    const ok = await reqJson('/api/auth/register', {
      method: 'POST',
      body: { email: 's4@alpha.edu', password: STRONG_PW, fullName: 'Student 4', role: 'student', instituteId: INST_A_ID, departmentId: DEPT_A_CSE_ID },
    });
    assert.equal(ok.status, 201);
    const createdProfile = Array.from(profiles.values()).find((p) => p.email === 's4@alpha.edu')!;
    assert.equal(createdProfile.instituteId, INST_A_ID);
    assert.equal(students.get(createdProfile.id).departmentId, DEPT_A_CSE_ID);
  });

  it('4. Admin faculty & HOD creation enforce institute scope and reject missing/weak passwords', async () => {
    const adminACookie = cookieFor(ADMIN_A_ID);
    const unassignedCookie = cookieFor(ADMIN_UNASSIGNED_ID);

    // Missing/weak password rejected (no faculty@123 / hod@123 fallback)
    assert.equal((await reqJson('/api/admin/faculty', { method: 'POST', body: { name: 'Fac', email: 'f1@alpha.edu', facultyId: 'F-1', departmentId: DEPT_A_CSE_ID }, cookie: adminACookie })).status, 400);
    assert.equal((await reqJson('/api/admin/faculty', { method: 'POST', body: { name: 'Fac', email: 'f1@alpha.edu', facultyId: 'F-1', departmentId: DEPT_A_CSE_ID, password: 'faculty@123' }, cookie: adminACookie })).status, 400);
    assert.equal((await reqJson('/api/admin/hod', { method: 'POST', body: { name: 'Hod', email: 'h1@alpha.edu', departmentId: DEPT_A_CSE_ID }, cookie: adminACookie })).status, 400);
    assert.equal((await reqJson('/api/admin/hod', { method: 'POST', body: { name: 'Hod', email: 'h1@alpha.edu', departmentId: DEPT_A_CSE_ID, password: 'hod@123' }, cookie: adminACookie })).status, 400);

    // Cross-institute dept blocked
    assert.equal((await reqJson('/api/admin/faculty', { method: 'POST', body: { name: 'Fac', email: 'f2@alpha.edu', facultyId: 'F-2', departmentId: DEPT_B_ECE_ID, password: STRONG_PW }, cookie: adminACookie })).status, 403);
    assert.equal((await reqJson('/api/admin/hod', { method: 'POST', body: { name: 'Hod', email: 'h2@alpha.edu', departmentId: DEPT_B_ECE_ID, password: STRONG_PW }, cookie: adminACookie })).status, 403);

    // Unassigned legacy admin fails closed (403)
    assert.equal((await reqJson('/api/admin/faculty', { cookie: unassignedCookie })).status, 403);
    assert.equal((await reqJson('/api/admin/users', { cookie: unassignedCookie })).status, 403);
    assert.equal((await reqJson('/api/admin/applications', { cookie: unassignedCookie })).status, 403);

    // Valid faculty & HOD sync Profile.instituteId === INST_A_ID
    const okFac = await reqJson('/api/admin/faculty', { method: 'POST', body: { name: 'Fac A', email: 'f.ok@alpha.edu', facultyId: 'F-OK', departmentId: DEPT_A_CSE_ID, password: STRONG_PW }, cookie: adminACookie });
    assert.equal(okFac.status, 201);
    assert.equal(okFac.body.data.instituteId, INST_A_ID);

    const okHod = await reqJson('/api/admin/hod', { method: 'POST', body: { name: 'Hod A2', email: 'h.ok@alpha.edu', departmentId: DEPT_A_CSE_ID, password: STRONG_PW }, cookie: adminACookie });
    assert.equal(okHod.status, 201);
    assert.equal(okHod.body.data.instituteId, INST_A_ID);

    // Cross-institute HOD reassignment & unassigned HOD edit blocked
    assert.equal((await reqJson(`/api/admin/hod/${HOD_A_ID}`, { method: 'PATCH', body: { departmentId: DEPT_B_ECE_ID }, cookie: adminACookie })).status, 403);
    assert.equal((await reqJson(`/api/admin/hod/${HOD_INACTIVE_UNASSIGNED_ID}`, { method: 'PATCH', body: { name: 'Takeover' }, cookie: adminACookie })).status, 403);
  });

  it('5. HOD faculty creation syncs instituteId; inactive unassigned HOD & TPO remain blocked', async () => {
    // Inactive unassigned HOD blocked on login & HOD route
    assert.equal((await reqJson('/api/auth/login', { method: 'POST', body: { email: 'inactive.hod@legacy.edu', password: STRONG_PW } })).status, 401);
    assert.equal((await reqJson('/api/hod/faculty', { cookie: cookieFor(HOD_INACTIVE_UNASSIGNED_ID) })).status, 401);

    // HOD_A faculty creation sets Profile.instituteId = INST_A_ID and rejects weak password
    const hodACookie = cookieFor(HOD_A_ID);
    assert.equal((await reqJson('/api/hod/faculty', { method: 'POST', body: { name: 'Bad', email: 'bad@alpha.edu', password: 'weak' }, cookie: hodACookie })).status, 400);
    const created = await reqJson('/api/hod/faculty', { method: 'POST', body: { name: 'Dept Fac', email: 'dfac@alpha.edu', password: STRONG_PW }, cookie: hodACookie });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.instituteId, INST_A_ID);

    // TPO remains blocked on /api/admin/* (403) and /api/super-admin/* (401)
    const tpoCookie = cookieFor(TPO_A_ID);
    assert.equal((await reqJson('/api/admin/faculty', { cookie: tpoCookie })).status, 403);
    assert.equal((await reqJson('/api/admin/users', { cookie: tpoCookie })).status, 403);
    assert.equal((await reqJson('/api/super-admin/overview', { cookie: tpoCookie })).status, 401);
  });
});
