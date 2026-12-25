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
import { AccountStatus, AppRole, InstituteStatus } from '@prisma/client';
import { createApp } from '../app';
import prisma from '../services/prisma.service';
import { signSuperAdminToken, signToken } from '../utils/jwt';

// ─────────────────────────────────────────────────────────────────────────────
// Isolated Stage 3A Super Admin Institute CRUD Tests (Mocked Prisma — No Neon)
// ─────────────────────────────────────────────────────────────────────────────

interface MockProfileRow {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: AppRole;
  accountStatus: AccountStatus;
  tokenVersion: number;
}

interface MockInstituteRow {
  id: string;
  code: string;
  name: string;
  domain: string | null;
  city: string | null;
  state: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  status: InstituteStatus;
  deactivatedAt: Date | null;
  createdById: string | null;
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
const TPO_ID = crypto.randomUUID();

const mockProfiles = new Map<string, MockProfileRow>([
  [
    SA_ID,
    {
      id: SA_ID,
      email: 'superadmin.stage3a@interora.test',
      passwordHash: '$2a$12$saSecretHashNeverLogged00000000000000000000000000000',
      fullName: 'Stage 3A Super Admin',
      role: AppRole.super_admin,
      accountStatus: AccountStatus.active,
      tokenVersion: 0,
    },
  ],
  [
    STUDENT_ID,
    {
      id: STUDENT_ID,
      email: 'student.stage3a@interora.test',
      passwordHash: '$2a$12$studentHash000000000000000000000000000000000000000000',
      fullName: 'Student User',
      role: AppRole.student,
      accountStatus: AccountStatus.active,
      tokenVersion: 0,
    },
  ],
  [
    ADMIN_ID,
    {
      id: ADMIN_ID,
      email: 'legacy.admin.stage3a@interora.test',
      passwordHash: '$2a$12$adminHash00000000000000000000000000000000000000000000',
      fullName: 'Legacy Admin Alias',
      role: AppRole.admin,
      accountStatus: AccountStatus.active,
      tokenVersion: 0,
    },
  ],
  [
    TPO_ID,
    {
      id: TPO_ID,
      email: 'tpo.stage3a@interora.test',
      passwordHash: '$2a$12$tpoHash0000000000000000000000000000000000000000000000',
      fullName: 'Institute TPO User',
      role: AppRole.tpo,
      accountStatus: AccountStatus.active,
      tokenVersion: 0,
    },
  ],
]);

const institutes = new Map<string, MockInstituteRow>();
const auditLogs: MockAuditRow[] = [];

function matchesWhere(row: MockInstituteRow, where?: any): boolean {
  if (!where) return true;
  if (where.id !== undefined && row.id !== where.id) return false;
  if (where.NOT?.id !== undefined && row.id === where.NOT.id) return false;
  if (where.code !== undefined && row.code !== where.code) return false;
  if (where.domain !== undefined && row.domain !== where.domain) return false;
  if (where.status !== undefined && row.status !== where.status) return false;
  if (Array.isArray(where.OR) && where.OR.length > 0) {
    const anyMatch = where.OR.some((clause: any) => {
      if (clause.name?.contains) {
        return row.name.toLowerCase().includes(String(clause.name.contains).toLowerCase());
      }
      if (clause.code?.contains) {
        return row.code.toLowerCase().includes(String(clause.code.contains).toLowerCase());
      }
      return false;
    });
    if (!anyMatch) return false;
  }
  return true;
}

function pickInstituteSelect(row: MockInstituteRow, select?: Record<string, boolean>) {
  if (!select) return { ...row };
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(select)) {
    if (v) out[k] = (row as any)[k];
  }
  return out;
}

const originals = {
  profileFindUnique: prisma.profile.findUnique,
  instituteCount: prisma.institute.count,
  instituteFindMany: prisma.institute.findMany,
  instituteFindUnique: prisma.institute.findUnique,
  instituteFindFirst: prisma.institute.findFirst,
  instituteCreate: prisma.institute.create,
  instituteUpdate: prisma.institute.update,
  auditCreate: prisma.auditLog.create,
  transaction: prisma.$transaction,
  profileCreate: prisma.profile.create,
};

function installMocks() {
  (prisma as any).$transaction = async (cb: any) => cb(prisma);
  (prisma.profile as any).create = async ({ data }: any) => {
    const now = new Date();
    const row = {
      id: crypto.randomUUID(),
      ...data,
      createdAt: now,
      updatedAt: now,
    };
    mockProfiles.set(row.id, row);
    return row;
  };

  (prisma.profile as any).findUnique = async ({ where }: any) => {
    if (where?.id) {
      const p = mockProfiles.get(where.id);
      return p ? { ...p } : null;
    }
    if (where?.email) {
      for (const p of mockProfiles.values()) {
        if (p.email === where.email) return { ...p };
      }
    }
    return null;
  };

  (prisma.institute as any).count = async ({ where }: any = {}) => {
    let count = 0;
    for (const row of institutes.values()) {
      if (matchesWhere(row, where)) count += 1;
    }
    return count;
  };

  (prisma.institute as any).findMany = async ({ where, select, skip = 0, take = 50 }: any = {}) => {
    const matched = Array.from(institutes.values()).filter((row) => matchesWhere(row, where));
    matched.sort((a, b) => {
      const diff = b.createdAt.getTime() - a.createdAt.getTime();
      if (diff !== 0) return diff;
      return a.code.localeCompare(b.code);
    });
    return matched.slice(skip, skip + take).map((row) => pickInstituteSelect(row, select));
  };

  (prisma.institute as any).findUnique = async ({ where, select }: any) => {
    for (const row of institutes.values()) {
      if (where?.id && row.id === where.id) return pickInstituteSelect(row, select);
      if (where?.code && row.code === where.code) return pickInstituteSelect(row, select);
      if (where?.domain && row.domain === where.domain) return pickInstituteSelect(row, select);
    }
    return null;
  };

  (prisma.institute as any).findFirst = async ({ where, select }: any) => {
    for (const row of institutes.values()) {
      if (matchesWhere(row, where)) return pickInstituteSelect(row, select);
    }
    return null;
  };

  (prisma.institute as any).create = async ({ data, select }: any) => {
    const now = new Date();
    const row: MockInstituteRow = {
      id: crypto.randomUUID(),
      code: data.code,
      name: data.name,
      domain: data.domain ?? null,
      city: data.city ?? null,
      state: data.state ?? null,
      contactEmail: data.contactEmail ?? null,
      contactPhone: data.contactPhone ?? null,
      status: data.status ?? InstituteStatus.active,
      deactivatedAt: data.deactivatedAt ?? null,
      createdById: data.createdById ?? null,
      createdAt: now,
      updatedAt: now,
    };
    institutes.set(row.id, row);
    return pickInstituteSelect(row, select);
  };

  (prisma.institute as any).update = async ({ where, data, select }: any) => {
    const existing = institutes.get(where.id);
    if (!existing) throw new Error('Not found');
    const updated: MockInstituteRow = {
      ...existing,
      ...data,
      updatedAt: new Date(existing.updatedAt.getTime() + 1000),
    };
    institutes.set(updated.id, updated);
    return pickInstituteSelect(updated, select);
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
  (prisma.profile as any).findUnique = originals.profileFindUnique;
  (prisma.institute as any).count = originals.instituteCount;
  (prisma.institute as any).findMany = originals.instituteFindMany;
  (prisma.institute as any).findUnique = originals.instituteFindUnique;
  (prisma.institute as any).findFirst = originals.instituteFindFirst;
  (prisma.institute as any).create = originals.instituteCreate;
  (prisma.institute as any).update = originals.instituteUpdate;
  (prisma.auditLog as any).create = originals.auditCreate;
  (prisma as any).$transaction = originals.transaction;
  (prisma.profile as any).create = originals.profileCreate;
}

let server: http.Server;
let baseUrl = '';

async function requestJson(
  path: string,
  options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}
): Promise<{ status: number; body: any; rawText: string }> {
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
  return { status: res.status, body, rawText };
}

function seedSampleInstitutes(): MockInstituteRow[] {
  const t0 = Date.UTC(2026, 11, 20, 10, 0, 0);
  const rows: MockInstituteRow[] = [
    {
      id: crypto.randomUUID(),
      code: 'IIT-MAIN',
      name: 'Interora Institute of Technology',
      domain: 'iitmain.interora.edu',
      city: 'Pune',
      state: 'Maharashtra',
      contactEmail: 'office@iitmain.interora.edu',
      contactPhone: '+91 20 4100 2200',
      status: InstituteStatus.active,
      deactivatedAt: null,
      createdById: SA_ID,
      createdAt: new Date(t0 + 3000),
      updatedAt: new Date(t0 + 3000),
    },
    {
      id: crypto.randomUUID(),
      code: 'ISEC-WEST',
      name: 'Interora School of Engineering',
      domain: 'isec.interora.edu',
      city: 'Mumbai',
      state: 'Maharashtra',
      contactEmail: null,
      contactPhone: null,
      status: InstituteStatus.active,
      deactivatedAt: null,
      createdById: SA_ID,
      createdAt: new Date(t0 + 2000),
      updatedAt: new Date(t0 + 2000),
    },
    {
      id: crypto.randomUUID(),
      code: 'ICDS-NORTH',
      name: 'Interora College of Data Science',
      domain: null,
      city: 'Jaipur',
      state: 'Rajasthan',
      contactEmail: null,
      contactPhone: null,
      status: InstituteStatus.inactive,
      deactivatedAt: new Date(t0 + 1500),
      createdById: SA_ID,
      createdAt: new Date(t0 + 1000),
      updatedAt: new Date(t0 + 1500),
    },
  ];
  for (const r of rows) institutes.set(r.id, r);
  return rows;
}

describe('Stage 3A — Super Admin Institute Management CRUD', () => {
  let saToken: string;

  before(async () => {
    installMocks();
    saToken = signSuperAdminToken({
      sub: SA_ID,
      email: mockProfiles.get(SA_ID)!.email,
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
    institutes.clear();
    auditLogs.length = 0;
  });

  // ── Authentication & Authorization ──────────────────────────────────────────

  it('1. Rejects unauthenticated requests across all institute endpoints', async () => {
    const id = crypto.randomUUID();
    const checks = await Promise.all([
      requestJson('/api/super-admin/institutes'),
      requestJson(`/api/super-admin/institutes/${id}`),
      requestJson('/api/super-admin/institutes', {
        method: 'POST',
        body: { code: 'NEW1', name: 'New Institute' },
      }),
      requestJson(`/api/super-admin/institutes/${id}`, {
        method: 'PATCH',
        body: { name: 'Updated' },
      }),
      requestJson(`/api/super-admin/institutes/${id}/status`, {
        method: 'PATCH',
        body: { status: 'inactive' },
      }),
    ]);

    for (const res of checks) {
      assert.equal(res.status, 401);
      assert.equal(res.body.success, false);
    }
  });

  it('2. Rejects regular student, legacy admin, and TPO tokens across institute endpoints', async () => {
    const [existing] = seedSampleInstitutes();
    const studentToken = signToken({
      sub: STUDENT_ID,
      email: mockProfiles.get(STUDENT_ID)!.email,
      role: AppRole.student,
      tokenVersion: 0,
    });
    const legacyAdminToken = signToken({
      sub: ADMIN_ID,
      email: mockProfiles.get(ADMIN_ID)!.email,
      role: AppRole.admin,
      tokenVersion: 0,
    });
    const tpoToken = signToken({
      sub: TPO_ID,
      email: mockProfiles.get(TPO_ID)!.email,
      role: AppRole.tpo,
      tokenVersion: 0,
    });

    for (const token of [studentToken, legacyAdminToken, tpoToken]) {
      const viaRegularCookie = await requestJson('/api/super-admin/institutes', {
        headers: { Cookie: `interora_session=${token}` },
      });
      assert.equal(viaRegularCookie.status, 401);

      const viaSaCookie = await requestJson(`/api/super-admin/institutes/${existing.id}`, {
        headers: { Cookie: `interora_sa_session=${token}` },
      });
      assert.equal(viaSaCookie.status, 401);

      const postAttempt = await requestJson('/api/super-admin/institutes', {
        method: 'POST',
        headers: { Cookie: `interora_sa_session=${token}` },
        body: { code: 'UNAUTH', name: 'Unauthorized Institute' },
      });
      assert.equal(postAttempt.status, 401);
    }
  });

  it('3. Accepts authenticated Super Admin and supports list, search, status filter, and pagination', async () => {
    seedSampleInstitutes();

    const page1 = await requestJson('/api/super-admin/institutes?page=1&limit=2', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(page1.status, 200);
    assert.equal(page1.body.success, true);
    assert.equal(page1.body.data.length, 2);
    assert.deepEqual(page1.body.meta, {
      total: 3,
      page: 1,
      perPage: 2,
      totalPages: 2,
    });

    const page2 = await requestJson('/api/super-admin/institutes?page=2&limit=2', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(page2.status, 200);
    assert.equal(page2.body.data.length, 1);
    assert.equal(page2.body.data[0].code, 'ICDS-NORTH');

    const bySearch = await requestJson('/api/super-admin/institutes?search=isec', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(bySearch.status, 200);
    assert.equal(bySearch.body.data.length, 1);
    assert.equal(bySearch.body.data[0].code, 'ISEC-WEST');

    const inactiveOnly = await requestJson('/api/super-admin/institutes?status=inactive', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(inactiveOnly.status, 200);
    assert.equal(inactiveOnly.body.data.length, 1);
    assert.equal(inactiveOnly.body.data[0].status, 'inactive');
  });

  // ── Read Single & Validation ────────────────────────────────────────────────

  it('4. Retrieves institute by ID and rejects missing ID (404) and invalid UUID (400)', async () => {
    const [first] = seedSampleInstitutes();

    const found = await requestJson(`/api/super-admin/institutes/${first.id}`, {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(found.status, 200);
    assert.equal(found.body.data.id, first.id);
    assert.equal(found.body.data.code, 'IIT-MAIN');

    const missing = await requestJson(`/api/super-admin/institutes/${crypto.randomUUID()}`, {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(missing.status, 404);

    const invalid = await requestJson('/api/super-admin/institutes/not-a-uuid', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(invalid.status, 400);
  });

  // ── Creation, Normalization & Conflict Handling ─────────────────────────────

  it('5. Creates institute, normalizes code/domain, sets creator from session, and writes audit log', async () => {
    const res = await requestJson('/api/super-admin/institutes', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        code: '  sit_nagpur  ',
        name: '  Symbiosis Tech Campus  ',
        domain: '  SIT.Interora.EDU  ',
        city: 'Nagpur',
        state: 'Maharashtra',
        contactEmail: 'Office@Sit.Interora.EDU',
        contactPhone: '+91 712 222 3344',
        dean: {
          fullName: 'Dr. Test Dean',
          email: 'dean.sit@interora.edu',
          password: 'StrongDeanPassword!123',
        },
      },
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.code, 'SIT_NAGPUR');
    assert.equal(res.body.data.name, 'Symbiosis Tech Campus');
    assert.equal(res.body.data.domain, 'sit.interora.edu');
    assert.equal(res.body.data.contactEmail, 'office@sit.interora.edu');
    assert.equal(res.body.data.status, 'active');
    assert.equal(res.body.data.deactivatedAt, null);
    assert.equal(res.body.data.createdById, SA_ID);

    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'INSTITUTE_CREATED');
    assert.equal(auditLogs[0].actorId, SA_ID);
    assert.equal(auditLogs[0].actorRole, 'super_admin');
    assert.equal(auditLogs[0].entityType, 'institute');
    assert.equal(auditLogs[0].entityId, res.body.data.id);
    const serializedAudit = JSON.stringify(auditLogs[0]);
    assert.equal(serializedAudit.includes(saToken), false);
    assert.equal(serializedAudit.includes('passwordHash'), false);
    assert.equal(serializedAudit.includes('Office@Sit.Interora.EDU'), false);
  });

  it('6. Rejects missing/blank required fields, tampered creator/id fields, and duplicate code/domain', async () => {
    seedSampleInstitutes();

    const missingFields = await requestJson('/api/super-admin/institutes', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: { code: '   ', name: '' },
    });
    assert.equal(missingFields.status, 400);

    const untrustedCreator = await requestJson('/api/super-admin/institutes', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        code: 'VALID-NEW',
        name: 'Valid New Institute',
        createdById: STUDENT_ID,
      },
    });
    assert.equal(untrustedCreator.status, 400);

    const dupCode = await requestJson('/api/super-admin/institutes', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        code: 'iit-main',
        name: 'Duplicate Code Campus',
        dean: {
          fullName: 'Dr. Dup Code',
          email: 'dean.dupcode@interora.edu',
          password: 'StrongDeanPassword!123',
        },
      },
    });
    assert.equal(dupCode.status, 409);

    const dupDomain = await requestJson('/api/super-admin/institutes', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        code: 'UNIQUE-CODE',
        name: 'Duplicate Domain Campus',
        domain: 'ISEC.INTERORA.EDU',
        dean: {
          fullName: 'Dr. Dup Dom',
          email: 'dean.dupdom@interora.edu',
          password: 'StrongDeanPassword!123',
        },
      },
    });
    assert.equal(dupDomain.status, 409);

    // Multiple institutes with null/blank domain are permitted
    const noDomain = await requestJson('/api/super-admin/institutes', {
      method: 'POST',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        code: 'NO-DOM-2',
        name: 'No Domain Campus Two',
        domain: '',
        dean: {
          fullName: 'Dr. No Dom',
          email: 'dean.nodom@interora.edu',
          password: 'StrongDeanPassword!123',
        },
      },
    });
    assert.equal(noDomain.status, 201);
    assert.equal(noDomain.body.data.domain, null);
  });

  // ── Update, Lifecycle & Hard-Delete Prevention ──────────────────────────────

  it('7. Updates permitted details, enforces conflicts, rejects protected fields, and writes audit log', async () => {
    const [first] = seedSampleInstitutes();

    const tampered = await requestJson(`/api/super-admin/institutes/${first.id}`, {
      method: 'PATCH',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        name: 'Renamed',
        createdById: STUDENT_ID,
      },
    });
    assert.equal(tampered.status, 400);

    const dupDomainUpdate = await requestJson(`/api/super-admin/institutes/${first.id}`, {
      method: 'PATCH',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        domain: 'isec.interora.edu',
      },
    });
    assert.equal(dupDomainUpdate.status, 409);

    const updated = await requestJson(`/api/super-admin/institutes/${first.id}`, {
      method: 'PATCH',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: {
        name: 'Interora Institute of Tech — Flagship',
        domain: '  Flagship.Interora.EDU ',
        city: 'Pune Metro',
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.name, 'Interora Institute of Tech — Flagship');
    assert.equal(updated.body.data.domain, 'flagship.interora.edu');
    assert.equal(updated.body.data.city, 'Pune Metro');

    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'INSTITUTE_UPDATED');
    assert.equal(auditLogs[0].entityType, 'institute');
    assert.equal(auditLogs[0].entityId, first.id);
    assert.deepEqual((auditLogs[0].details as any).changedFields, ['name', 'domain', 'city']);

    const missingPatch = await requestJson(`/api/super-admin/institutes/${crypto.randomUUID()}`, {
      method: 'PATCH',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: { name: 'Missing' },
    });
    assert.equal(missingPatch.status, 404);
  });

  it('8. Deactivates and reactivates institute with deactivatedAt tracking, audit logs, and blocks hard deletion', async () => {
    const [first] = seedSampleInstitutes();

    // Prevent hard deletion
    const deleteRes = await requestJson(`/api/super-admin/institutes/${first.id}`, {
      method: 'DELETE',
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(deleteRes.status, 404);
    assert.equal(institutes.has(first.id), true);

    // Deactivate
    const deactivateRes = await requestJson(`/api/super-admin/institutes/${first.id}/status`, {
      method: 'PATCH',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: { status: 'inactive' },
    });
    assert.equal(deactivateRes.status, 200);
    assert.equal(deactivateRes.body.data.status, 'inactive');
    assert.ok(deactivateRes.body.data.deactivatedAt);

    // Activate
    const activateRes = await requestJson(`/api/super-admin/institutes/${first.id}/status`, {
      method: 'PATCH',
      headers: { Cookie: `interora_sa_session=${saToken}` },
      body: { status: 'active' },
    });
    assert.equal(activateRes.status, 200);
    assert.equal(activateRes.body.data.status, 'active');
    assert.equal(activateRes.body.data.deactivatedAt, null);

    // Missing institute 404
    const missingStatus = await requestJson(
      `/api/super-admin/institutes/${crypto.randomUUID()}/status`,
      {
        method: 'PATCH',
        headers: { Cookie: `interora_sa_session=${saToken}` },
        body: { status: 'inactive' },
      }
    );
    assert.equal(missingStatus.status, 404);

    assert.equal(auditLogs.length, 2);
    assert.equal(auditLogs[0].action, 'INSTITUTE_DEACTIVATED');
    assert.equal(auditLogs[1].action, 'INSTITUTE_ACTIVATED');
    assert.equal(auditLogs[0].actorId, SA_ID);
    assert.equal(auditLogs[0].actorRole, 'super_admin');
    assert.equal(auditLogs[0].entityType, 'institute');
    assert.equal(auditLogs[0].entityId, first.id);
  });
});
