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
import { signToken } from '../utils/jwt';
import * as ppoOfferService from '../services/ppoOffer.service';
import * as certificateService from '../services/certificate.service';
import * as placementReadinessService from '../services/placementReadiness.service';

// ─────────────────────────────────────────────────────────────────────────────
// Stage 4B-5 — Write Ownership (PPO, Certificate, Placement Readiness) & Uploads
// ─────────────────────────────────────────────────────────────────────────────

const INST_A_ID = crypto.randomUUID();
const INST_B_ID = crypto.randomUUID();
const DEPT_A_ID = crypto.randomUUID();
const DEPT_B_ID = crypto.randomUUID();

const ADMIN_A_ID = crypto.randomUUID();
const STUDENT_A_ID = crypto.randomUUID();
const STUDENT_B_ID = crypto.randomUUID();
const COMPANY_ID = crypto.randomUUID();
const FACULTY_A_ID = crypto.randomUUID();
const TPO_A_ID = crypto.randomUUID();

const ASSIGN_A_ID = crypto.randomUUID();
const ASSIGN_B_ID = crypto.randomUUID();
const PPO_A_ID = crypto.randomUUID();
const PPO_B_ID = crypto.randomUUID();
const CERT_A_ID = crypto.randomUUID();
const CERT_B_ID = crypto.randomUUID();
const SNAP_A_ID = crypto.randomUUID();
const SNAP_B_ID = crypto.randomUUID();

function makeCookie(id: string, email: string, role: AppRole): string {
  return `interora_session=${signToken({ sub: id, email, role, tokenVersion: 0 })}`;
}

describe('Stage 4B-5 — Write Ownership & Upload Access Security', () => {
  let server: http.Server;
  let baseUrl: string;

  const institutes = new Map<string, any>([
    [INST_A_ID, { id: INST_A_ID, code: 'INST-A', name: 'Inst A', status: InstituteStatus.active }],
    [INST_B_ID, { id: INST_B_ID, code: 'INST-B', name: 'Inst B', status: InstituteStatus.active }],
  ]);

  const profiles = new Map<string, any>([
    [ADMIN_A_ID, { id: ADMIN_A_ID, email: 'admin.a@t.local', role: AppRole.admin, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_A_ID, institute: { status: 'active' } }],
    [STUDENT_A_ID, { id: STUDENT_A_ID, email: 'stu.a@t.local', role: AppRole.student, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_A_ID, institute: { status: 'active' } }],
    [STUDENT_B_ID, { id: STUDENT_B_ID, email: 'stu.b@t.local', role: AppRole.student, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_B_ID, institute: { status: 'active' } }],
    [FACULTY_A_ID, { id: FACULTY_A_ID, email: 'fac.a@t.local', role: AppRole.faculty, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_A_ID, institute: { status: 'active' } }],
    [TPO_A_ID, { id: TPO_A_ID, email: 'tpo.a@t.local', role: AppRole.tpo, accountStatus: AccountStatus.active, tokenVersion: 0, instituteId: INST_A_ID, institute: { status: 'active' } }],
  ]);

  const students = new Map<string, any>([
    [STUDENT_A_ID, { id: STUDENT_A_ID, departmentId: DEPT_A_ID, department: { instituteId: INST_A_ID } }],
    [STUDENT_B_ID, { id: STUDENT_B_ID, departmentId: DEPT_B_ID, department: { instituteId: INST_B_ID } }],
  ]);

  const assignments = new Map<string, any>([
    [ASSIGN_A_ID, { id: ASSIGN_A_ID, studentId: STUDENT_A_ID, companyId: COMPANY_ID, status: 'active', internshipId: crypto.randomUUID(), student: students.get(STUDENT_A_ID) }],
    [ASSIGN_B_ID, { id: ASSIGN_B_ID, studentId: STUDENT_B_ID, companyId: COMPANY_ID, status: 'active', internshipId: crypto.randomUUID(), student: students.get(STUDENT_B_ID) }],
  ]);

  const saved: Array<[any, string, any]> = [];
  function patch(obj: any, key: string, fn: any) {
    saved.push([obj, key, obj[key]]);
    obj[key] = fn;
  }

  before(async () => {
    patch(prisma, '$transaction', async (cb: any) => cb(prisma));
    patch(prisma.profile, 'findUnique', async ({ where }: any) => profiles.get(where?.id) ?? null);
    patch(prisma.institute, 'findUnique', async ({ where }: any) => institutes.get(where?.id) ?? null);
    patch(prisma.studentProfile, 'findUnique', async ({ where }: any) => students.get(where?.id) ?? null);
    patch(prisma.internshipAssignment, 'findUnique', async ({ where }: any) => assignments.get(where?.id) ?? null);
    patch(prisma.pPOOffer, 'findUnique', async ({ where }: any) => {
      if (where?.id === PPO_A_ID) return { id: PPO_A_ID, studentId: STUDENT_A_ID, companyId: COMPANY_ID, status: 'draft', adminApprovalStatus: 'pending', studentResponse: 'pending', positionTitle: 'SWE' };
      if (where?.id === PPO_B_ID) return { id: PPO_B_ID, studentId: STUDENT_B_ID, companyId: COMPANY_ID, status: 'draft', adminApprovalStatus: 'pending', studentResponse: 'pending', positionTitle: 'SWE' };
      return null;
    });
    patch(prisma.pPOOffer, 'create', async ({ data }: any) => ({ id: crypto.randomUUID(), ...data }));
    patch(prisma.pPOOffer, 'update', async ({ where, data }: any) => ({ id: where.id, ...data }));
    patch(prisma.pPOOffer, 'delete', async ({ where }: any) => ({ id: where.id, positionTitle: 'SWE' }));
    patch(prisma.certificate, 'findUnique', async ({ where }: any) => {
      if (where?.id === CERT_A_ID) return { id: CERT_A_ID, studentId: STUDENT_A_ID, companyId: COMPANY_ID, status: 'active', certificateNumber: 'CERT-A' };
      if (where?.id === CERT_B_ID) return { id: CERT_B_ID, studentId: STUDENT_B_ID, companyId: COMPANY_ID, status: 'active', certificateNumber: 'CERT-B' };
      return null;
    });
    patch(prisma.certificate, 'create', async ({ data }: any) => ({ id: crypto.randomUUID(), ...data }));
    patch(prisma.certificate, 'update', async ({ where, data }: any) => ({ id: where.id, ...data }));
    patch(prisma.placementReadinessSnapshot, 'findUnique', async ({ where }: any) => {
      if (where?.id === SNAP_A_ID) return { id: SNAP_A_ID, studentId: STUDENT_A_ID };
      if (where?.id === SNAP_B_ID) return { id: SNAP_B_ID, studentId: STUDENT_B_ID };
      return null;
    });
    patch(prisma.placementReadinessSnapshot, 'delete', async ({ where }: any) => ({ id: where.id, studentId: STUDENT_A_ID, readinessScore: 80 }));
    patch(prisma.certificateVerificationLog, 'findMany', async () => []);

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

  it('1. PPO offer write ops: allows same-institute admin and denies cross-institute & unauthorized roles', async () => {
    const adminA = { id: ADMIN_A_ID, role: 'admin', instituteId: INST_A_ID };
    const tpoA = { id: TPO_A_ID, role: 'tpo', instituteId: INST_A_ID };
    const facultyA = { id: FACULTY_A_ID, role: 'faculty', instituteId: INST_A_ID };

    // Same-institute create/update/approve/delete allowed
    await ppoOfferService.createPPOOffer(
      { assignmentId: ASSIGN_A_ID, positionTitle: 'SWE', salaryPackage: '10 LPA', joiningDate: '2027-06-01' },
      adminA
    );
    await ppoOfferService.updatePPOOffer(PPO_A_ID, { adminApprovalStatus: 'approved' }, adminA);
    await ppoOfferService.deletePPOOffer(PPO_A_ID, adminA);

    // Cross-institute denied (403)
    await assert.rejects(
      () => ppoOfferService.createPPOOffer(
        { assignmentId: ASSIGN_B_ID, positionTitle: 'SWE', salaryPackage: '10 LPA', joiningDate: '2027-06-01' },
        adminA
      ),
      (e: any) => e?.statusCode === 403
    );
    await assert.rejects(
      () => ppoOfferService.updatePPOOffer(PPO_B_ID, { adminApprovalStatus: 'approved' }, adminA),
      (e: any) => e?.statusCode === 403
    );
    await assert.rejects(() => ppoOfferService.deletePPOOffer(PPO_B_ID, adminA), (e: any) => e?.statusCode === 403);

    // Non-company/non-admin roles (tpo, faculty) denied (403) on update/approve
    await assert.rejects(() => ppoOfferService.updatePPOOffer(PPO_A_ID, { positionTitle: 'Hacked' }, tpoA), (e: any) => e?.statusCode === 403);
    await assert.rejects(() => ppoOfferService.updatePPOOffer(PPO_A_ID, { positionTitle: 'Hacked' }, facultyA), (e: any) => e?.statusCode === 403);
  });

  it('2. Certificate write & log ops: allows same-institute admin and denies cross-institute & unauthorized roles', async () => {
    const adminA = { id: ADMIN_A_ID, role: 'admin', instituteId: INST_A_ID };
    const facultyA = { id: FACULTY_A_ID, role: 'faculty', instituteId: INST_A_ID };

    // Same-institute issue/update/revoke/logs allowed
    await certificateService.issueCertificate(
      { assignmentId: ASSIGN_A_ID, signatoryName: 'Dr. A', signatoryTitle: 'Director' },
      adminA
    );
    await certificateService.updateCertificate(CERT_A_ID, { signatoryName: 'Dr. A2' }, adminA);
    await certificateService.revokeCertificate(CERT_A_ID, { revocationReason: 'Correction' }, adminA);
    await certificateService.listCertificateVerificationLogs(CERT_A_ID, adminA);

    // Cross-institute denied (403)
    await assert.rejects(
      () => certificateService.issueCertificate(
        { assignmentId: ASSIGN_B_ID, signatoryName: 'Dr. A', signatoryTitle: 'Director' },
        adminA
      ),
      (e: any) => e?.statusCode === 403
    );
    await assert.rejects(() => certificateService.updateCertificate(CERT_B_ID, { signatoryName: 'X' }, adminA), (e: any) => e?.statusCode === 403);
    await assert.rejects(() => certificateService.revokeCertificate(CERT_B_ID, { revocationReason: 'X' }, adminA), (e: any) => e?.statusCode === 403);
    await assert.rejects(() => certificateService.listCertificateVerificationLogs(CERT_B_ID, adminA), (e: any) => e?.statusCode === 403);

    // Unauthorized role denied
    await assert.rejects(() => certificateService.updateCertificate(CERT_A_ID, { signatoryName: 'X' }, facultyA), (e: any) => e?.statusCode === 403);
  });

  it('3. Placement Readiness delete enforces same-institute admin ownership', async () => {
    const adminA = { id: ADMIN_A_ID, role: 'admin', instituteId: INST_A_ID };
    await placementReadinessService.deletePlacementReadiness(SNAP_A_ID, adminA);
    await assert.rejects(() => placementReadinessService.deletePlacementReadiness(SNAP_B_ID, adminA), (e: any) => e?.statusCode === 403);
  });

  it('4. Upload security: private files protected, path traversal rejected, avatars remain publicly reachable', async () => {
    const adminACookie = makeCookie(ADMIN_A_ID, 'admin.a@t.local', AppRole.admin);
    const fileB = `${STUDENT_B_ID}_999999_resume.pdf`;

    assert.equal((await fetch(`${baseUrl}/uploads/resumes/${fileB}`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/uploads/resumes/${fileB}`, { headers: { Cookie: adminACookie } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/uploads/resumes/..%2F..%2Fpackage.json`, { headers: { Cookie: adminACookie } })).status, 400);
    // Intentionally public avatar route returns 404 (not 401/403) when unauthenticated and file does not exist
    assert.equal((await fetch(`${baseUrl}/uploads/avatars/nonexistent.png`)).status, 404);
  });
});
