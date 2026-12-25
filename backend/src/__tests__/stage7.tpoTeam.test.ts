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
import { AppRole } from '@prisma/client';
import { createApp } from '../app';
import prisma from '../services/prisma.service';
import { signToken } from '../utils/jwt';

const INST_A = crypto.randomUUID();
const INST_B = crypto.randomUUID();
const HEAD_TPO_A = crypto.randomUUID();
const COORD_A = crypto.randomUUID();
const STAFF_A = crypto.randomUUID();
const VIEWER_A = crypto.randomUUID();
const DEAN_A = crypto.randomUUID();
const LEGACY_ADMIN = crypto.randomUUID();
const OTHER_MEMBER_B = crypto.randomUUID();

function regCookie(id: string, role: AppRole): string {
  return `interora_session=${signToken({ sub: id, email: `${role}@test.local`, role, tokenVersion: 0 })}`;
}

async function apiReq(
  server: http.Server,
  method: string,
  path: string,
  body?: unknown,
  cookie?: string
): Promise<{ status: number; body: any }> {
  const addr = server.address() as { port: number };
  const payload = body !== undefined ? JSON.stringify(body) : undefined;
  return new Promise((resolve, reject) => {
    const r = http.request(
      {
        host: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 0, body: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode || 0, body: data });
          }
        });
      }
    );
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

describe('Stage 7 — TPO Team Management & RBAC Permissions', () => {
  let server: http.Server;
  const profiles = new Map<string, any>([
    [HEAD_TPO_A, { id: HEAD_TPO_A, email: 'head@a.local', fullName: 'Head TPO', role: 'tpo', accountStatus: 'active', tokenVersion: 0, instituteId: INST_A, institute: { id: INST_A, code: 'INST-A', name: 'Inst A', status: 'active' } }],
    [COORD_A, { id: COORD_A, email: 'coord@a.local', fullName: 'Coord A', role: 'tpo_coordinator', accountStatus: 'active', tokenVersion: 0, instituteId: INST_A, institute: { id: INST_A, code: 'INST-A', name: 'Inst A', status: 'active' } }],
    [STAFF_A, { id: STAFF_A, email: 'staff@a.local', fullName: 'Staff A', role: 'tpo_staff', accountStatus: 'active', tokenVersion: 0, instituteId: INST_A, institute: { id: INST_A, code: 'INST-A', name: 'Inst A', status: 'active' } }],
    [VIEWER_A, { id: VIEWER_A, email: 'viewer@a.local', fullName: 'Viewer A', role: 'tpo_viewer', accountStatus: 'active', tokenVersion: 0, instituteId: INST_A, institute: { id: INST_A, code: 'INST-A', name: 'Inst A', status: 'active' } }],
    [DEAN_A, { id: DEAN_A, email: 'dean@a.local', fullName: 'Dean A', role: 'dean', accountStatus: 'active', tokenVersion: 0, instituteId: INST_A, institute: { id: INST_A, code: 'INST-A', name: 'Inst A', status: 'active' } }],
    [LEGACY_ADMIN, { id: LEGACY_ADMIN, email: 'admin@legacy.local', fullName: 'Admin', role: 'admin', accountStatus: 'active', tokenVersion: 0, instituteId: null, institute: null }],
    [OTHER_MEMBER_B, { id: OTHER_MEMBER_B, email: 'staff@b.local', fullName: 'Staff B', role: 'tpo_staff', accountStatus: 'active', tokenVersion: 0, instituteId: INST_B, institute: { id: INST_B, code: 'INST-B', name: 'Inst B', status: 'active' } }],
  ]);

  const originals: Record<string, any> = {};

  before(async () => {
    originals.profileFindUnique = prisma.profile.findUnique;
    originals.profileFindMany = prisma.profile.findMany;
    originals.profileCreate = prisma.profile.create;
    originals.profileUpdate = prisma.profile.update;
    originals.auditCreate = prisma.auditLog.create;
    originals.auditFindMany = prisma.auditLog.findMany;
    originals.instFindUnique = prisma.institute.findUnique;
    originals.stuCount = prisma.studentProfile.count;
    originals.driveCount = prisma.internshipPosting.count;
    originals.appCount = prisma.studentApplication.count;

    (prisma.profile as any).findUnique = async ({ where }: any) => {
      if (where.id) return profiles.get(where.id) || null;
      if (where.email) {
        for (const p of profiles.values()) if (p.email === where.email) return p;
      }
      return null;
    };
    (prisma.profile as any).findMany = async () => Array.from(profiles.values()).filter((p) => p.instituteId === INST_A);
    (prisma.profile as any).create = async ({ data }: any) => {
      const id = crypto.randomUUID();
      const rec = { id, ...data, createdAt: new Date(), updatedAt: new Date(), tokenVersion: 0 };
      profiles.set(id, rec);
      return rec;
    };
    (prisma.profile as any).update = async ({ where, data }: any) => {
      const existing = profiles.get(where.id);
      const next = {
        ...existing,
        ...data,
        tokenVersion: data.tokenVersion?.increment ? (existing.tokenVersion || 0) + 1 : existing.tokenVersion,
        updatedAt: new Date(),
      };
      profiles.set(where.id, next);
      return next;
    };
    (prisma.auditLog as any).create = async ({ data }: any) => ({ id: crypto.randomUUID(), ...data });
    (prisma.auditLog as any).findMany = async () => [];
    (prisma.institute as any).findUnique = async ({ where }: any) => ({ id: where.id, code: 'INST-A', name: 'Inst A', status: 'active' });
    (prisma.studentProfile as any).count = async () => 5;
    (prisma.internshipPosting as any).count = async () => 1;
    (prisma.studentApplication as any).count = async () => 2;

    server = createApp().listen(0);
    await new Promise((r) => server.once('listening', r));
  });

  after(() => {
    prisma.profile.findUnique = originals.profileFindUnique;
    prisma.profile.findMany = originals.profileFindMany;
    prisma.profile.create = originals.profileCreate;
    prisma.profile.update = originals.profileUpdate;
    prisma.auditLog.create = originals.auditCreate;
    prisma.auditLog.findMany = originals.auditFindMany;
    prisma.institute.findUnique = originals.instFindUnique;
    prisma.studentProfile.count = originals.stuCount;
    prisma.internshipPosting.count = originals.driveCount;
    prisma.studentApplication.count = originals.appCount;
    server.close();
  });

  it('1. Head TPO creates, updates role, and deactivates team members (forcing instituteId)', async () => {
    const c = regCookie(HEAD_TPO_A, 'tpo');
    const created = await apiReq(server, 'POST', '/api/tpo/team', {
      fullName: 'New Coord',
      email: 'newcoord@a.local',
      password: 'StrongPassword!2026',
      role: 'tpo_coordinator',
      instituteId: INST_B, // forged — must be ignored!
    }, c);
    assert.equal(created.status, 201);
    const memberId = created.body.data.id;
    assert.equal(profiles.get(memberId).instituteId, INST_A);

    const updated = await apiReq(server, 'PATCH', `/api/tpo/team/${memberId}`, { role: 'tpo_viewer' }, c);
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.role, 'tpo_viewer');

    const deactivated = await apiReq(server, 'PATCH', `/api/tpo/team/${memberId}/status`, { status: 'inactive' }, c);
    assert.equal(deactivated.status, 200);
    assert.equal(profiles.get(memberId).accountStatus, 'inactive');
    assert.ok(profiles.get(memberId).tokenVersion >= 2);
  });

  it('2. Prevents privilege escalation (cannot create head tpo/dean/admin)', async () => {
    const c = regCookie(HEAD_TPO_A, 'tpo');
    for (const badRole of ['tpo', 'dean', 'admin', 'super_admin']) {
      const res = await apiReq(server, 'POST', '/api/tpo/team', {
        fullName: 'Bad Role',
        email: `bad-${badRole}@a.local`,
        password: 'StrongPassword!2026',
        role: badRole,
      }, c);
      assert.equal(res.status, 400);
    }
  });

  it('3. Coordinator, Staff, and Viewer cannot manage team members or elevate permissions', async () => {
    for (const [id, role] of [
      [COORD_A, 'tpo_coordinator'],
      [STAFF_A, 'tpo_staff'],
      [VIEWER_A, 'tpo_viewer'],
    ] as [string, AppRole][]) {
      const c = regCookie(id, role);
      assert.equal((await apiReq(server, 'GET', '/api/tpo/team', undefined, c)).status, 403);
      assert.equal((await apiReq(server, 'POST', '/api/tpo/team', {
        fullName: 'Sneaky',
        email: 'sneaky@a.local',
        password: 'StrongPassword!2026',
        role: 'tpo_staff',
      }, c)).status, 403);
    }
  });

  it('4. Staff and Viewer denied drive and announcement mutations', async () => {
    for (const [id, role] of [
      [STAFF_A, 'tpo_staff'],
      [VIEWER_A, 'tpo_viewer'],
    ] as [string, AppRole][]) {
      const c = regCookie(id, role);
      assert.equal((await apiReq(server, 'POST', '/api/tpo/drives', {}, c)).status, 403);
      assert.equal((await apiReq(server, 'POST', '/api/tpo/announcements', {}, c)).status, 403);
      assert.equal((await apiReq(server, 'GET', '/api/tpo/overview', undefined, c)).status, 200);
    }
  });

  it('5. Dean has READ-ONLY TPO access and is denied ALL TPO mutations', async () => {
    const c = regCookie(DEAN_A, 'dean');
    assert.equal((await apiReq(server, 'GET', '/api/tpo/overview', undefined, c)).status, 200);
    assert.equal((await apiReq(server, 'GET', '/api/tpo/team', undefined, c)).status, 200);
    assert.equal((await apiReq(server, 'GET', '/api/tpo/team/activity', undefined, c)).status, 200);

    // Every mutation denied
    assert.equal((await apiReq(server, 'POST', '/api/tpo/team', {
      fullName: 'Dean Try',
      email: 'deantry@a.local',
      password: 'StrongPassword!2026',
      role: 'tpo_staff',
    }, c)).status, 403);
    assert.equal((await apiReq(server, 'PATCH', `/api/tpo/team/${STAFF_A}`, { role: 'tpo_viewer' }, c)).status, 403);
    assert.equal((await apiReq(server, 'PATCH', `/api/tpo/team/${STAFF_A}/status`, { status: 'inactive' }, c)).status, 403);
    assert.equal((await apiReq(server, 'POST', '/api/tpo/drives', {}, c)).status, 403);
    assert.equal((await apiReq(server, 'POST', '/api/tpo/announcements', {}, c)).status, 403);
  });

  it('6. Cross-institute team modification, Legacy Admin, and unauthenticated denied', async () => {
    const headC = regCookie(HEAD_TPO_A, 'tpo');
    assert.equal((await apiReq(server, 'PATCH', `/api/tpo/team/${OTHER_MEMBER_B}`, { role: 'tpo_viewer' }, headC)).status, 403);
    assert.equal((await apiReq(server, 'GET', '/api/tpo/team', undefined, regCookie(LEGACY_ADMIN, 'admin'))).status, 403);
    assert.equal((await apiReq(server, 'GET', '/api/tpo/team')).status, 401);
  });
});
