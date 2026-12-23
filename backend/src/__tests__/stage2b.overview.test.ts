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
import {
  AccountStatus,
  AppRole,
  ApplicationStatus,
  CompanyStatus,
  InstituteStatus,
  PostingStatus,
  Prisma,
} from '@prisma/client';
import { createApp } from '../app';
import prisma from '../services/prisma.service';
import { signSuperAdminToken, signToken } from '../utils/jwt';

// ─────────────────────────────────────────────────────────────────────────────
// Isolated Stage 2B Super Admin Overview Tests (Mocked Prisma — No Neon)
// ─────────────────────────────────────────────────────────────────────────────

interface MockUserRow {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: AppRole;
  accountStatus: AccountStatus;
  tokenVersion: number;
}

const SA_ID = crypto.randomUUID();
const REGULAR_USER_ID = crypto.randomUUID();

const mockSuperAdmin: MockUserRow = {
  id: SA_ID,
  email: 'superadmin.stage2b@interora.test',
  passwordHash: '$2a$12$simulatedHashNotReturnedInResponses000000000000000000',
  fullName: 'Stage 2B Super Admin',
  role: AppRole.super_admin,
  accountStatus: AccountStatus.active,
  tokenVersion: 0,
};

const mockRegularUser: MockUserRow = {
  id: REGULAR_USER_ID,
  email: 'tpo.stage2b@interora.test',
  passwordHash: '$2a$12$regularHashNotReturnedInResponses0000000000000000000',
  fullName: 'Regular Admin Alias',
  role: AppRole.admin,
  accountStatus: AccountStatus.active,
  tokenVersion: 0,
};

let aggregateState = {
  totalInstitutes: 0,
  institutesByStatus: [] as Array<{ status: InstituteStatus; _count: { _all: number } }>,
  totalUsers: 0,
  usersByRole: [] as Array<{ role: AppRole; _count: { _all: number } }>,
  usersByStatus: [] as Array<{ accountStatus: AccountStatus; _count: { _all: number } }>,
  totalCompanies: 0,
  companiesByStatus: [] as Array<{ approvalStatus: CompanyStatus; _count: { _all: number } }>,
  totalPostings: 0,
  postingsByStatus: [] as Array<{ status: PostingStatus; _count: { _all: number } }>,
  totalApplications: 0,
  applicationsByStatus: [] as Array<{ status: ApplicationStatus; _count: { _all: number } }>,
  auditEventsLast24h: 0,
  recentAuditRows: [] as Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string | null;
    actorRole: string | null;
    createdAt: Date;
  }>,
  injectedError: null as Error | null,
};

const capturedGroupByCalls: Array<{ model: string; args: any }> = [];
let auditLogCreateCalls = 0;

const originals = {
  profileFindUnique: prisma.profile.findUnique,
  instituteCount: prisma.institute.count,
  instituteGroupBy: prisma.institute.groupBy,
  profileCount: prisma.profile.count,
  profileGroupBy: prisma.profile.groupBy,
  companyCount: prisma.companyProfile.count,
  companyGroupBy: prisma.companyProfile.groupBy,
  postingCount: prisma.internshipPosting.count,
  postingGroupBy: prisma.internshipPosting.groupBy,
  applicationCount: prisma.studentApplication.count,
  applicationGroupBy: prisma.studentApplication.groupBy,
  auditCount: prisma.auditLog.count,
  auditFindMany: prisma.auditLog.findMany,
  auditCreate: prisma.auditLog.create,
};

function installMocks() {
  (prisma.profile as any).findUnique = async ({ where }: any) => {
    if (where?.id === SA_ID) return { ...mockSuperAdmin };
    if (where?.id === REGULAR_USER_ID) return { ...mockRegularUser };
    return null;
  };

  (prisma.institute as any).count = async () => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    return aggregateState.totalInstitutes;
  };
  (prisma.institute as any).groupBy = async (args: any) => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    capturedGroupByCalls.push({ model: 'institute', args });
    return aggregateState.institutesByStatus;
  };

  (prisma.profile as any).count = async () => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    return aggregateState.totalUsers;
  };
  (prisma.profile as any).groupBy = async (args: any) => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    capturedGroupByCalls.push({ model: 'profile', args });
    if (args?.by?.includes('role')) return aggregateState.usersByRole;
    if (args?.by?.includes('accountStatus')) return aggregateState.usersByStatus;
    return [];
  };

  (prisma.companyProfile as any).count = async () => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    return aggregateState.totalCompanies;
  };
  (prisma.companyProfile as any).groupBy = async (args: any) => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    capturedGroupByCalls.push({ model: 'companyProfile', args });
    return aggregateState.companiesByStatus;
  };

  (prisma.internshipPosting as any).count = async () => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    return aggregateState.totalPostings;
  };
  (prisma.internshipPosting as any).groupBy = async (args: any) => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    capturedGroupByCalls.push({ model: 'internshipPosting', args });
    return aggregateState.postingsByStatus;
  };

  (prisma.studentApplication as any).count = async () => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    return aggregateState.totalApplications;
  };
  (prisma.studentApplication as any).groupBy = async (args: any) => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    capturedGroupByCalls.push({ model: 'studentApplication', args });
    return aggregateState.applicationsByStatus;
  };

  (prisma.auditLog as any).count = async () => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    return aggregateState.auditEventsLast24h;
  };
  (prisma.auditLog as any).findMany = async () => {
    if (aggregateState.injectedError) throw aggregateState.injectedError;
    return aggregateState.recentAuditRows;
  };
  (prisma.auditLog as any).create = async () => {
    auditLogCreateCalls += 1;
    return null;
  };
}

function restoreMocks() {
  (prisma.profile as any).findUnique = originals.profileFindUnique;
  (prisma.institute as any).count = originals.instituteCount;
  (prisma.institute as any).groupBy = originals.instituteGroupBy;
  (prisma.profile as any).count = originals.profileCount;
  (prisma.profile as any).groupBy = originals.profileGroupBy;
  (prisma.companyProfile as any).count = originals.companyCount;
  (prisma.companyProfile as any).groupBy = originals.companyGroupBy;
  (prisma.internshipPosting as any).count = originals.postingCount;
  (prisma.internshipPosting as any).groupBy = originals.postingGroupBy;
  (prisma.studentApplication as any).count = originals.applicationCount;
  (prisma.studentApplication as any).groupBy = originals.applicationGroupBy;
  (prisma.auditLog as any).count = originals.auditCount;
  (prisma.auditLog as any).findMany = originals.auditFindMany;
  (prisma.auditLog as any).create = originals.auditCreate;
}

let server: http.Server;
let baseUrl = '';

async function requestJson(
  path: string,
  options: { method?: string; headers?: Record<string, string> } = {}
): Promise<{ status: number; body: any; rawText: string }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: options.headers || {},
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

describe('Stage 2B — Super Admin Read-Only Overview API', () => {
  before(async () => {
    installMocks();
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
    capturedGroupByCalls.length = 0;
    auditLogCreateCalls = 0;
    aggregateState = {
      totalInstitutes: 3,
      institutesByStatus: [
        { status: InstituteStatus.active, _count: { _all: 2 } },
        { status: InstituteStatus.inactive, _count: { _all: 1 } },
      ],
      totalUsers: 17,
      usersByRole: [
        { role: AppRole.student, _count: { _all: 9 } },
        { role: AppRole.faculty, _count: { _all: 3 } },
        { role: AppRole.company, _count: { _all: 2 } },
        { role: AppRole.admin, _count: { _all: 1 } },
        { role: AppRole.hod, _count: { _all: 1 } },
        { role: AppRole.tpo, _count: { _all: 1 } },
      ],
      usersByStatus: [
        { accountStatus: AccountStatus.active, _count: { _all: 14 } },
        { accountStatus: AccountStatus.inactive, _count: { _all: 2 } },
        { accountStatus: AccountStatus.pending, _count: { _all: 1 } },
      ],
      totalCompanies: 4,
      companiesByStatus: [
        { approvalStatus: CompanyStatus.approved, _count: { _all: 3 } },
        { approvalStatus: CompanyStatus.pending, _count: { _all: 1 } },
      ],
      totalPostings: 6,
      postingsByStatus: [
        { status: PostingStatus.open, _count: { _all: 4 } },
        { status: PostingStatus.closed, _count: { _all: 2 } },
      ],
      totalApplications: 12,
      applicationsByStatus: [
        { status: ApplicationStatus.submitted, _count: { _all: 5 } },
        { status: ApplicationStatus.shortlisted, _count: { _all: 4 } },
        { status: ApplicationStatus.selected, _count: { _all: 3 } },
      ],
      auditEventsLast24h: 3,
      recentAuditRows: [
        {
          id: crypto.randomUUID(),
          action: 'SUPER_ADMIN_LOGIN',
          entityType: 'profile',
          entityId: SA_ID,
          actorRole: 'super_admin',
          createdAt: new Date('2026-12-23T10:00:00.000Z'),
        },
        {
          id: crypto.randomUUID(),
          action: 'SUPER_ADMIN_LOGIN_FAILED',
          entityType: 'auth',
          entityId: null,
          actorRole: null,
          createdAt: new Date('2026-12-23T09:50:00.000Z'),
        },
      ],
      injectedError: null,
    };
  });

  it('1. Returns 200 and accurate live overview metrics for an authenticated Super Admin without writing audit logs', async () => {
    const saToken = signSuperAdminToken({
      sub: SA_ID,
      email: mockSuperAdmin.email,
      role: AppRole.super_admin,
      tokenVersion: 0,
    });

    const res = await requestJson('/api/super-admin/overview', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    const data = res.body.data;
    assert.equal(data.isEmpty, false);
    assert.deepEqual(data.institutes, {
      available: true,
      total: 3,
      activeCount: 2,
      inactiveCount: 1,
      byStatus: {
        active: 2,
        inactive: 1,
      },
    });
    assert.equal(data.users.total, 17);
    assert.equal(data.users.activeCount, 14);
    assert.equal(data.users.inactiveCount, 2);
    assert.equal(data.users.pendingCount, 1);
    assert.equal(data.users.suspendedCount, 0);
    assert.equal(data.users.tpoAndAdminCount, 2);
    assert.equal(data.companies.total, 4);
    assert.equal(data.companies.byApprovalStatus.approved, 3);
    assert.equal(data.companies.byApprovalStatus.rejected, 0);
    assert.equal(data.postings.total, 6);
    assert.equal(data.postings.byStatus.open, 4);
    assert.equal(data.applications.total, 12);
    assert.equal(data.audit.eventsLast24h, 3);
    assert.equal(data.audit.recentEvents.length, 2);
    assert.equal(auditLogCreateCalls, 0);
  });

  it('2. Rejects unauthenticated requests with 401', async () => {
    const res = await requestJson('/api/super-admin/overview');
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
  });

  it('3. Rejects regular-user JWT tokens and interora_session cookies with 401', async () => {
    const regularToken = signToken({
      sub: REGULAR_USER_ID,
      email: mockRegularUser.email,
      role: AppRole.admin,
      tokenVersion: 0,
    });

    const cookieRes = await requestJson('/api/super-admin/overview', {
      headers: { Cookie: `interora_session=${regularToken}` },
    });
    assert.equal(cookieRes.status, 401);

    const forgedSaCookieRes = await requestJson('/api/super-admin/overview', {
      headers: { Cookie: `interora_sa_session=${regularToken}` },
    });
    assert.equal(forgedSaCookieRes.status, 401);

    const bearerRes = await requestJson('/api/super-admin/overview', {
      headers: { Authorization: `Bearer ${regularToken}` },
    });
    assert.equal(bearerRes.status, 401);
  });

  it('4. Response contains zero passwords, password hashes, JWTs, secrets, emails, or IP addresses', async () => {
    const saToken = signSuperAdminToken({
      sub: SA_ID,
      email: mockSuperAdmin.email,
      role: AppRole.super_admin,
      tokenVersion: 0,
    });

    const res = await requestJson('/api/super-admin/overview', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });

    assert.equal(res.status, 200);
    const serialized = res.rawText;
    assert.equal(serialized.includes('passwordHash'), false);
    assert.equal(serialized.includes(mockSuperAdmin.passwordHash), false);
    assert.equal(serialized.includes(mockSuperAdmin.email), false);
    assert.equal(serialized.includes(mockRegularUser.email), false);
    assert.equal(serialized.includes(saToken), false);
    assert.equal(serialized.includes('ipAddress'), false);
    assert.equal(serialized.includes('JWT_SECRET'), false);
    assert.equal(serialized.includes('SUPER_ADMIN_JWT_SECRET'), false);
    assert.equal(serialized.includes('tokenVersion'), false);
    assert.equal(serialized.includes('contactEmail'), false);
    assert.equal(serialized.includes('contactPhone'), false);
  });

  it('5. Handles an empty database (zero institutes and zero records) accurately without fabricating counts', async () => {
    aggregateState.totalInstitutes = 0;
    aggregateState.institutesByStatus = [];
    aggregateState.totalUsers = 0;
    aggregateState.usersByRole = [];
    aggregateState.usersByStatus = [];
    aggregateState.totalCompanies = 0;
    aggregateState.companiesByStatus = [];
    aggregateState.totalPostings = 0;
    aggregateState.postingsByStatus = [];
    aggregateState.totalApplications = 0;
    aggregateState.applicationsByStatus = [];
    aggregateState.auditEventsLast24h = 0;
    aggregateState.recentAuditRows = [];

    const saToken = signSuperAdminToken({
      sub: SA_ID,
      email: mockSuperAdmin.email,
      role: AppRole.super_admin,
      tokenVersion: 0,
    });

    const res = await requestJson('/api/super-admin/overview', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });

    assert.equal(res.status, 200);
    const data = res.body.data;
    assert.equal(data.isEmpty, true);
    assert.equal(data.users.total, 0);
    assert.equal(data.users.activeCount, 0);
    assert.equal(data.users.inactiveCount, 0);
    assert.equal(data.users.byRole.super_admin, 0);
    assert.equal(data.companies.total, 0);
    assert.equal(data.postings.total, 0);
    assert.equal(data.applications.total, 0);
    assert.deepEqual(data.audit.recentEvents, []);
    assert.deepEqual(data.institutes, {
      available: true,
      total: 0,
      activeCount: 0,
      inactiveCount: 0,
      byStatus: {
        active: 0,
        inactive: 0,
      },
    });
  });

  it('6. Maps database connectivity and query errors safely without leaking secrets or SQL details', async () => {
    const saToken = signSuperAdminToken({
      sub: SA_ID,
      email: mockSuperAdmin.email,
      role: AppRole.super_admin,
      tokenVersion: 0,
    });

    aggregateState.injectedError = new Prisma.PrismaClientKnownRequestError(
      'Can\'t reach database server at secret-host.neon.tech:5432',
      { code: 'P1001', clientVersion: '6.19.0' }
    );

    const connRes = await requestJson('/api/super-admin/overview', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(connRes.status, 503);
    assert.equal(connRes.body.success, false);
    assert.equal(connRes.rawText.includes('secret-host.neon.tech'), false);

    aggregateState.injectedError = new Error('Simulated unexpected query error');
    const internalRes = await requestJson('/api/super-admin/overview', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(internalRes.status, 500);
    assert.equal(internalRes.body.success, false);
    assert.equal(internalRes.rawText.includes('Simulated unexpected'), false);
  });

  it('7. Executes aggregate groupBy queries with expected dimensions and populates zero defaults for missing keys', async () => {
    const saToken = signSuperAdminToken({
      sub: SA_ID,
      email: mockSuperAdmin.email,
      role: AppRole.super_admin,
      tokenVersion: 0,
    });

    const res = await requestJson('/api/super-admin/overview', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });

    assert.equal(res.status, 200);
    assert.equal(capturedGroupByCalls.length, 6);
    assert.deepEqual(
      capturedGroupByCalls.map((c) => `${c.model}:${c.args.by.join(',')}`),
      [
        'institute:status',
        'profile:role',
        'profile:accountStatus',
        'companyProfile:approvalStatus',
        'internshipPosting:status',
        'studentApplication:status',
      ]
    );

    // Keys missing from groupBy response still exist cleanly as 0
    assert.equal(res.body.data.institutes.total, 3);
    assert.equal(res.body.data.institutes.byStatus.active, 2);
    assert.equal(res.body.data.institutes.byStatus.inactive, 1);
    assert.equal(res.body.data.users.byRole.mentor, 0);
    assert.equal(res.body.data.users.byRole.super_admin, 0);
    assert.equal(res.body.data.postings.byStatus.draft, 0);
    assert.equal(res.body.data.applications.byStatus.withdrawn, 0);
  });

  it('8. Supports multiple active institutes when inactive bucket is absent and handles institute query failure safely', async () => {
    aggregateState.totalInstitutes = 5;
    aggregateState.institutesByStatus = [{ status: InstituteStatus.active, _count: { _all: 5 } }];
    aggregateState.totalUsers = 0;
    aggregateState.usersByRole = [];
    aggregateState.usersByStatus = [];
    aggregateState.totalCompanies = 0;
    aggregateState.companiesByStatus = [];
    aggregateState.totalPostings = 0;
    aggregateState.postingsByStatus = [];
    aggregateState.totalApplications = 0;
    aggregateState.applicationsByStatus = [];

    const saToken = signSuperAdminToken({
      sub: SA_ID,
      email: mockSuperAdmin.email,
      role: AppRole.super_admin,
      tokenVersion: 0,
    });

    const okRes = await requestJson('/api/super-admin/overview', {
      headers: { Cookie: `interora_sa_session=${saToken}` },
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.data.isEmpty, false);
    assert.deepEqual(okRes.body.data.institutes, {
      available: true,
      total: 5,
      activeCount: 5,
      inactiveCount: 0,
      byStatus: {
        active: 5,
        inactive: 0,
      },
    });

    const prevInstCount = (prisma.institute as any).count;
    (prisma.institute as any).count = async () => {
      throw new Error('Institute relation unavailable');
    };
    try {
      const errRes = await requestJson('/api/super-admin/overview', {
        headers: { Cookie: `interora_sa_session=${saToken}` },
      });
      assert.equal(errRes.status, 500);
      assert.equal(errRes.body.success, false);
      assert.equal(errRes.rawText.includes('Institute relation unavailable'), false);
    } finally {
      (prisma.institute as any).count = prevInstCount;
    }
  });
});
