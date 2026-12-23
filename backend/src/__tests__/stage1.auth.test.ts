// Set isolated test environment variables BEFORE importing app/env
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test-regular-jwt-secret-must-be-long-enough-for-tests-0123456789';
process.env.SUPER_ADMIN_JWT_SECRET =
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
import jwt from 'jsonwebtoken';
import { AppRole, AccountStatus } from '@prisma/client';
import { createApp } from '../app';
import prisma from '../services/prisma.service';
import { resetRateLimitState } from '../middleware/rateLimit.middleware';
import { signToken, signSuperAdminToken } from '../utils/jwt';
import * as auditLogService from '../services/auditLog.service';
import * as systemSettingService from '../services/systemSetting.service';
import { parseCliFlags, provisionSuperAdmin } from '../scripts/create-super-admin';

// ─────────────────────────────────────────────────────────────────────────────
// In-Memory Prisma Store for Isolated Stage 1 Verification (No Neon Access)
// ─────────────────────────────────────────────────────────────────────────────

interface MockProfile {
  id: string;
  email: string;
  passwordHash: string | null;
  fullName: string;
  role: AppRole;
  accountStatus: AccountStatus;
  phone: string | null;
  avatarUrl: string | null;
  designation: string | null;
  qualification: string | null;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

interface MockAuditLog {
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

interface MockSystemSetting {
  key: string;
  value: unknown;
  category: string;
  description: string | null;
  updatedAt: Date;
  updatedById: string | null;
}

const profiles = new Map<string, MockProfile>();
const auditLogs: MockAuditLog[] = [];
const systemSettings = new Map<string, MockSystemSetting>();

function pickFields<T extends Record<string, any>>(
  row: T,
  select?: Record<string, any>
): Record<string, any> {
  if (!select) return { ...row };
  const result: Record<string, any> = {};
  for (const [key, val] of Object.entries(select)) {
    if (!val) continue;
    if (key === 'companyProfile' || key === 'studentProfile' || key === 'facultyProfile') {
      result[key] = null;
    } else if (key === 'headOfDepartments') {
      result[key] = [];
    } else if (key === 'actor' || key === 'updatedBy') {
      const refId = key === 'actor' ? row.actorId : row.updatedById;
      const ref = refId ? profiles.get(refId) : null;
      result[key] = ref ? pickFields(ref, val.select) : null;
    } else {
      result[key] = row[key];
    }
  }
  return result;
}

// Install lightweight mocks onto prisma delegates
const originals = {
  profileFindUnique: prisma.profile.findUnique,
  profileCreate: prisma.profile.create,
  profileUpdate: prisma.profile.update,
  profileCount: prisma.profile.count,
  auditCreate: prisma.auditLog.create,
  auditCount: prisma.auditLog.count,
  auditFindMany: prisma.auditLog.findMany,
  auditFindUnique: prisma.auditLog.findUnique,
  settingFindUnique: prisma.systemSetting.findUnique,
  settingCreate: prisma.systemSetting.create,
  postingCount: prisma.internshipPosting.count,
  postingFindMany: prisma.internshipPosting.findMany,
  transaction: prisma.$transaction,
};

function installPrismaMocks(): void {
  (prisma.profile as any).findUnique = async (args: any) => {
    const where = args?.where ?? {};
    let found: MockProfile | undefined;
    if (where.id) {
      found = profiles.get(where.id);
    } else if (where.email) {
      const target = String(where.email).toLowerCase();
      for (const p of profiles.values()) {
        if (p.email.toLowerCase() === target) {
          found = p;
          break;
        }
      }
    }
    if (!found) return null;
    return pickFields(found, args?.select);
  };

  (prisma.profile as any).create = async (args: any) => {
    const id = args.data.id || crypto.randomUUID();
    const now = new Date();
    const row: MockProfile = {
      id,
      email: args.data.email,
      passwordHash: args.data.passwordHash ?? null,
      fullName: args.data.fullName,
      role: args.data.role ?? AppRole.student,
      accountStatus: args.data.accountStatus ?? AccountStatus.active,
      phone: args.data.phone ?? null,
      avatarUrl: args.data.avatarUrl ?? null,
      designation: args.data.designation ?? null,
      qualification: args.data.qualification ?? null,
      tokenVersion: args.data.tokenVersion ?? 0,
      createdAt: now,
      updatedAt: now,
    };
    profiles.set(id, row);
    return pickFields(row, args?.select);
  };

  (prisma.profile as any).update = async (args: any) => {
    const existing = profiles.get(args.where.id);
    if (!existing) throw new Error('Profile not found');
    const data = args.data ?? {};
    if (data.passwordHash !== undefined) existing.passwordHash = data.passwordHash;
    if (data.tokenVersion && typeof data.tokenVersion === 'object' && 'increment' in data.tokenVersion) {
      existing.tokenVersion += data.tokenVersion.increment;
    } else if (typeof data.tokenVersion === 'number') {
      existing.tokenVersion = data.tokenVersion;
    }
    if (data.accountStatus !== undefined) existing.accountStatus = data.accountStatus;
    existing.updatedAt = new Date();
    return pickFields(existing, args?.select);
  };

  (prisma.profile as any).count = async (args: any) => {
    const roleFilter = args?.where?.role;
    let count = 0;
    for (const p of profiles.values()) {
      if (!roleFilter || p.role === roleFilter) count += 1;
    }
    return count;
  };

  (prisma.auditLog as any).create = async (args: any) => {
    const row: MockAuditLog = {
      id: crypto.randomUUID(),
      actorId: args.data.actorId ?? null,
      actorRole: args.data.actorRole ?? null,
      action: args.data.action,
      entityType: args.data.entityType,
      entityId: args.data.entityId ?? null,
      details: args.data.details ?? null,
      ipAddress: args.data.ipAddress ?? null,
      createdAt: new Date(),
    };
    auditLogs.unshift(row);
    return pickFields(row, args?.select);
  };

  (prisma.auditLog as any).count = async (args: any) => {
    const where = args?.where ?? {};
    return auditLogs.filter((l) => (!where.entityId || l.entityId === where.entityId)).length;
  };

  (prisma.auditLog as any).findMany = async (args: any) => {
    const where = args?.where ?? {};
    const filtered = auditLogs.filter((l) => (!where.entityId || l.entityId === where.entityId));
    return filtered.slice(args?.skip ?? 0, (args?.skip ?? 0) + (args?.take ?? 50)).map((r) =>
      pickFields(r, args?.select)
    );
  };

  (prisma.auditLog as any).findUnique = async (args: any) => {
    const found = auditLogs.find((l) => l.id === args?.where?.id);
    return found ? pickFields(found, args?.select) : null;
  };

  (prisma.systemSetting as any).findUnique = async (args: any) => {
    const found = systemSettings.get(args?.where?.key);
    return found ? pickFields(found, args?.select) : null;
  };

  (prisma.systemSetting as any).create = async (args: any) => {
    const row: MockSystemSetting = {
      key: args.data.key,
      value: args.data.value,
      category: args.data.category ?? 'general',
      description: args.data.description ?? null,
      updatedAt: args.data.updatedAt ?? new Date(),
      updatedById: args.data.updatedById ?? null,
    };
    systemSettings.set(row.key, row);
    return pickFields(row, args?.select);
  };

  (prisma.internshipPosting as any).count = async () => 0;
  (prisma.internshipPosting as any).findMany = async () => [];

  (prisma as any).$transaction = async (fn: (tx: typeof prisma) => Promise<any>) => fn(prisma);
}

function restorePrismaMocks(): void {
  prisma.profile.findUnique = originals.profileFindUnique;
  prisma.profile.create = originals.profileCreate;
  prisma.profile.update = originals.profileUpdate;
  prisma.profile.count = originals.profileCount;
  prisma.auditLog.create = originals.auditCreate;
  prisma.auditLog.count = originals.auditCount;
  prisma.auditLog.findMany = originals.auditFindMany;
  prisma.auditLog.findUnique = originals.auditFindUnique;
  prisma.systemSetting.findUnique = originals.settingFindUnique;
  prisma.systemSetting.create = originals.settingCreate;
  prisma.internshipPosting.count = originals.postingCount;
  prisma.internshipPosting.findMany = originals.postingFindMany;
  prisma.$transaction = originals.transaction;
}

// Fast bcrypt hash helper (cost 4 only inside test fixtures for speed)
const TEST_PASSWORD = 'ValidPassword123!';
let sharedTestPasswordHash = '';

async function seedProfile(opts: {
  email: string;
  role: AppRole;
  accountStatus?: AccountStatus;
  tokenVersion?: number;
  password?: string;
}): Promise<MockProfile> {
  const id = crypto.randomUUID();
  const hash = opts.password
    ? await bcrypt.hash(opts.password, 4)
    : sharedTestPasswordHash;
  const now = new Date();
  const profile: MockProfile = {
    id,
    email: opts.email,
    passwordHash: hash,
    fullName: `Test ${opts.role}`,
    role: opts.role,
    accountStatus: opts.accountStatus ?? AccountStatus.active,
    phone: null,
    avatarUrl: null,
    designation: null,
    qualification: null,
    tokenVersion: opts.tokenVersion ?? 0,
    createdAt: now,
    updatedAt: now,
  };
  profiles.set(id, profile);
  return profile;
}

let server: http.Server;
let baseUrl = '';

function getSetCookies(res: Response): string[] {
  const hdrs = res.headers as unknown as { getSetCookie?: () => string[] };
  if (typeof hdrs.getSetCookie === 'function') {
    return hdrs.getSetCookie();
  }
  const single = res.headers.get('set-cookie');
  return single ? [single] : [];
}

function extractCookiePair(setCookies: string[], name: string): string | undefined {
  for (const header of setCookies) {
    if (header.startsWith(`${name}=`)) {
      return header.split(';')[0];
    }
  }
  return undefined;
}

describe('Stage 1 — Super Admin Auth Foundation & Regular Auth Compatibility', () => {
  before(async () => {
    sharedTestPasswordHash = await bcrypt.hash(TEST_PASSWORD, 4);
    installPrismaMocks();
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    restorePrismaMocks();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    profiles.clear();
    auditLogs.length = 0;
    systemSettings.clear();
    resetRateLimitState();
    process.env.REQUIRE_TOKEN_VERSION = 'false';
  });

  // 1. Existing regular roles continue authenticating
  it('1. Existing regular roles (student, faculty, hod, company, mentor, admin) continue authenticating', async () => {
    const roles: AppRole[] = ['student', 'faculty', 'hod', 'company', 'mentor', 'admin'];
    for (const role of roles) {
      const user = await seedProfile({ email: `${role}@interora.test`, role });
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: user.email, password: TEST_PASSWORD }),
      });
      assert.equal(loginRes.status, 200);
      const cookie = extractCookiePair(getSetCookies(loginRes), 'interora_session');
      assert.ok(cookie, `Expected interora_session cookie for role ${role}`);

      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { cookie },
      });
      assert.equal(meRes.status, 200);
      const meJson = (await meRes.json()) as any;
      assert.equal(meJson.data.role, role);
      assert.equal(meJson.data.email, user.email);
    }
  });

  // 2. Existing versionless regular JWTs work while tokenVersion is 0 and strict mode is disabled
  it('2. Versionless regular JWTs remain accepted while tokenVersion === 0 and REQUIRE_TOKEN_VERSION=false', async () => {
    const student = await seedProfile({ email: 'legacy-jwt@interora.test', role: 'student', tokenVersion: 0 });
    const legacyToken = jwt.sign(
      { sub: student.id, email: student.email, role: 'student' },
      process.env.JWT_SECRET!,
      { expiresIn: '1h', issuer: 'interora-backend', audience: 'interora-client' }
    );

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie: `interora_session=${legacyToken}` },
    });
    assert.equal(meRes.status, 200);

    const postingsRes = await fetch(`${baseUrl}/api/postings`, {
      headers: { cookie: `interora_session=${legacyToken}` },
    });
    assert.equal(postingsRes.status, 200);
  });

  // 3. Incrementing tokenVersion invalidates old versionless and versioned tokens
  it('3. Incrementing profile.tokenVersion invalidates both versionless and older versioned regular tokens', async () => {
    const student = await seedProfile({ email: 'revoke@interora.test', role: 'student', tokenVersion: 0 });
    const versionlessToken = jwt.sign(
      { sub: student.id, email: student.email, role: 'student' },
      process.env.JWT_SECRET!,
      { expiresIn: '1h', issuer: 'interora-backend', audience: 'interora-client' }
    );
    const versionZeroToken = signToken({
      sub: student.id,
      email: student.email,
      role: 'student',
      tokenVersion: 0,
    });

    // Bump tokenVersion -> 1
    student.tokenVersion = 1;

    const r1 = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie: `interora_session=${versionlessToken}` },
    });
    assert.equal(r1.status, 401);

    const r2 = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie: `interora_session=${versionZeroToken}` },
    });
    assert.equal(r2.status, 401);

    const versionOneToken = signToken({
      sub: student.id,
      email: student.email,
      role: 'student',
      tokenVersion: 1,
    });
    const r3 = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie: `interora_session=${versionOneToken}` },
    });
    assert.equal(r3.status, 200);
  });

  // 4. Strict mode rejects versionless regular tokens
  it('4. Strict mode (REQUIRE_TOKEN_VERSION=true) rejects versionless tokens while allowing versioned ones', async () => {
    const student = await seedProfile({ email: 'strict@interora.test', role: 'student', tokenVersion: 0 });
    const versionlessToken = jwt.sign(
      { sub: student.id, email: student.email, role: 'student' },
      process.env.JWT_SECRET!,
      { expiresIn: '1h', issuer: 'interora-backend', audience: 'interora-client' }
    );
    const versionedToken = signToken({
      sub: student.id,
      email: student.email,
      role: 'student',
      tokenVersion: 0,
    });

    process.env.REQUIRE_TOKEN_VERSION = 'true';

    const legacyRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie: `interora_session=${versionlessToken}` },
    });
    assert.equal(legacyRes.status, 401);

    const versionedRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie: `interora_session=${versionedToken}` },
    });
    assert.equal(versionedRes.status, 200);
  });

  // 5. Pending regular accounts retain existing behavior
  it('5. Pending company accounts retain existing login and authenticate behavior', async () => {
    const company = await seedProfile({
      email: 'pending-co@interora.test',
      role: 'company',
      accountStatus: 'pending',
    });

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: company.email, password: TEST_PASSWORD }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractCookiePair(getSetCookies(loginRes), 'interora_session');
    assert.ok(cookie);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie } });
    assert.equal(meRes.status, 200);
  });

  // 6. Inactive regular accounts remain blocked
  it('6. Inactive regular accounts remain blocked on login and authenticate', async () => {
    const inactive = await seedProfile({
      email: 'inactive@interora.test',
      role: 'student',
      accountStatus: 'inactive',
    });

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: inactive.email, password: TEST_PASSWORD }),
    });
    assert.equal(loginRes.status, 401);

    const token = signToken({
      sub: inactive.id,
      email: inactive.email,
      role: 'student',
      tokenVersion: 0,
    });
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie: `interora_session=${token}` },
    });
    assert.equal(meRes.status, 401);
  });

  // 7. Regular login rejects Super Admin accounts (with throttled audit log)
  it('7. Regular login rejects Super Admin with generic 401 and throttles repeated block audit writes', async () => {
    const sa = await seedProfile({ email: 'sa-block@interora.test', role: 'super_admin' });

    for (let i = 0; i < 4; i++) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: sa.email, password: TEST_PASSWORD }),
      });
      assert.equal(res.status, 401);
      const json = (await res.json()) as any;
      assert.equal(json.message, 'Invalid email or password.');
      assert.equal(extractCookiePair(getSetCookies(res), 'interora_session'), undefined);
    }

    const blockLogs = auditLogs.filter((l) => l.action === 'AUTH_REGULAR_LOGIN_BLOCKED_SUPER_ADMIN');
    assert.equal(blockLogs.length, 1);
    assert.equal(blockLogs[0].actorId, null);
    assert.equal(blockLogs[0].actorRole, null);
    assert.equal(blockLogs[0].entityId, sa.id);
  });

  // 8. Super Admin tokens cannot access regular authentication routes
  it('8. Super Admin tokens cannot authenticate regular routes or optionalAuthenticate', async () => {
    const sa = await seedProfile({ email: 'sa-iso@interora.test', role: 'super_admin' });
    const saToken = signSuperAdminToken({
      sub: sa.id,
      email: sa.email,
      role: 'super_admin',
      tokenVersion: 0,
    });
    const forgedRegularToken = signToken({
      sub: sa.id,
      email: sa.email,
      role: 'super_admin',
      tokenVersion: 0,
    });

    const r1 = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie: `interora_session=${saToken}` },
    });
    assert.equal(r1.status, 401);

    const r2 = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie: `interora_session=${forgedRegularToken}` },
    });
    assert.equal(r2.status, 401);

    const r3 = await fetch(`${baseUrl}/api/admin/companies`, {
      headers: { cookie: `interora_sa_session=${saToken}; interora_session=${forgedRegularToken}` },
    });
    assert.equal(r3.status, 401);
  });

  // 9. Regular tokens cannot access Super Admin routes
  it('9. Regular tokens and non-super_admin logins cannot access Super Admin routes', async () => {
    const admin = await seedProfile({ email: 'legacy-admin@interora.test', role: 'admin' });
    const adminToken = signToken({
      sub: admin.id,
      email: admin.email,
      role: 'admin',
      tokenVersion: 0,
    });

    const meRes = await fetch(`${baseUrl}/api/super-admin/auth/me`, {
      headers: { cookie: `interora_session=${adminToken}; interora_sa_session=${adminToken}` },
    });
    assert.equal(meRes.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/super-admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: admin.email, password: TEST_PASSWORD }),
    });
    assert.equal(loginRes.status, 401);
    assert.equal(extractCookiePair(getSetCookies(loginRes), 'interora_sa_session'), undefined);
  });

  // 10. Super Admin authentication requires active status and matching tokenVersion
  it('10. Super Admin auth requires active accountStatus and matching tokenVersion', async () => {
    for (const badStatus of ['inactive', 'suspended', 'pending'] as AccountStatus[]) {
      const saBad = await seedProfile({
        email: `sa-${badStatus}@interora.test`,
        role: 'super_admin',
        accountStatus: badStatus,
      });
      const loginBad = await fetch(`${baseUrl}/api/super-admin/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: saBad.email, password: TEST_PASSWORD }),
      });
      assert.equal(loginBad.status, 401);

      const tok = signSuperAdminToken({
        sub: saBad.id,
        email: saBad.email,
        role: 'super_admin',
        tokenVersion: 0,
      });
      const meBad = await fetch(`${baseUrl}/api/super-admin/auth/me`, {
        headers: { cookie: `interora_sa_session=${tok}` },
      });
      assert.equal(meBad.status, 401);
    }

    const saActive = await seedProfile({
      email: 'sa-active@interora.test',
      role: 'super_admin',
      accountStatus: 'active',
      tokenVersion: 0,
    });
    const loginOk = await fetch(`${baseUrl}/api/super-admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: saActive.email, password: TEST_PASSWORD }),
    });
    assert.equal(loginOk.status, 200);
    const setCookies = getSetCookies(loginOk);
    const saHeader = setCookies.find((c) => c.startsWith('interora_sa_session='));
    assert.ok(saHeader);
    assert.ok(saHeader.includes('Path=/api/super-admin'));
    assert.ok(saHeader.includes('HttpOnly'));

    const saCookie = saHeader.split(';')[0];
    const meOk = await fetch(`${baseUrl}/api/super-admin/auth/me`, {
      headers: { cookie: saCookie },
    });
    assert.equal(meOk.status, 200);

    // Incrementing tokenVersion immediately revokes the active SA session
    saActive.tokenVersion = 1;
    const meRevoked = await fetch(`${baseUrl}/api/super-admin/auth/me`, {
      headers: { cookie: saCookie },
    });
    assert.equal(meRevoked.status, 401);
  });

  // 11. Super Admin logout does not clear the regular cookie
  it('11. Super Admin logout clears ONLY interora_sa_session and leaves interora_session intact', async () => {
    const sa = await seedProfile({ email: 'sa-logout@interora.test', role: 'super_admin' });
    const saToken = signSuperAdminToken({
      sub: sa.id,
      email: sa.email,
      role: 'super_admin',
      tokenVersion: 0,
    });

    const logoutRes = await fetch(`${baseUrl}/api/super-admin/auth/logout`, {
      method: 'POST',
      headers: { cookie: `interora_sa_session=${saToken}; interora_session=keep-me` },
    });
    assert.equal(logoutRes.status, 200);
    const setCookies = getSetCookies(logoutRes);
    assert.ok(setCookies.some((c) => c.startsWith('interora_sa_session=;') && c.includes('Path=/api/super-admin')));
    assert.equal(setCookies.some((c) => c.startsWith('interora_session=')), false);
  });

  // 12. Existing AuditLog callers continue working alongside nullable entityId rows
  it('12. Existing AuditLog callers and listAuditLogs/getAuditLogById work with nullable entityId', async () => {
    const admin = await seedProfile({ email: 'audit-admin@interora.test', role: 'admin' });

    // Null-entityId log
    const nullEntityLog = await auditLogService.createAuditLog({
      actorId: null,
      actorRole: null,
      action: 'SUPER_ADMIN_LOGIN_FAILED',
      entityType: 'auth',
      entityId: null,
      details: { reason: 'UNKNOWN_EMAIL' },
    });
    assert.equal(nullEntityLog.entityId, null);

    // Existing SystemSetting caller
    const setting = await systemSettingService.createSystemSetting(
      { key: 'test.stage1.setting', value: 'enabled', category: 'security' },
      { id: admin.id, role: 'admin' },
      { ipAddress: '127.0.0.1' }
    );
    assert.equal(setting.key, 'test.stage1.setting');

    const listed = await auditLogService.listAuditLogs({ page: 1, limit: 10 });
    assert.equal(listed.total, 2);

    const fetched = await auditLogService.getAuditLogById(nullEntityLog.id);
    assert.equal(fetched.entityId, null);
  });

  // 13. Failed-login audit records contain no credentials or tokens
  it('13. Failed-login audit records never contain passwords, hashes, or tokens', async () => {
    const secretPw = 'SuperSecretPassword!99';
    const sa = await seedProfile({
      email: 'sa-audit@interora.test',
      role: 'super_admin',
      password: secretPw,
    });

    await fetch(`${baseUrl}/api/super-admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'unknown@interora.test', password: secretPw }),
    });

    await fetch(`${baseUrl}/api/super-admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: sa.email, password: 'WrongPassword123!' }),
    });

    assert.equal(auditLogs.length, 2);
    const serialized = JSON.stringify(auditLogs);
    assert.equal(serialized.includes(secretPw), false);
    assert.equal(serialized.includes('WrongPassword123!'), false);
    assert.equal(serialized.includes(sa.passwordHash ?? 'hash'), false);

    const unknownLog = auditLogs.find((l) => l.entityType === 'auth');
    assert.ok(unknownLog);
    assert.equal(unknownLog.actorId, null);
    assert.equal(unknownLog.actorRole, null);
    assert.equal(unknownLog.entityId, null);

    const knownLog = auditLogs.find((l) => l.entityType === 'profile');
    assert.ok(knownLog);
    assert.equal(knownLog.actorId, null);
    assert.equal(knownLog.actorRole, null);
    assert.equal(knownLog.entityId, sa.id);
  });

  // 14. Rate limiting prevents repeated audit writes
  it('14. Rate limiting returns 429 after 5 attempts and records at most one rate-limit audit event', async () => {
    let findUniqueCalls = 0;
    const prevFindUnique = prisma.profile.findUnique;
    (prisma.profile as any).findUnique = async (args: any) => {
      findUniqueCalls += 1;
      return prevFindUnique(args);
    };

    try {
      for (let i = 0; i < 5; i++) {
        const res = await fetch(`${baseUrl}/api/super-admin/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'flood@interora.test', password: 'BadPassword123!' }),
        });
        assert.equal(res.status, 401);
      }
      assert.equal(findUniqueCalls, 5);

      for (let i = 0; i < 4; i++) {
        const res = await fetch(`${baseUrl}/api/super-admin/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'flood@interora.test', password: 'BadPassword123!' }),
        });
        assert.equal(res.status, 429);
      }
      // Blocked requests must NOT hit profile lookup or insert repeated audit rows
      assert.equal(findUniqueCalls, 5);
      const rateLimitLogs = auditLogs.filter((l) => l.action === 'SUPER_ADMIN_LOGIN_RATE_LIMITED');
      assert.equal(rateLimitLogs.length, 1);
      assert.equal(rateLimitLogs[0].actorId, null);
      assert.equal(rateLimitLogs[0].entityId, null);
    } finally {
      (prisma.profile as any).findUnique = prevFindUnique;
    }
  });

  // 15 & 16. CLI provisioning and password rotation safety
  it('15. CLI provisioning creates initial SA safely and refuses promotion, duplicates, and unauthorized additional SA', async () => {
    const admin = await seedProfile({ email: 'existing-admin@interora.test', role: 'admin' });

    await assert.rejects(
      () =>
        provisionSuperAdmin(prisma, {
          email: admin.email,
          password: 'ValidCliPassword123!',
          flags: parseCliFlags([`--confirm-email=${admin.email}`]),
        }),
      /Automatic promotion is prohibited/
    );

    const initial = await provisionSuperAdmin(prisma, {
      email: 'root-sa@interora.test',
      password: 'ValidCliPassword123!',
      fullName: 'Root Super Admin',
      flags: parseCliFlags(['--confirm-email=root-sa@interora.test']),
    });
    assert.equal(initial.mode, 'initial');
    assert.equal(initial.dryRun, false);
    assert.equal(initial.tokenVersion, 0);

    const provLog = auditLogs.find((l) => l.action === 'SUPER_ADMIN_PROVISIONED');
    assert.ok(provLog);
    assert.equal(provLog.actorId, null);
    assert.equal(provLog.actorRole, 'system_cli');
    assert.equal(provLog.entityId, initial.profileId);

    // Duplicate email rejected without rotation flags
    await assert.rejects(
      () =>
        provisionSuperAdmin(prisma, {
          email: 'root-sa@interora.test',
          password: 'AnotherValidPassword123!',
          flags: parseCliFlags(['--confirm-email=root-sa@interora.test']),
        }),
      /already exists/
    );

    // Second Super Admin rejected without BOTH --allow-additional AND ALLOW_ADDITIONAL_SUPER_ADMIN=true
    await assert.rejects(
      () =>
        provisionSuperAdmin(prisma, {
          email: 'second-sa@interora.test',
          password: 'SecondValidPassword123!',
          allowAdditionalEnv: 'false',
          flags: parseCliFlags(['--allow-additional', '--confirm-email=second-sa@interora.test']),
        }),
      /requires both --allow-additional and ALLOW_ADDITIONAL_SUPER_ADMIN=true/
    );

    const second = await provisionSuperAdmin(prisma, {
      email: 'second-sa@interora.test',
      password: 'SecondValidPassword123!',
      allowAdditionalEnv: 'true',
      flags: parseCliFlags(['--allow-additional', '--confirm-email=second-sa@interora.test']),
    });
    assert.equal(second.mode, 'additional');
  });

  it('16. CLI password rotation requires explicit confirmation and increments tokenVersion', async () => {
    const sa = await seedProfile({
      email: 'rotate-sa@interora.test',
      role: 'super_admin',
      tokenVersion: 0,
    });

    await assert.rejects(
      () =>
        provisionSuperAdmin(prisma, {
          email: sa.email,
          password: 'RotatedPassword123!',
          flags: parseCliFlags(['--rotate-password']),
        }),
      /--confirm-email/
    );

    await assert.rejects(
      () =>
        provisionSuperAdmin(prisma, {
          email: sa.email,
          password: 'RotatedPassword123!',
          flags: parseCliFlags(['--rotate-password', '--confirm-email=wrong@interora.test']),
        }),
      /--confirm-email/
    );

    const rotated = await provisionSuperAdmin(prisma, {
      email: sa.email,
      password: 'RotatedPassword123!',
      flags: parseCliFlags(['--rotate-password', `--confirm-email=${sa.email}`]),
    });
    assert.equal(rotated.mode, 'password_rotation');
    assert.equal(rotated.tokenVersion, 1);

    const updated = profiles.get(sa.id)!;
    assert.equal(updated.tokenVersion, 1);
    assert.equal(await bcrypt.compare('RotatedPassword123!', updated.passwordHash!), true);

    const rotLog = auditLogs.find((l) => l.action === 'SUPER_ADMIN_PASSWORD_ROTATED');
    assert.ok(rotLog);
    assert.equal(rotLog.actorId, null);
    assert.equal(rotLog.actorRole, 'system_cli');
    assert.equal(rotLog.entityId, sa.id);
    assert.equal(JSON.stringify(rotLog).includes('RotatedPassword123!'), false);
  });

  // ── Stage 1.1 Hardening Tests ─────────────────────────────────────────────

  it('17. Production environment rejects missing SUPER_ADMIN_JWT_SECRET', () => {
    const envPath = require.resolve('../config/env');
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSaSecret = process.env.SUPER_ADMIN_JWT_SECRET;
    const cachedEnv = require.cache[envPath];

    try {
      process.env.NODE_ENV = 'production';
      process.env.SUPER_ADMIN_JWT_SECRET = '';
      delete require.cache[envPath];

      assert.throws(() => {
        require('../config/env');
      }, /Missing required environment variable in production: SUPER_ADMIN_JWT_SECRET/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.SUPER_ADMIN_JWT_SECRET = prevSaSecret;
      if (cachedEnv) {
        require.cache[envPath] = cachedEnv;
      } else {
        delete require.cache[envPath];
      }
    }
  });

  it('18. Production environment rejects identical SUPER_ADMIN_JWT_SECRET and JWT_SECRET', () => {
    const envPath = require.resolve('../config/env');
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSaSecret = process.env.SUPER_ADMIN_JWT_SECRET;
    const cachedEnv = require.cache[envPath];

    try {
      process.env.NODE_ENV = 'production';
      process.env.SUPER_ADMIN_JWT_SECRET = process.env.JWT_SECRET;
      delete require.cache[envPath];

      assert.throws(() => {
        require('../config/env');
      }, /SUPER_ADMIN_JWT_SECRET must be distinct from JWT_SECRET/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.SUPER_ADMIN_JWT_SECRET = prevSaSecret;
      if (cachedEnv) {
        require.cache[envPath] = cachedEnv;
      } else {
        delete require.cache[envPath];
      }
    }
  });

  it('19. Super Admin cookie enforces Secure, HttpOnly, SameSite=Strict, and Path=/api/super-admin in production', async () => {
    const sa = await seedProfile({
      email: 'sa-prod-cookie@interora.test',
      role: 'super_admin',
      accountStatus: 'active',
    });
    const prevNodeEnv = process.env.NODE_ENV;
    const modPaths = [
      require.resolve('../config/env'),
      require.resolve('../utils/cookie'),
      require.resolve('../utils/jwt'),
      require.resolve('../services/superAdminAuth.service'),
      require.resolve('../controllers/superAdminAuth.controller'),
      require.resolve('../routes/superAdminAuth.routes'),
      require.resolve('../routes'),
      require.resolve('../app'),
    ];
    const savedCache = new Map<string, NodeModule | undefined>();
    for (const p of modPaths) savedCache.set(p, require.cache[p]);

    let prodServer: http.Server | null = null;
    try {
      process.env.NODE_ENV = 'production';
      for (const p of modPaths) delete require.cache[p];
      const { createApp: createProdApp } = require('../app') as typeof import('../app');
      const prodApp = createProdApp();
      await new Promise<void>((resolve) => {
        prodServer = prodApp.listen(0, '127.0.0.1', () => resolve());
      });
      const addr = prodServer!.address();
      assert.ok(addr && typeof addr === 'object');
      const prodUrl = `http://127.0.0.1:${addr.port}`;

      const loginRes = await fetch(`${prodUrl}/api/super-admin/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: sa.email, password: TEST_PASSWORD }),
      });
      assert.equal(loginRes.status, 200);
      const setCookies = getSetCookies(loginRes);
      const saHeader = setCookies.find((c) => c.startsWith('interora_sa_session='));
      assert.ok(saHeader);
      assert.ok(saHeader.includes('HttpOnly'));
      assert.ok(saHeader.includes('Secure'));
      assert.ok(saHeader.includes('SameSite=Strict'));
      assert.ok(saHeader.includes('Path=/api/super-admin'));
      assert.ok(saHeader.includes('Max-Age=28800'));
    } finally {
      if (prodServer) {
        await new Promise<void>((resolve, reject) =>
          prodServer!.close((err) => (err ? reject(err) : resolve()))
        );
      }
      process.env.NODE_ENV = prevNodeEnv;
      for (const [p, cached] of savedCache.entries()) {
        if (cached) require.cache[p] = cached;
        else delete require.cache[p];
      }
    }
  });

  it('20. Optional regular authentication (GET /api/postings) ignores Super Admin cookies', async () => {
    const sa = await seedProfile({ email: 'sa-opt@interora.test', role: 'super_admin' });
    const saToken = signSuperAdminToken({
      sub: sa.id,
      email: sa.email,
      role: 'super_admin',
      tokenVersion: 0,
    });

    let capturedStatusFilter: unknown = null;
    const prevFindMany = prisma.internshipPosting.findMany;
    (prisma.internshipPosting as any).findMany = async (args: any) => {
      capturedStatusFilter = args?.where?.status ?? null;
      return [];
    };

    try {
      // Requesting draft postings with SA cookie in either interora_sa_session or interora_session
      // must still fall back to unauthenticated guest ('open' only).
      const res = await fetch(`${baseUrl}/api/postings?status=draft`, {
        headers: {
          cookie: `interora_sa_session=${saToken}; interora_session=${saToken}`,
        },
      });
      assert.equal(res.status, 200);
      assert.equal(capturedStatusFilter, 'open');
    } finally {
      (prisma.internshipPosting as any).findMany = prevFindMany;
    }
  });

  it('21. Forged Super Admin tokens cannot access regular APIs or optional routes', async () => {
    const sa = await seedProfile({ email: 'sa-forged@interora.test', role: 'super_admin' });
    const forgedClientToken = signToken({
      sub: sa.id,
      email: sa.email,
      role: 'super_admin',
      tokenVersion: 0,
    });
    const realSaToken = signSuperAdminToken({
      sub: sa.id,
      email: sa.email,
      role: 'super_admin',
      tokenVersion: 0,
    });

    for (const token of [forgedClientToken, realSaToken]) {
      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { cookie: `interora_session=${token}` },
      });
      assert.equal(meRes.status, 401);

      const patchMeRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          cookie: `interora_session=${token}`,
        },
        body: JSON.stringify({ fullName: 'Tampered' }),
      });
      assert.equal(patchMeRes.status, 401);

      const adminRes = await fetch(`${baseUrl}/api/admin/metrics`, {
        headers: { cookie: `interora_session=${token}` },
      });
      assert.equal(adminRes.status, 401);
    }
  });

  it('22. Regular registration cannot create super_admin or tpo accounts', async () => {
    for (const disallowedRole of ['super_admin', 'tpo', 'admin']) {
      const email = `reg-${disallowedRole}@interora.test`;
      const res = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email,
          password: 'ValidPassword123!',
          fullName: `Attempted ${disallowedRole}`,
          role: disallowedRole,
        }),
      });
      assert.equal(res.status, 400);
      assert.equal(profiles.size, 0);
    }
  });

  it('23. Super Admin logout clears ONLY the Super Admin cookie with production security flags', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const modPaths = [
      require.resolve('../config/env'),
      require.resolve('../utils/cookie'),
      require.resolve('../utils/jwt'),
      require.resolve('../services/superAdminAuth.service'),
      require.resolve('../controllers/superAdminAuth.controller'),
      require.resolve('../routes/superAdminAuth.routes'),
      require.resolve('../routes'),
      require.resolve('../app'),
    ];
    const savedCache = new Map<string, NodeModule | undefined>();
    for (const p of modPaths) savedCache.set(p, require.cache[p]);

    let prodServer: http.Server | null = null;
    try {
      process.env.NODE_ENV = 'production';
      for (const p of modPaths) delete require.cache[p];
      const { createApp: createProdApp } = require('../app') as typeof import('../app');
      const prodApp = createProdApp();
      await new Promise<void>((resolve) => {
        prodServer = prodApp.listen(0, '127.0.0.1', () => resolve());
      });
      const addr = prodServer!.address();
      assert.ok(addr && typeof addr === 'object');
      const prodUrl = `http://127.0.0.1:${addr.port}`;

      const res = await fetch(`${prodUrl}/api/super-admin/auth/logout`, {
        method: 'POST',
        headers: { cookie: 'interora_session=regular-keep; interora_sa_session=stale' },
      });
      assert.equal(res.status, 200);
      const setCookies = getSetCookies(res);
      const saClear = setCookies.find((c) => c.startsWith('interora_sa_session=;'));
      assert.ok(saClear);
      assert.ok(saClear.includes('Path=/api/super-admin'));
      assert.ok(saClear.includes('HttpOnly'));
      assert.ok(saClear.includes('Secure'));
      assert.ok(saClear.includes('SameSite=Strict'));
      assert.equal(
        setCookies.some((c) => c.startsWith('interora_session=')),
        false
      );
    } finally {
      if (prodServer) {
        await new Promise<void>((resolve, reject) =>
          prodServer!.close((err) => (err ? reject(err) : resolve()))
        );
      }
      process.env.NODE_ENV = prevNodeEnv;
      for (const [p, cached] of savedCache.entries()) {
        if (cached) require.cache[p] = cached;
        else delete require.cache[p];
      }
    }
  });

  it('24. Logout audit logging records valid SA logout and handles malformed/expired cookies safely', async () => {
    const sa = await seedProfile({ email: 'sa-logout-audit@interora.test', role: 'super_admin' });
    const validSaToken = signSuperAdminToken({
      sub: sa.id,
      email: sa.email,
      role: 'super_admin',
      tokenVersion: 0,
    });
    const expiredSaToken = jwt.sign(
      { sub: sa.id, email: sa.email, role: 'super_admin', tokenVersion: 0 },
      process.env.SUPER_ADMIN_JWT_SECRET!,
      { expiresIn: -10, issuer: 'interora-backend', audience: 'interora-super-admin' }
    );

    // Valid cookie -> writes SUPER_ADMIN_LOGOUT
    const okRes = await fetch(`${baseUrl}/api/super-admin/auth/logout`, {
      method: 'POST',
      headers: { cookie: `interora_sa_session=${validSaToken}` },
    });
    assert.equal(okRes.status, 200);
    const logoutLogsAfterValid = auditLogs.filter((l) => l.action === 'SUPER_ADMIN_LOGOUT');
    assert.equal(logoutLogsAfterValid.length, 1);
    assert.equal(logoutLogsAfterValid[0].actorId, sa.id);
    assert.equal(logoutLogsAfterValid[0].actorRole, 'super_admin');

    // Expired cookie -> 200 clear cookie, no new SUPER_ADMIN_LOGOUT log, no crash
    const expRes = await fetch(`${baseUrl}/api/super-admin/auth/logout`, {
      method: 'POST',
      headers: { cookie: `interora_sa_session=${expiredSaToken}` },
    });
    assert.equal(expRes.status, 200);
    assert.equal(auditLogs.filter((l) => l.action === 'SUPER_ADMIN_LOGOUT').length, 1);

    // Malformed cookie -> 200 clear cookie, no crash
    const badRes = await fetch(`${baseUrl}/api/super-admin/auth/logout`, {
      method: 'POST',
      headers: { cookie: 'interora_sa_session=malformed.token.value' },
    });
    assert.equal(badRes.status, 200);
    assert.equal(auditLogs.filter((l) => l.action === 'SUPER_ADMIN_LOGOUT').length, 1);
  });

  it('25. Inactive and suspended Super Admin accounts cannot authenticate via login or /me', async () => {
    for (const status of ['inactive', 'suspended'] as AccountStatus[]) {
      const sa = await seedProfile({
        email: `sa-status-${status}@interora.test`,
        role: 'super_admin',
        accountStatus: status,
      });

      const loginRes = await fetch(`${baseUrl}/api/super-admin/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: sa.email, password: TEST_PASSWORD }),
      });
      assert.equal(loginRes.status, 401);
      assert.equal(extractCookiePair(getSetCookies(loginRes), 'interora_sa_session'), undefined);

      const tok = signSuperAdminToken({
        sub: sa.id,
        email: sa.email,
        role: 'super_admin',
        tokenVersion: 0,
      });
      const meRes = await fetch(`${baseUrl}/api/super-admin/auth/me`, {
        headers: { cookie: `interora_sa_session=${tok}` },
      });
      assert.equal(meRes.status, 401);
    }

    const failedLogs = auditLogs.filter(
      (l) =>
        l.action === 'SUPER_ADMIN_LOGIN_FAILED' &&
        (l.details as Record<string, unknown>)?.reason === 'ACCOUNT_NOT_ACTIVE'
    );
    assert.equal(failedLogs.length, 2);
  });

  it('26. Regular-user JWTs across all regular roles cannot access Super Admin APIs', async () => {
    const regularRoles: AppRole[] = ['student', 'faculty', 'hod', 'company', 'mentor', 'admin', 'tpo'];
    for (const role of regularRoles) {
      const user = await seedProfile({ email: `reg-jwt-${role}@interora.test`, role });
      const regToken = signToken({
        sub: user.id,
        email: user.email,
        role: role as any,
        tokenVersion: 0,
      });

      const res = await fetch(`${baseUrl}/api/super-admin/auth/me`, {
        headers: {
          cookie: `interora_session=${regToken}; interora_sa_session=${regToken}`,
        },
      });
      assert.equal(res.status, 401);
    }
  });

  it('27. Secondary per-IP ceiling blocks email-variation brute force across distinct emails', async () => {
    // 20 attempts across 20 distinct emails from the same IP should trigger 429 on #21
    for (let i = 1; i <= 20; i++) {
      const res = await fetch(`${baseUrl}/api/super-admin/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: `sa+${i}@interora.test`, password: 'BadPassword123!' }),
      });
      assert.equal(res.status, 401);
    }

    const blockedRes = await fetch(`${baseUrl}/api/super-admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'sa+21@interora.test', password: 'BadPassword123!' }),
    });
    assert.equal(blockedRes.status, 429);

    const ipRateLimitLogs = auditLogs.filter(
      (l) =>
        l.action === 'SUPER_ADMIN_LOGIN_RATE_LIMITED' &&
        (l.details as Record<string, unknown>)?.reason === 'IP_RATE_LIMIT_EXCEEDED'
    );
    assert.equal(ipRateLimitLogs.length, 1);
  });
});
