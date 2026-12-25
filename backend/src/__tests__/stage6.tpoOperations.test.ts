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
const DEPT_A = crypto.randomUUID();
const DEPT_B = crypto.randomUUID();
const COMPANY_ID = crypto.randomUUID();
const TPO_A = crypto.randomUUID();
const TPO_NO_INST = crypto.randomUUID();
const DEAN_A = crypto.randomUUID();
const LEGACY_ADMIN = crypto.randomUUID();
const DRIVE_ID = crypto.randomUUID();
const APP_A_ID = crypto.randomUUID();
const APP_B_ID = crypto.randomUUID();
const STU_A1 = crypto.randomUUID();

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

describe('TPO Placement Operations & Institute Isolation', () => {
  let server: http.Server;
  const profiles = new Map<string, any>([
    [TPO_A, { id: TPO_A, email: 'tpo@a.local', fullName: 'TPO A', role: 'tpo', accountStatus: 'active', tokenVersion: 0, instituteId: INST_A, institute: { id: INST_A, code: 'INST-A', name: 'Inst A', status: 'active' } }],
    [TPO_NO_INST, { id: TPO_NO_INST, email: 'tpo@none.local', fullName: 'TPO None', role: 'tpo', accountStatus: 'active', tokenVersion: 0, instituteId: null, institute: null }],
    [DEAN_A, { id: DEAN_A, email: 'dean@a.local', fullName: 'Dean A', role: 'dean', accountStatus: 'active', tokenVersion: 0, instituteId: INST_A, institute: { id: INST_A, code: 'INST-A', name: 'Inst A', status: 'active' } }],
    [LEGACY_ADMIN, { id: LEGACY_ADMIN, email: 'admin@legacy.local', fullName: 'Admin', role: 'admin', accountStatus: 'active', tokenVersion: 0, instituteId: null, institute: null }],
  ]);

  const drives = new Map<string, any>();
  const applications = new Map<string, any>([
    [APP_A_ID, { id: APP_A_ID, status: 'submitted', companyRemarks: null, internship: { id: DRIVE_ID, title: 'SDE Drive' }, student: { id: STU_A1, department: { instituteId: INST_A } } }],
    [APP_B_ID, { id: APP_B_ID, status: 'submitted', companyRemarks: null, internship: { id: DRIVE_ID, title: 'SDE Drive' }, student: { id: crypto.randomUUID(), department: { instituteId: INST_B } } }],
  ]);
  const notificationsCreated: any[] = [];
  const auditLogs: any[] = [];

  const originals: Record<string, any> = {};

  before(async () => {
    originals.profileFindUnique = prisma.profile.findUnique;
    originals.companyFindUnique = prisma.companyProfile.findUnique;
    originals.driveCreate = prisma.internshipPosting.create;
    originals.driveFindUnique = prisma.internshipPosting.findUnique;
    originals.driveUpdate = prisma.internshipPosting.update;
    originals.appFindUnique = prisma.studentApplication.findUnique;
    originals.appUpdate = prisma.studentApplication.update;
    originals.deptFindUnique = prisma.department.findUnique;
    originals.stuFindMany = prisma.studentProfile.findMany;
    originals.notifCreateMany = prisma.notification.createMany;
    originals.auditCreate = prisma.auditLog.create;
    originals.instFindUnique = prisma.institute.findUnique;
    originals.stuCount = prisma.studentProfile.count;
    originals.driveCount = prisma.internshipPosting.count;
    originals.appCount = prisma.studentApplication.count;

    (prisma.profile as any).findUnique = async ({ where }: any) => profiles.get(where.id) || null;
    (prisma.institute as any).findUnique = async ({ where }: any) => ({ id: where.id, code: 'INST-A', name: 'Inst A', status: 'active' });
    (prisma.studentProfile as any).count = async () => 10;
    (prisma.internshipPosting as any).count = async () => 2;
    (prisma.studentApplication as any).count = async () => 5;
    (prisma.companyProfile as any).findUnique = async ({ where }: any) =>
      where.id === COMPANY_ID ? { id: COMPANY_ID, companyName: 'Acme Labs', approvalStatus: 'approved' } : null;
    (prisma.internshipPosting as any).create = async ({ data }: any) => {
      const rec = { id: DRIVE_ID, ...data, company: { companyName: 'Acme Labs' }, _count: { applications: 0 } };
      drives.set(DRIVE_ID, rec);
      return rec;
    };
    (prisma.internshipPosting as any).findUnique = async ({ where }: any) => drives.get(where.id) || null;
    (prisma.internshipPosting as any).update = async ({ where, data }: any) => {
      const existing = drives.get(where.id);
      const updated = { ...existing, ...data, _count: { applications: 1 } };
      drives.set(where.id, updated);
      return updated;
    };
    (prisma.studentApplication as any).findUnique = async ({ where }: any) => applications.get(where.id) || null;
    (prisma.studentApplication as any).update = async ({ where, data }: any) => {
      const existing = applications.get(where.id);
      const updated = { ...existing, ...data, updatedAt: new Date() };
      applications.set(where.id, updated);
      return updated;
    };
    (prisma.department as any).findUnique = async ({ where }: any) => {
      if (where.id === DEPT_A) return { id: DEPT_A, instituteId: INST_A };
      if (where.id === DEPT_B) return { id: DEPT_B, instituteId: INST_B };
      return null;
    };
    (prisma.studentProfile as any).findMany = async () => [{ id: STU_A1 }];
    (prisma.notification as any).createMany = async ({ data }: any) => {
      notificationsCreated.push(...data);
      return { count: data.length };
    };
    (prisma.auditLog as any).create = async ({ data }: any) => {
      auditLogs.push(data);
      return { id: crypto.randomUUID(), ...data };
    };

    server = createApp().listen(0);
    await new Promise((r) => server.once('listening', r));
  });

  after(() => {
    prisma.profile.findUnique = originals.profileFindUnique;
    prisma.companyProfile.findUnique = originals.companyFindUnique;
    prisma.internshipPosting.create = originals.driveCreate;
    prisma.internshipPosting.findUnique = originals.driveFindUnique;
    prisma.internshipPosting.update = originals.driveUpdate;
    prisma.studentApplication.findUnique = originals.appFindUnique;
    prisma.studentApplication.update = originals.appUpdate;
    prisma.department.findUnique = originals.deptFindUnique;
    prisma.studentProfile.findMany = originals.stuFindMany;
    prisma.notification.createMany = originals.notifCreateMany;
    prisma.auditLog.create = originals.auditCreate;
    prisma.institute.findUnique = originals.instFindUnique;
    prisma.studentProfile.count = originals.stuCount;
    prisma.internshipPosting.count = originals.driveCount;
    prisma.studentApplication.count = originals.appCount;
    server.close();
  });

  it('1. Rejects unauthorized, Dean, Legacy Admin, and unassigned-institute TPO access', async () => {
    assert.equal((await apiReq(server, 'GET', '/api/tpo/overview')).status, 401);
    // Stage 7: Dean has read-only access to /api/tpo/overview, denied all mutations
    assert.equal((await apiReq(server, 'GET', '/api/tpo/overview', undefined, regCookie(DEAN_A, 'dean'))).status, 200);
    assert.equal((await apiReq(server, 'POST', '/api/tpo/drives', {}, regCookie(DEAN_A, 'dean'))).status, 403);
    assert.equal((await apiReq(server, 'GET', '/api/tpo/overview', undefined, regCookie(LEGACY_ADMIN, 'admin'))).status, 403);
    assert.equal((await apiReq(server, 'GET', '/api/tpo/overview', undefined, regCookie(TPO_NO_INST, 'tpo'))).status, 403);
    assert.equal((await apiReq(server, 'GET', '/api/dean/overview', undefined, regCookie(TPO_A, 'tpo'))).status, 403);
    assert.equal((await apiReq(server, 'GET', '/api/admin/companies', undefined, regCookie(TPO_A, 'tpo'))).status, 403);
  });

  it('2. Creates, edits, publishes, and closes a placement drive with transition enforcement', async () => {
    const tpoCookie = regCookie(TPO_A, 'tpo');
    const created = await apiReq(server, 'POST', '/api/tpo/drives', {
      companyId: COMPANY_ID,
      title: 'Software Engineer Drive',
      description: 'Campus placement drive for software engineering graduates.',
      industryDomain: 'Software',
      stipend: '8 LPA',
      location: 'Pune',
      vacancies: 5,
      skills: ['TypeScript', 'SQL'],
      eligibility: 'Min 7.0 CGPA, CSE/IT',
      status: 'draft',
    }, tpoCookie);
    assert.equal(created.status, 201);
    assert.equal(created.body.data.status, 'draft');

    const edited = await apiReq(server, 'PATCH', `/api/tpo/drives/${DRIVE_ID}`, {
      vacancies: 8,
      stipend: '10 LPA',
    }, tpoCookie);
    assert.equal(edited.status, 200);
    assert.equal(edited.body.data.vacancies, 8);

    const published = await apiReq(server, 'PATCH', `/api/tpo/drives/${DRIVE_ID}/status`, { status: 'open' }, tpoCookie);
    assert.equal(published.status, 200);
    assert.equal(published.body.data.status, 'open');

    const dup = await apiReq(server, 'PATCH', `/api/tpo/drives/${DRIVE_ID}/status`, { status: 'open' }, tpoCookie);
    assert.equal(dup.status, 409);

    const closed = await apiReq(server, 'PATCH', `/api/tpo/drives/${DRIVE_ID}/status`, { status: 'closed' }, tpoCookie);
    assert.equal(closed.status, 200);

    const archived = await apiReq(server, 'PATCH', `/api/tpo/drives/${DRIVE_ID}/status`, { status: 'archived' }, tpoCookie);
    assert.equal(archived.status, 200);

    const invalid = await apiReq(server, 'PATCH', `/api/tpo/drives/${DRIVE_ID}/status`, { status: 'open' }, tpoCookie);
    assert.equal(invalid.status, 400);
  });

  it('3. Enforces valid application transitions, rejection reason, and cross-institute denial', async () => {
    const tpoCookie = regCookie(TPO_A, 'tpo');

    // Cross-institute denied
    const cross = await apiReq(server, 'PATCH', `/api/tpo/applications/${APP_B_ID}/status`, { status: 'shortlisted' }, tpoCookie);
    assert.equal(cross.status, 403);

    // Invalid jump submitted -> selected denied
    const jump = await apiReq(server, 'PATCH', `/api/tpo/applications/${APP_A_ID}/status`, { status: 'selected' }, tpoCookie);
    assert.equal(jump.status, 400);

    // Rejection without reason denied
    const noReason = await apiReq(server, 'PATCH', `/api/tpo/applications/${APP_A_ID}/status`, { status: 'rejected' }, tpoCookie);
    assert.equal(noReason.status, 400);

    // Valid submitted -> shortlisted
    const shortlisted = await apiReq(server, 'PATCH', `/api/tpo/applications/${APP_A_ID}/status`, { status: 'shortlisted' }, tpoCookie);
    assert.equal(shortlisted.status, 200);

    // Duplicate shortlisted -> shortlisted denied
    const dup = await apiReq(server, 'PATCH', `/api/tpo/applications/${APP_A_ID}/status`, { status: 'shortlisted' }, tpoCookie);
    assert.equal(dup.status, 409);

    // Valid shortlisted -> selected
    const selected = await apiReq(server, 'PATCH', `/api/tpo/applications/${APP_A_ID}/status`, { status: 'selected' }, tpoCookie);
    assert.equal(selected.status, 200);

    // Terminal selected -> rejected denied
    const afterFinal = await apiReq(server, 'PATCH', `/api/tpo/applications/${APP_A_ID}/status`, {
      status: 'rejected',
      remarks: 'Too late',
    }, tpoCookie);
    assert.equal(afterFinal.status, 400);
  });

  it('4. Broadcasts institute-wide announcements strictly within TPO institute', async () => {
    const tpoCookie = regCookie(TPO_A, 'tpo');

    // Cross-institute department denied
    const crossDept = await apiReq(server, 'POST', '/api/tpo/announcements', {
      title: 'Placement Notice',
      message: 'Pre-placement talk tomorrow at 10 AM.',
      priority: 'high',
      departmentId: DEPT_B,
    }, tpoCookie);
    assert.equal(crossDept.status, 403);

    // Valid institute announcement
    const ok = await apiReq(server, 'POST', '/api/tpo/announcements', {
      title: 'Pre-Placement Talk',
      message: 'Attend the mandatory session tomorrow at 10 AM.',
      priority: 'high',
    }, tpoCookie);
    assert.equal(ok.status, 201);
    assert.equal(ok.body.data.recipientCount, 1);
    assert.equal(notificationsCreated.length, 1);
    assert.equal(notificationsCreated[0].recipientId, STU_A1);
    assert.ok(auditLogs.some((a) => a.action === 'TPO_ANNOUNCEMENT_SENT' && a.instituteId === INST_A));
  });

  it('5. Returns real overview metrics including placementPercentage', async () => {
    const tpoCookie = regCookie(TPO_A, 'tpo');
    const ov = await apiReq(server, 'GET', '/api/tpo/overview', undefined, tpoCookie);
    assert.equal(ov.status, 200);
    assert.equal(ov.body.data.metrics.placementPercentage, 100);
  });
});
