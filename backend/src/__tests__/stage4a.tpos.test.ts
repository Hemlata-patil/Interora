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
import { signSuperAdminToken, signToken } from '../utils/jwt';

// ─────────────────────────────────────────────────────────────────────────────
// Isolated Stage 4A Super Admin TPO Management Tests (Mocked Prisma — No Neon)
// ─────────────────────────────────────────────────────────────────────────────

interface MockInstituteRow {
  id: string;
  code: string;
  name: string;
  status: InstituteStatus;
}

interface MockProfileRow {
  id: string;
  email: string;
  fullName: string;
  role: AppRole;
  accountStatus: AccountStatus;
  passwordHash: string | null;
  phone: string | null;
  avatarUrl: string | null;
  designation: string | null;
  qualification: string | null;
  instituteId: string | null;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

interface MockAuditRow {
  id: string;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  ipAddress: string | null;
  createdAt: Date;
}

const SA_ID = crypto.randomUUID();
const STUDENT_ID = crypto.randomUUID();
const ADMIN_ID = crypto.randomUUID();

const INST_ACTIVE_1_ID = crypto.randomUUID();
const INST_ACTIVE_2_ID = crypto.randomUUID();
const INST_INACTIVE_ID = crypto.randomUUID();

const mockInstitutes = new Map<string, MockInstituteRow>([
  [
    INST_ACTIVE_1_ID,
    {
      id: INST_ACTIVE_1_ID,
      code: 'IIT-MAIN',
      name: 'Interora Institute of Technology',
      status: InstituteStatus.active,
    },
  ],
  [
    INST_ACTIVE_2_ID,
    {
      id: INST_ACTIVE_2_ID,
      code: 'ISEC-WEST',
      name: 'Interora School of Engineering',
      status: InstituteStatus.active,
    },
  ],
  [
    INST_INACTIVE_ID,
    {
      id: INST_INACTIVE_ID,
      code: 'OLD-CAMPUS',
      name: 'Archived Campus',
      status: InstituteStatus.inactive,
    },
  ],
]);

const mockProfiles = new Map<string, MockProfileRow>();
const auditLogs: MockAuditRow[] = [];

function seedBaseProfiles() {
  mockProfiles.clear();
  const now = new Date('2026-12-23T10:00:00.000Z');
  mockProfiles.set(SA_ID, {
    id: SA_ID,
    email: 'superadmin.stage4a@interora.test',
    fullName: 'Stage 4A Super Admin',
    role: AppRole.super_admin,
    accountStatus: AccountStatus.active,
    passwordHash: '$2a$12$saSecretHashNeverExposed00000000000000000000000000000',
    phone: null,
    avatarUrl: null,
    designation: null,
    qualification: null,
    instituteId: null,
    tokenVersion: 0,
    createdAt: now,
    updatedAt: now,
  });
  mockProfiles.set(STUDENT_ID, {
    id: STUDENT_ID,
    email: 'student.stage4a@interora.test',
    fullName: 'Student User',
    role: AppRole.student,
    accountStatus: AccountStatus.active,
    passwordHash: '$2a$12$stuHash000000000000000000000000000000000000000000000',
    phone: null,
    avatarUrl: null,
    designation: null,
    qualification: null,
    instituteId: null,
    tokenVersion: 0,
    createdAt: now,
    updatedAt: now,
  });
  mockProfiles.set(ADMIN_ID, {
    id: ADMIN_ID,
    email: 'legacy.admin.stage4a@interora.test',
    fullName: 'Legacy Admin Alias',
    role: AppRole.admin,
    accountStatus: AccountStatus.active,
    passwordHash: '$2a$12$admHash000000000000000000000000000000000000000000000',
    phone: null,
    avatarUrl: null,
    designation: null,
    qualification: null,
    instituteId: null,
    tokenVersion: 0,
    createdAt: now,
    updatedAt: now,
  });
}

function matchesProfileWhere(row: MockProfileRow, where?: any): boolean {
  if (!where) return true;
  if (where.id !== undefined && row.id !== where.id) return false;
  if (where.email !== undefined && row.email !== where.email) return false;
  if (where.role !== undefined && row.role !== where.role) return false;
  if (where.instituteId !== undefined && row.instituteId !== where.instituteId) return false;
  if (where.accountStatus !== undefined && row.accountStatus !== where.accountStatus) return false;
  if (Array.isArray(where.OR) && where.OR.length > 0) {
    const inst = row.instituteId ? mockInstitutes.get(row.instituteId) : null;
    const anyMatch = where.OR.some((clause: any) => {
      if (clause.fullName?.contains) {
        return row.fullName.toLowerCase().includes(String(clause.fullName.contains).toLowerCase());
      }
      if (clause.email?.contains) {
        return row.email.toLowerCase().includes(String(clause.email.contains).toLowerCase());
      }
      if (clause.institute?.code?.contains && inst) {
        return inst.code.toLowerCase().includes(String(clause.institute.code.contains).toLowerCase());
      }
      if (clause.institute?.name?.contains && inst) {
        return inst.name.toLowerCase().includes(String(clause.institute.name.contains).toLowerCase());
      }
      return false;
    });
    if (!anyMatch) return false;
  }
  return true;
}

function pickProfileSelect(row: MockProfileRow, select?: Record<string, any>) {
  if (!select) return { ...row };
  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(select)) {
    if (!val) continue;
    if (key === 'institute') {
      const inst = row.instituteId ? mockInstitutes.get(row.instituteId) ?? null : null;
      if (!inst) {
        out.institute = null;
      } else if (val.select) {
        const instOut: Record<string, any> = {};
        for (const [ik, iv] of Object.entries(val.select)) {
          if (iv) instOut[ik] = (inst as any)[ik];
        }
        out.institute = instOut;
      } else {
        out.institute = { ...inst };
      }
    } else if (key === 'companyProfile' || key === 'studentProfile' || key === 'facultyProfile') {
      out[key] = null;
    } else if (key === 'headOfDepartments') {
      out[key] = [];
    } else {
      out[key] = (row as any)[key];
    }
  }
  return out;
}

const originals = {
  instituteFindUnique: prisma.institute.findUnique,
  profileCount: prisma.profile.count,
  profileFindMany: prisma.profile.findMany,
  profileFindUnique: prisma.profile.findUnique,
  profileCreate: prisma.profile.create,
  profileUpdate: prisma.profile.update,
  auditCreate: prisma.auditLog.create,
};

function installMocks() {
  (prisma.institute as any).findUnique = async ({ where, select }: any) => {
    const inst = where?.id ? mockInstitutes.get(where.id) : null;
    if (!inst) return null;
    if (!select) return { ...inst };
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(select)) {
      if (v) out[k] = (inst as any)[k];
    }
    return out;
  };

  (prisma.profile as any).count = async ({ where }: any = {}) => {
    let count = 0;
    for (const row of mockProfiles.values()) {
      if (matchesProfileWhere(row, where)) count += 1;
    }
    return count;
  };

  (prisma.profile as any).findMany = async ({ where, select, skip = 0, take = 50 }: any = {}) => {
    const matched = Array.from(mockProfiles.values()).filter((row) =>
      matchesProfileWhere(row, where)
    );
    matched.sort((a, b) => {
      const diff = b.createdAt.getTime() - a.createdAt.getTime();
      if (diff !== 0) return diff;
      return a.fullName.localeCompare(b.fullName);
    });
    return matched.slice(skip, skip + take).map((row) => pickProfileSelect(row, select));
  };

  (prisma.profile as any).findUnique = async ({ where, select }: any) => {
    for (const row of mockProfiles.values()) {
      if (where?.id && row.id === where.id) return pickProfileSelect(row, select);
      if (where?.email && row.email === where.email) return pickProfileSelect(row, select);
    }
    return null;
  };

  (prisma.profile as any).create = async ({ data, select }: any) => {
    // Enforce DB CHECK constraint: role <> 'tpo' OR institute_id IS NOT NULL
    if (data.role === AppRole.tpo && !data.instituteId) {
      throw new Error('CHECK constraint violation: chk_profiles_tpo_requires_institute');
    }
    const now = new Date();
    const row: MockProfileRow = {
      id: crypto.randomUUID(),
      email: data.email,
      fullName: data.fullName,
      role: data.role,
      accountStatus: data.accountStatus ?? AccountStatus.active,
      passwordHash: data.passwordHash ?? null,
      phone: data.phone ?? null,
      avatarUrl: null,
      designation: data.designation ?? null,
      qualification: null,
      instituteId: data.instituteId ?? null,
      tokenVersion: data.tokenVersion ?? 0,
      createdAt: now,
      updatedAt: now,
    };
    mockProfiles.set(row.id, row);
    return pickProfileSelect(row, select);
  };

  (prisma.profile as any).update = async ({ where, data, select }: any) => {
    const existing = mockProfiles.get(where.id);
    if (!existing) throw new Error('Profile not found');

    const nextInstituteId =
      data.institute?.connect?.id !== undefined
        ? data.institute.connect.id
        : data.instituteId !== undefined
          ? data.instituteId
          : existing.instituteId;

    const nextRole = data.role ?? existing.role;
    if (nextRole === AppRole.tpo && !nextInstituteId) {
      throw new Error('CHECK constraint violation: chk_profiles_tpo_requires_institute');
    }

    const nextTokenVersion =
      typeof data.tokenVersion?.increment === 'number'
        ? existing.tokenVersion + data.tokenVersion.increment
        : existing.tokenVersion;

    const updated: MockProfileRow = {
      ...existing,
      fullName: data.fullName ?? existing.fullName,
      email: data.email ?? existing.email,
      phone: data.phone !== undefined ? data.phone : existing.phone,
      designation: data.designation !== undefined ? data.designation : existing.designation,
      accountStatus: data.accountStatus ?? existing.accountStatus,
      instituteId: nextInstituteId,
      tokenVersion: nextTokenVersion,
      updatedAt: new Date(existing.updatedAt.getTime() + 1000),
    };
    mockProfiles.set(updated.id, updated);
    return pickProfileSelect(updated, select);
  };

  (prisma.auditLog as any).create = async ({ data }: any) => {
    const row: MockAuditRow = {
      id: crypto.randomUUID(),
      actorId: data.actorId ?? null,
      actorRole: data.actorRole ?? null,
      action: data.action,
      entityType: data.entityType,
      entityId: data.entityId ?? null,
      details: data.details ?? null,
      ipAddress: data.ipAddress ?? null,
      createdAt: new Date(),
    };
    auditLogs.push(row);
    return row;
  };
}

function restoreMocks() {
  (prisma.institute as any).findUnique = originals.instituteFindUnique;
  (prisma.profile as any).count = originals.profileCount;
  (prisma.profile as any).findMany = originals.profileFindMany;
  (prisma.profile as any).findUnique = originals.profileFindUnique;
  (prisma.profile as any).create = originals.profileCreate;
  (prisma.profile as any).update = originals.profileUpdate;
  (prisma.auditLog as any).create = originals.auditCreate;
}

let server: http.Server;
let baseUrl = '';

async function requestJson(
  path: string,
  options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}
): Promise<{ status: number; body: any; rawText: string; setCookie: string | null }> {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  let payload: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(options.body);
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: payload,
  });
  const rawText = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(rawText);
  } catch {
    body = rawText;
  }
  return {
    status: res.status,
    body,
    rawText,
    setCookie: res.headers.get('set-cookie'),
  };
}

const VALID_TPO_PASSWORD = 'TpoStrongPassword#2026!';

describe('Stage 4A — Super Admin Institute-Scoped TPO Management', () => {
  let saToken: string;

  before(async () => {
    installMocks();
    saToken = signSuperAdminToken({
      sub: SA_ID,
      email: 'superadmin.stage4a@interora.test',
      role: AppRole.super_admin,
      tokenVersion: 0,
    });

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    restoreMocks();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  beforeEach(() => {
    seedBaseProfiles();
    auditLogs.length = 0;
  });

  it('1. Rejects unauthenticated, student, legacy admin, and TPO tokens on /api/super-admin/tpos*', async () => {
    const tpoId = crypto.randomUUID();
    const tpoToken = signToken({
      sub: tpoId,
      email: 'tpo.blocked@interora.test',
      role: AppRole.tpo,
      tokenVersion: 0,
    });
    const studentToken = signToken({
      sub: STUDENT_ID,
      email: 'student.stage4a@interora.test',
      role: AppRole.student,
      tokenVersion: 0,
    });
    const adminToken = signToken({
      sub: ADMIN_ID,
      email: 'legacy.admin.stage4a@interora.test',
      role: AppRole.admin,
      tokenVersion: 0,
    });

    // Unauthenticated
    const unauth = await requestJson('/api/super-admin/tpos');
    assert.equal(unauth.status, 401);

    // Regular cookies / tokens
    for (const token of [studentToken, adminToken, tpoToken]) {
      const r1 = await requestJson('/api/super-admin/tpos', {
        headers: { Cookie: `interora_session=${token}` },
      });
      assert.equal(r1.status, 401);

      const r2 = await requestJson('/api/super-admin/tpos', {
        method: 'POST',
        headers: { Cookie: `interora_sa_session=${token}` },
        body: {
          fullName: 'Bypass Attempt',
          email: 'bypass@interora.test',
          instituteId: INST_ACTIVE_1_ID,
          initialPassword: VALID_TPO_PASSWORD,
        },
      });
      assert.equal(r2.status, 401);
    }
  });

  it('2. Creates multiple TPOs per institute, hashes password, enforces strong password, and hides sensitive fields', async () => {
    const res1 = await requestJson('/api/super-admin/tpos', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'Dr. Sneha Deshmukh',
        email: '  Sneha.TPO@IITMain.EDU ',
        instituteId: INST_ACTIVE_1_ID,
        initialPassword: VALID_TPO_PASSWORD,
        phone: '+91 98220 11002',
        designation: 'Chief TPO',
      },
    });
    assert.equal(res1.status, 201);
    assert.equal(res1.body.data.role, 'tpo');
    assert.equal(res1.body.data.email, 'sneha.tpo@iitmain.edu');
    assert.equal(res1.body.data.instituteId, INST_ACTIVE_1_ID);
    assert.equal(res1.body.data.institute.code, 'IIT-MAIN');
    assert.equal(res1.rawText.includes('passwordHash'), false);
    assert.equal(res1.rawText.includes(VALID_TPO_PASSWORD), false);
    assert.equal(res1.rawText.includes('tokenVersion'), false);

    // Second TPO assigned to the SAME institute is permitted
    const res2 = await requestJson('/api/super-admin/tpos', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'Amit Joshi',
        email: 'amit.tpo@iitmain.edu',
        instituteId: INST_ACTIVE_1_ID,
        initialPassword: VALID_TPO_PASSWORD,
      },
    });
    assert.equal(res2.status, 201);
    assert.equal(res2.body.data.instituteId, INST_ACTIVE_1_ID);

    // Stored hash is bcrypt and distinct from plaintext
    const stored1 = mockProfiles.get(res1.body.data.id)!;
    assert.ok(stored1.passwordHash);
    assert.equal(await bcrypt.compare(VALID_TPO_PASSWORD, stored1.passwordHash!), true);

    // Audit records exist without leaking password/hash
    assert.equal(auditLogs.length, 2);
    assert.equal(auditLogs[0].action, 'TPO_CREATED');
    assert.equal(auditLogs[0].actorId, SA_ID);
    assert.equal(auditLogs[0].actorRole, 'super_admin');
    assert.equal(auditLogs[0].entityType, 'profile');
    assert.equal(auditLogs[0].entityId, res1.body.data.id);
    assert.equal(JSON.stringify(auditLogs).includes(VALID_TPO_PASSWORD), false);
    assert.equal(JSON.stringify(auditLogs).includes(stored1.passwordHash!), false);
  });

  it('3. Enforces institute assignment, weak password rejection, duplicate email 409, and rejects inactive institute', async () => {
    // Missing instituteId
    const missingInst = await requestJson('/api/super-admin/tpos', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'No Institute TPO',
        email: 'noinst@interora.test',
        initialPassword: VALID_TPO_PASSWORD,
      },
    });
    assert.equal(missingInst.status, 400);

    // Inactive institute rejected
    const inactiveInst = await requestJson('/api/super-admin/tpos', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'Inactive Inst TPO',
        email: 'inactinst@interora.test',
        instituteId: INST_INACTIVE_ID,
        initialPassword: VALID_TPO_PASSWORD,
      },
    });
    assert.equal(inactiveInst.status, 400);

    // Nonexistent institute rejected
    const unknownInst = await requestJson('/api/super-admin/tpos', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'Unknown Inst TPO',
        email: 'unkinst@interora.test',
        instituteId: crypto.randomUUID(),
        initialPassword: VALID_TPO_PASSWORD,
      },
    });
    assert.equal(unknownInst.status, 404);

    // Weak password rejected
    const weakPwd = await requestJson('/api/super-admin/tpos', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'Weak Pwd TPO',
        email: 'weak@interora.test',
        instituteId: INST_ACTIVE_1_ID,
        initialPassword: 'weak',
      },
    });
    assert.equal(weakPwd.status, 400);

    // Existing admin/student email cannot be promoted or duplicated
    const dupAdmin = await requestJson('/api/super-admin/tpos', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'Promote Attempt',
        email: 'legacy.admin.stage4a@interora.test',
        instituteId: INST_ACTIVE_1_ID,
        initialPassword: VALID_TPO_PASSWORD,
      },
    });
    assert.equal(dupAdmin.status, 409);

    // Untrusted role/accountStatus fields rejected by strict Zod schema
    const tampered = await requestJson('/api/super-admin/tpos', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'Tamper Attempt',
        email: 'tamper@interora.test',
        instituteId: INST_ACTIVE_1_ID,
        initialPassword: VALID_TPO_PASSWORD,
        role: 'super_admin',
      },
    });
    assert.equal(tampered.status, 400);
  });

  it('4. Lists, searches, filters by institute/status, paginates, and retrieves single TPO cleanly', async () => {
    await requestJson('/api/super-admin/tpos', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'Priya Nair',
        email: 'priya.tpo@iitmain.edu',
        instituteId: INST_ACTIVE_1_ID,
        initialPassword: VALID_TPO_PASSWORD,
      },
    });
    const tpo2 = await requestJson('/api/super-admin/tpos', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'Rohan Kulkarni',
        email: 'rohan.tpo@isec.edu',
        instituteId: INST_ACTIVE_2_ID,
        initialPassword: VALID_TPO_PASSWORD,
      },
    });

    // Deactivate tpo2 to verify status filter
    await requestJson(`/api/super-admin/tpos/${tpo2.body.data.id}/status`, {
      method: 'PATCH',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: { status: 'inactive' },
    });

    const listAll = await requestJson('/api/super-admin/tpos?page=1&limit=1', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(listAll.status, 200);
    assert.equal(listAll.body.data.length, 1);
    assert.deepEqual(listAll.body.meta, { total: 2, page: 1, perPage: 1, totalPages: 2 });

    const byInst = await requestJson(`/api/super-admin/tpos?instituteId=${INST_ACTIVE_2_ID}`, {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(byInst.status, 200);
    assert.equal(byInst.body.data.length, 1);
    assert.equal(byInst.body.data[0].email, 'rohan.tpo@isec.edu');

    const byStatus = await requestJson('/api/super-admin/tpos?status=active', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(byStatus.status, 200);
    assert.equal(byStatus.body.data.length, 1);
    assert.equal(byStatus.body.data[0].email, 'priya.tpo@iitmain.edu');

    const bySearch = await requestJson('/api/super-admin/tpos?search=isec', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(bySearch.status, 200);
    assert.equal(bySearch.body.data.length, 1);

    // Get by ID works for TPO, returns 404 for non-TPO (e.g. legacy admin or student)
    const getOne = await requestJson(`/api/super-admin/tpos/${tpo2.body.data.id}`, {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(getOne.status, 200);
    assert.equal(getOne.body.data.id, tpo2.body.data.id);

    const getStudentViaTpoRoute = await requestJson(`/api/super-admin/tpos/${STUDENT_ID}`, {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(getStudentViaTpoRoute.status, 404);
  });

  it('5. Updates details, bumps tokenVersion on institute reassignment & deactivation, and audits changes', async () => {
    const created = await requestJson('/api/super-admin/tpos', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'Meera Iyer',
        email: 'meera.tpo@iitmain.edu',
        instituteId: INST_ACTIVE_1_ID,
        initialPassword: VALID_TPO_PASSWORD,
      },
    });
    const tpoId = created.body.data.id;

    // Sign in via regular /api/auth/login -> succeeds and issues regular session cookie
    const loginRes = await requestJson('/api/auth/login', {
      method: 'POST',
      body: { email: 'meera.tpo@iitmain.edu', password: VALID_TPO_PASSWORD },
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.setCookie && loginRes.setCookie.includes('interora_session='));
    const cookieHeader = loginRes.setCookie.split(';')[0];

    // Regular /api/auth/me works, while /api/admin/* and /api/super-admin/* reject TPO
    const meOk = await requestJson('/api/auth/me', { headers: { Cookie: cookieHeader } });
    assert.equal(meOk.status, 200);
    assert.equal(meOk.body.data.role, 'tpo');

    const adminBlocked = await requestJson('/api/admin/companies', {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(adminBlocked.status, 403);

    const saBlocked = await requestJson('/api/super-admin/institutes', {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(saBlocked.status, 401);

    // Reassign to inactive institute rejected
    const badReassign = await requestJson(`/api/super-admin/tpos/${tpoId}`, {
      method: 'PATCH',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: { instituteId: INST_INACTIVE_ID },
    });
    assert.equal(badReassign.status, 400);

    // Reassign to second active institute -> bumps tokenVersion & invalidates old cookie!
    const reassigned = await requestJson(`/api/super-admin/tpos/${tpoId}`, {
      method: 'PATCH',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        fullName: 'Meera Iyer-Patel',
        instituteId: INST_ACTIVE_2_ID,
      },
    });
    assert.equal(reassigned.status, 200);
    assert.equal(reassigned.body.data.instituteId, INST_ACTIVE_2_ID);
    assert.equal(mockProfiles.get(tpoId)!.tokenVersion, 1);

    const oldSessionAfterReassign = await requestJson('/api/auth/me', {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(oldSessionAfterReassign.status, 401);

    // Deactivate TPO -> bumps tokenVersion and blocks regular login
    const deactivated = await requestJson(`/api/super-admin/tpos/${tpoId}/status`, {
      method: 'PATCH',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: { status: 'inactive' },
    });
    assert.equal(deactivated.status, 200);
    assert.equal(deactivated.body.data.accountStatus, 'inactive');
    assert.equal(mockProfiles.get(tpoId)!.tokenVersion, 2);

    const loginWhenInactive = await requestJson('/api/auth/login', {
      method: 'POST',
      body: { email: 'meera.tpo@iitmain.edu', password: VALID_TPO_PASSWORD },
    });
    assert.equal(loginWhenInactive.status, 401);

    // Reactivate TPO
    const reactivated = await requestJson(`/api/super-admin/tpos/${tpoId}/status`, {
      method: 'PATCH',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: { status: 'active' },
    });
    assert.equal(reactivated.status, 200);
    assert.equal(reactivated.body.data.accountStatus, 'active');

    // Hard delete blocked
    const delRes = await requestJson(`/api/super-admin/tpos/${tpoId}`, {
      method: 'DELETE',
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(delRes.status, 404);

    assert.deepEqual(
      auditLogs.map((a) => a.action),
      ['TPO_CREATED', 'TPO_UPDATED', 'TPO_DEACTIVATED', 'TPO_ACTIVATED']
    );
  });

  it('6. Public /api/auth/register rejects TPO self-registration and DB constraint blocks unassigned TPO', async () => {
    const regAttempt = await requestJson('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'self.tpo@interora.test',
        password: VALID_TPO_PASSWORD,
        fullName: 'Self TPO',
        role: 'tpo',
      },
    });
    assert.equal(regAttempt.status, 400);

    await assert.rejects(
      () =>
        prisma.profile.create({
          data: {
            email: 'unassigned.tpo@interora.test',
            fullName: 'Unassigned TPO',
            role: AppRole.tpo,
          },
        }),
      /chk_profiles_tpo_requires_institute/
    );
  });
});
