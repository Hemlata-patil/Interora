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
// Stage 5 — Dean Role, Atomic Creation, Replacement & Dean-Controlled TPO Suite
// ─────────────────────────────────────────────────────────────────────────────

const SA_ID = crypto.randomUUID();
const INST_A_ID = crypto.randomUUID();
const INST_B_ID = crypto.randomUUID();
const INST_OFF_ID = crypto.randomUUID();
const DEAN_A_ID = crypto.randomUUID();
const DEAN_OFF_ID = crypto.randomUUID();
const TPO_B_ID = crypto.randomUUID();
const LEGACY_ADMIN_ID = crypto.randomUUID();

const STRONG_PW = 'StrongStage5!2026';

function regCookie(id: string, email: string, role: AppRole, tokenVersion = 0): string {
  return `interora_session=${signToken({ sub: id, email, role, tokenVersion })}`;
}

function saCookie(): string {
  return `interora_sa_session=${signSuperAdminToken({
    sub: SA_ID,
    email: 'sa@interora.test',
    role: 'super_admin',
    tokenVersion: 0,
  })}`;
}

describe('Stage 5 — Dean Role, Institute Dashboard & Dean-Controlled TPO Management', () => {
  let server: http.Server;
  let baseUrl: string;
  let pwHash: string;

  const institutes = new Map<string, any>();
  const profiles = new Map<string, any>();
  let forceDeanCreateError = false;

  const saved: Array<[any, string, any]> = [];
  function patch(obj: any, key: string, fn: any) {
    saved.push([obj, key, obj[key]]);
    obj[key] = fn;
  }

  before(async () => {
    pwHash = await bcrypt.hash(STRONG_PW, 4);

    institutes.set(INST_A_ID, {
      id: INST_A_ID,
      code: 'INST-A',
      name: 'Institute A',
      domain: null,
      city: 'Pune',
      state: 'MH',
      contactEmail: null,
      contactPhone: null,
      status: InstituteStatus.active,
      deactivatedAt: null,
      createdById: SA_ID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    institutes.set(INST_B_ID, {
      id: INST_B_ID,
      code: 'INST-B',
      name: 'Institute B',
      status: InstituteStatus.active,
    });
    institutes.set(INST_OFF_ID, {
      id: INST_OFF_ID,
      code: 'INST-OFF',
      name: 'Inactive Institute',
      status: InstituteStatus.inactive,
    });

    const addProfile = (p: any) => profiles.set(p.id, { passwordHash: pwHash, tokenVersion: 0, createdAt: new Date(), updatedAt: new Date(), ...p });

    addProfile({ id: SA_ID, email: 'sa@interora.test', fullName: 'Super Admin', role: AppRole.super_admin, accountStatus: AccountStatus.active, instituteId: null });
    addProfile({ id: DEAN_A_ID, email: 'dean.a@inst.test', fullName: 'Dean A', role: AppRole.dean, accountStatus: AccountStatus.active, instituteId: INST_A_ID });
    addProfile({ id: DEAN_OFF_ID, email: 'dean.off@inst.test', fullName: 'Dean Off', role: AppRole.dean, accountStatus: AccountStatus.active, instituteId: INST_OFF_ID });
    addProfile({ id: TPO_B_ID, email: 'tpo.b@inst.test', fullName: 'TPO B', role: AppRole.tpo, accountStatus: AccountStatus.active, instituteId: INST_B_ID });
    addProfile({ id: LEGACY_ADMIN_ID, email: 'admin.demo@interora.local', fullName: 'Legacy Admin', role: AppRole.admin, accountStatus: AccountStatus.active, instituteId: null });

    patch(prisma, '$transaction', async (cb: any) => {
      const instSnapshot = new Map(institutes);
      const profSnapshot = new Map([...profiles.entries()].map(([k, v]) => [k, { ...v }]));
      try {
        return await cb(prisma);
      } catch (err) {
        institutes.clear();
        for (const [k, v] of instSnapshot) institutes.set(k, v);
        profiles.clear();
        for (const [k, v] of profSnapshot) profiles.set(k, v);
        throw err;
      }
    });

    patch(prisma.institute, 'findUnique', async ({ where }: any) => {
      let found: any = null;
      if (where?.id) found = institutes.get(where.id) ?? null;
      else if (where?.code) found = [...institutes.values()].find((i) => i.code === where.code) ?? null;
      if (!found) return null;
      const deans = [...profiles.values()]
        .filter((p) => p.instituteId === found.id && p.role === AppRole.dean)
        .sort((a) => (a.accountStatus === 'active' ? -1 : 1));
      return { ...found, profiles: deans.slice(0, 1) };
    });
    patch(prisma.institute, 'findFirst', async ({ where }: any) => {
      for (const i of institutes.values()) {
        if (where?.domain && i.domain === where.domain) return i;
      }
      return null;
    });
    patch(prisma.institute, 'create', async ({ data }: any) => {
      const rec = { id: crypto.randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() };
      institutes.set(rec.id, rec);
      return rec;
    });

    patch(prisma.profile, 'findUnique', async ({ where }: any) => {
      let found: any = null;
      if (where?.id) found = profiles.get(where.id) ?? null;
      else if (where?.email) found = [...profiles.values()].find((p) => p.email === where.email) ?? null;
      if (!found) return null;
      const inst = found.instituteId ? institutes.get(found.instituteId) : null;
      return { ...found, institute: inst ? { status: inst.status } : null };
    });
    patch(prisma.profile, 'findFirst', async ({ where }: any) => {
      for (const p of profiles.values()) {
        if (where?.instituteId && p.instituteId !== where.instituteId) continue;
        if (where?.role && p.role !== where.role) continue;
        if (where?.accountStatus && p.accountStatus !== where.accountStatus) continue;
        if (where?.id?.not && p.id === where.id.not) continue;
        return p;
      }
      return null;
    });
    patch(prisma.profile, 'findMany', async ({ where }: any) => {
      return [...profiles.values()].filter((p) => {
        if (where?.instituteId && p.instituteId !== where.instituteId) return false;
        if (where?.role && p.role !== where.role) return false;
        if (where?.accountStatus && p.accountStatus !== where.accountStatus) return false;
        return true;
      });
    });
    patch(prisma.profile, 'create', async ({ data }: any) => {
      if (forceDeanCreateError && data.role === AppRole.dean) {
        throw new Error('Simulated Dean creation failure');
      }
      const rec = { id: crypto.randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() };
      profiles.set(rec.id, rec);
      return rec;
    });
    patch(prisma.profile, 'update', async ({ where, data }: any) => {
      const existing = profiles.get(where.id);
      if (!existing) throw new Error('Profile not found');
      const next = { ...existing, ...data };
      if (data.tokenVersion?.increment) {
        next.tokenVersion = existing.tokenVersion + data.tokenVersion.increment;
      }
      profiles.set(where.id, next);
      return next;
    });
    patch(prisma.profile, 'updateMany', async ({ where, data }: any) => {
      let count = 0;
      for (const [id, p] of profiles.entries()) {
        if (where?.id?.in && !where.id.in.includes(id)) continue;
        const next = { ...p, ...data };
        if (data.tokenVersion?.increment) {
          next.tokenVersion = p.tokenVersion + data.tokenVersion.increment;
        }
        profiles.set(id, next);
        count++;
      }
      return { count };
    });
    patch(prisma.profile, 'count', async () => 1);
    patch(prisma.department, 'count', async () => 2);
    patch(prisma.studentApplication, 'count', async () => 5);
    patch(prisma.internshipAssignment, 'count', async () => 3);
    patch(prisma.auditLog, 'create', async () => ({ id: crypto.randomUUID() }));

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

  it('1. Super Admin creates institute and first Dean atomically; failure rolls back institute', async () => {
    const beforeInstCount = institutes.size;
    forceDeanCreateError = true;
    const failRes = await fetch(`${baseUrl}/api/super-admin/institutes`, {
      method: 'POST',
      headers: { Cookie: saCookie(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'ROLLBACK-1',
        name: 'Rollback Institute',
        dean: { fullName: 'Dr. Fail', email: 'fail.dean@inst.test', password: STRONG_PW },
      }),
    });
    forceDeanCreateError = false;
    assert.equal(failRes.status, 500);
    assert.equal(institutes.size, beforeInstCount, 'Institute must roll back when Dean creation fails');

    const okRes = await fetch(`${baseUrl}/api/super-admin/institutes`, {
      method: 'POST',
      headers: { Cookie: saCookie(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'NEW-CAMPUS',
        name: 'New Campus Institute',
        dean: { fullName: 'Dr. New Dean', email: 'new.dean@inst.test', password: STRONG_PW },
      }),
    });
    assert.equal(okRes.status, 201);
    const body = (await okRes.json()) as any;
    assert.equal(body.data.dean.email, 'new.dean@inst.test');
    assert.equal(body.data.dean.accountStatus, 'active');
  });

  it('2. Super Admin replaces Dean and immediately revokes previous Dean session', async () => {
    const oldDeanCookie = regCookie(DEAN_A_ID, 'dean.a@inst.test', AppRole.dean, 0);
    assert.equal((await fetch(`${baseUrl}/api/dean/overview`, { headers: { Cookie: oldDeanCookie } })).status, 200);

    const replaceRes = await fetch(`${baseUrl}/api/super-admin/institutes/${INST_A_ID}/dean/replace`, {
      method: 'POST',
      headers: { Cookie: saCookie(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Dr. Replacement', email: 'dean.a2@inst.test', password: STRONG_PW }),
    });
    assert.equal(replaceRes.status, 200);
    const repBody = (await replaceRes.json()) as any;
    assert.equal(repBody.data.dean.email, 'dean.a2@inst.test');

    // Old Dean's cookie is now immediately rejected (401)
    assert.equal((await fetch(`${baseUrl}/api/dean/overview`, { headers: { Cookie: oldDeanCookie } })).status, 401);

    // Restore DEAN_A_ID for remaining tests? Use new dean cookie!
    const newDeanId = repBody.data.dean.id;
    const newDeanCookie = regCookie(newDeanId, 'dean.a2@inst.test', AppRole.dean, 0);
    assert.equal((await fetch(`${baseUrl}/api/dean/overview`, { headers: { Cookie: newDeanCookie } })).status, 200);
    profiles.set(DEAN_A_ID, { ...profiles.get(DEAN_A_ID), accountStatus: AccountStatus.active, tokenVersion: 0 });
    profiles.delete(newDeanId);
  });

  it('3. Super Admin cannot directly create TPO accounts (403)', async () => {
    const res = await fetch(`${baseUrl}/api/super-admin/tpos`, {
      method: 'POST',
      headers: { Cookie: saCookie(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Blocked TPO',
        email: 'blocked.tpo@inst.test',
        instituteId: INST_A_ID,
        initialPassword: STRONG_PW,
      }),
    });
    assert.equal(res.status, 403);
  });

  it('4. Dean creates multiple TPOs for own institute, ignores forged instituteId, and cannot modify another institute TPO', async () => {
    const deanACookie = regCookie(DEAN_A_ID, 'dean.a@inst.test', AppRole.dean, 0);

    const tpo1Res = await fetch(`${baseUrl}/api/dean/tpos`, {
      method: 'POST',
      headers: { Cookie: deanACookie, 'Content-Type': 'application/json', 'x-institute-id': INST_B_ID },
      body: JSON.stringify({ fullName: 'TPO One', email: 'tpo1.a@inst.test', password: STRONG_PW }),
    });
    assert.equal(tpo1Res.status, 201);
    const tpo1 = ((await tpo1Res.json()) as any).data;
    assert.equal(tpo1.instituteId, INST_A_ID);

    const tpo2Res = await fetch(`${baseUrl}/api/dean/tpos`, {
      method: 'POST',
      headers: { Cookie: deanACookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'TPO Two', email: 'tpo2.a@inst.test', password: STRONG_PW }),
    });
    assert.equal(tpo2Res.status, 201);

    // Cross-institute TPO update/status denied (403)
    assert.equal(
      (await fetch(`${baseUrl}/api/dean/tpos/${TPO_B_ID}`, {
        method: 'PATCH',
        headers: { Cookie: deanACookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: 'Hijacked' }),
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/dean/tpos/${TPO_B_ID}/status`, {
        method: 'PATCH',
        headers: { Cookie: deanACookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'inactive' }),
      })).status,
      403
    );

    // Deactivating own TPO bumps tokenVersion
    const deactRes = await fetch(`${baseUrl}/api/dean/tpos/${tpo1.id}/status`, {
      method: 'PATCH',
      headers: { Cookie: deanACookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'inactive' }),
    });
    assert.equal(deactRes.status, 200);
    assert.equal(profiles.get(tpo1.id).tokenVersion, 1);
  });

  it('5. Enforces Dean/Super Admin/Legacy Admin/Inactive Institute boundaries', async () => {
    const deanACookie = regCookie(DEAN_A_ID, 'dean.a@inst.test', AppRole.dean, 0);
    const deanOffCookie = regCookie(DEAN_OFF_ID, 'dean.off@inst.test', AppRole.dean, 0);
    const legacyAdminCookie = regCookie(LEGACY_ADMIN_ID, 'admin.demo@interora.local', AppRole.admin, 0);

    // Dean cannot access Super Admin routes
    assert.equal((await fetch(`${baseUrl}/api/super-admin/overview`, { headers: { Cookie: deanACookie } })).status, 401);

    // Dean of inactive institute rejected (403)
    assert.equal((await fetch(`${baseUrl}/api/dean/overview`, { headers: { Cookie: deanOffCookie } })).status, 403);

    // Legacy Admin NOT promoted to Dean (403)
    assert.equal((await fetch(`${baseUrl}/api/dean/overview`, { headers: { Cookie: legacyAdminCookie } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/dean/tpos`, { headers: { Cookie: legacyAdminCookie } })).status, 403);
  });
});
