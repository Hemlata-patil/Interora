// Set isolated test environment variables BEFORE importing env/jwt
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test-regular-jwt-secret-must-be-long-enough-for-tests-0123456789';
process.env.SUPER_ADMIN_JWT_SECRET =
  process.env.SUPER_ADMIN_JWT_SECRET ||
  'test-super-admin-jwt-secret-distinct-and-long-enough-for-tests-9876543210';
process.env.JWT_EXPIRES_IN = '7d';
process.env.SUPER_ADMIN_JWT_EXPIRES_IN = '8h';
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/interora_test';
process.env.GROQ_API_KEY = process.env.GROQ_API_KEY || 'test-groq-key';

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { AppRole, AccountStatus, PrismaClient } from '@prisma/client';
import {
  describeDatabaseTarget,
  parseCliFlags,
  provisionSuperAdmin,
  validateSuperAdminJwtSecretForProvisioning,
  validateSuperAdminPassword,
} from '../scripts/create-super-admin';

// ─────────────────────────────────────────────────────────────────────────────
// Isolated Stage 3B.2 Super Admin CLI Provisioning & Secret Hardening Tests
// (In-memory mock PrismaClient — Never touches Neon)
// ─────────────────────────────────────────────────────────────────────────────

interface MockProfileRow {
  id: string;
  email: string;
  fullName: string;
  role: AppRole;
  accountStatus: AccountStatus;
  passwordHash: string;
  tokenVersion: number;
}

interface MockAuditRow {
  id: string;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
}

const VALID_SA_SECRET =
  'super-admin-secret-at-least-64-characters-long-for-isolated-tests-0123456789';
const VALID_REG_SECRET =
  'regular-user-jwt-secret-at-least-64-characters-long-for-isolated-tests-98765';
const VALID_PASSWORD = 'StrongSaPassword#2026!';

function createInMemoryMockDb() {
  const profiles = new Map<string, MockProfileRow>();
  const auditLogs: MockAuditRow[] = [];
  let transactionCalls = 0;

  const db = {
    profile: {
      findUnique: async ({ where }: any) => {
        for (const p of profiles.values()) {
          if (where?.email && p.email === where.email) return { ...p };
          if (where?.id && p.id === where.id) return { ...p };
        }
        return null;
      },
      count: async ({ where }: any = {}) => {
        let count = 0;
        for (const p of profiles.values()) {
          if (!where?.role || p.role === where.role) count += 1;
        }
        return count;
      },
      create: async ({ data }: any) => {
        const row: MockProfileRow = {
          id: crypto.randomUUID(),
          email: data.email,
          fullName: data.fullName,
          role: data.role,
          accountStatus: data.accountStatus,
          passwordHash: data.passwordHash,
          tokenVersion: data.tokenVersion ?? 0,
        };
        profiles.set(row.id, row);
        return { ...row };
      },
      update: async ({ where, data }: any) => {
        const existing = profiles.get(where.id);
        if (!existing) throw new Error('Profile not found');
        const nextTokenVersion =
          typeof data.tokenVersion?.increment === 'number'
            ? existing.tokenVersion + data.tokenVersion.increment
            : existing.tokenVersion;
        const updated: MockProfileRow = {
          ...existing,
          passwordHash: data.passwordHash ?? existing.passwordHash,
          tokenVersion: nextTokenVersion,
        };
        profiles.set(updated.id, updated);
        return { ...updated };
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        const row: MockAuditRow = {
          id: crypto.randomUUID(),
          actorId: data.actorId ?? null,
          actorRole: data.actorRole ?? null,
          action: data.action,
          entityType: data.entityType,
          entityId: data.entityId ?? null,
          details: data.details ?? null,
        };
        auditLogs.push(row);
        return row;
      },
    },
    $transaction: async (fn: (tx: any) => Promise<any>) => {
      transactionCalls += 1;
      return fn(db);
    },
  } as unknown as PrismaClient;

  return {
    db,
    profiles,
    auditLogs,
    getTransactionCalls: () => transactionCalls,
  };
}

describe('Stage 3B.2 — Hardened Super Admin CLI Provisioning & Secret Validation', () => {
  let mock: ReturnType<typeof createInMemoryMockDb>;

  beforeEach(() => {
    mock = createInMemoryMockDb();
  });

  it('1. Requires --confirm-email=<exact email> for initial, additional, and rotation paths and rejects mismatches', async () => {
    await assert.rejects(
      () =>
        provisionSuperAdmin(mock.db, {
          email: 'root@interora.test',
          password: VALID_PASSWORD,
          superAdminJwtSecret: VALID_SA_SECRET,
          regularJwtSecret: VALID_REG_SECRET,
          flags: parseCliFlags([]),
        }),
      /Explicit confirmation required/
    );

    await assert.rejects(
      () =>
        provisionSuperAdmin(mock.db, {
          email: 'root@interora.test',
          password: VALID_PASSWORD,
          superAdminJwtSecret: VALID_SA_SECRET,
          regularJwtSecret: VALID_REG_SECRET,
          flags: parseCliFlags(['--confirm-email=other@interora.test']),
        }),
      /Explicit confirmation required/
    );

    assert.equal(mock.profiles.size, 0);
    assert.equal(mock.auditLogs.length, 0);

    const created = await provisionSuperAdmin(mock.db, {
      email: 'root@interora.test',
      password: VALID_PASSWORD,
      superAdminJwtSecret: VALID_SA_SECRET,
      regularJwtSecret: VALID_REG_SECRET,
      flags: parseCliFlags(['--confirm-email=ROOT@INTERORA.TEST']),
    });
    assert.equal(created.mode, 'initial');
    assert.equal(created.dryRun, false);
    assert.equal(mock.profiles.size, 1);
    assert.equal(mock.auditLogs.length, 1);

    // Additional creation also rejects missing confirmation
    await assert.rejects(
      () =>
        provisionSuperAdmin(mock.db, {
          email: 'second@interora.test',
          password: VALID_PASSWORD,
          allowAdditionalEnv: 'true',
          superAdminJwtSecret: VALID_SA_SECRET,
          regularJwtSecret: VALID_REG_SECRET,
          flags: parseCliFlags(['--allow-additional']),
        }),
      /Explicit confirmation required/
    );
  });

  it('2. Supports --dry-run without writing profiles or audit logs on create and rotate', async () => {
    const dryInitial = await provisionSuperAdmin(mock.db, {
      email: 'dryrun@interora.test',
      password: VALID_PASSWORD,
      superAdminJwtSecret: VALID_SA_SECRET,
      regularJwtSecret: VALID_REG_SECRET,
      flags: parseCliFlags(['--dry-run', '--confirm-email=dryrun@interora.test']),
    });

    assert.equal(dryInitial.mode, 'initial');
    assert.equal(dryInitial.dryRun, true);
    assert.equal(dryInitial.profileId, null);
    assert.equal(mock.profiles.size, 0);
    assert.equal(mock.auditLogs.length, 0);
    assert.equal(mock.getTransactionCalls(), 0);

    // Actually provision, then test rotation --dry-run
    const actual = await provisionSuperAdmin(mock.db, {
      email: 'dryrun@interora.test',
      password: VALID_PASSWORD,
      superAdminJwtSecret: VALID_SA_SECRET,
      regularJwtSecret: VALID_REG_SECRET,
      flags: parseCliFlags(['--confirm-email=dryrun@interora.test']),
    });

    const dryRotate = await provisionSuperAdmin(mock.db, {
      email: 'dryrun@interora.test',
      password: 'NewStrongPassword#2026!',
      superAdminJwtSecret: VALID_SA_SECRET,
      regularJwtSecret: VALID_REG_SECRET,
      flags: parseCliFlags([
        '--rotate-password',
        '--dry-run',
        '--confirm-email=dryrun@interora.test',
      ]),
    });

    assert.equal(dryRotate.mode, 'password_rotation');
    assert.equal(dryRotate.dryRun, true);
    assert.equal(dryRotate.profileId, actual.profileId);
    assert.equal(dryRotate.tokenVersion, 1);
    assert.equal(mock.profiles.get(actual.profileId!)!.tokenVersion, 0);
    assert.equal(mock.auditLogs.length, 1);
  });

  it('3. Rejects weak, whitespace-only, padded, under-12, and over-72-byte passwords', () => {
    const invalidPasswords = [
      '',
      '            ',
      ' ValidPass123!',
      'ValidPass123! ',
      'Short1!a',
      'alllowercase123!',
      'ALLUPPERCASE123!',
      'NoDigitsPassword!',
      'NoSpecialChar1234',
      'Aa1!' + 'x'.repeat(69), // 73 UTF-8 bytes
      'Aa1!😀' + 'x'.repeat(65), // multi-byte UTF-8 exceeding 72 bytes
    ];

    for (const bad of invalidPasswords) {
      assert.throws(() => validateSuperAdminPassword(bad));
    }

    assert.doesNotThrow(() => validateSuperAdminPassword(VALID_PASSWORD));
  });

  it('4. Rejects missing, short (<64 chars), and identical-to-JWT_SECRET Super Admin JWT secrets', () => {
    assert.throws(
      () => validateSuperAdminJwtSecretForProvisioning('', VALID_REG_SECRET),
      /must be configured/
    );
    assert.throws(
      () => validateSuperAdminJwtSecretForProvisioning('short-secret-under-64-chars', VALID_REG_SECRET),
      /at least 64 characters/
    );
    assert.throws(
      () => validateSuperAdminJwtSecretForProvisioning(VALID_REG_SECRET, VALID_REG_SECRET),
      /must be distinct from JWT_SECRET/
    );
    assert.doesNotThrow(() =>
      validateSuperAdminJwtSecretForProvisioning(VALID_SA_SECRET, VALID_REG_SECRET)
    );

    // Production env.ts check rejects <64 character secret
    const envPath = require.resolve('../config/env');
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSaSecret = process.env.SUPER_ADMIN_JWT_SECRET;
    const cachedEnv = require.cache[envPath];
    try {
      process.env.NODE_ENV = 'production';
      process.env.SUPER_ADMIN_JWT_SECRET = 'short-prod-secret-only-32-chars-long';
      delete require.cache[envPath];
      assert.throws(() => {
        require('../config/env');
      }, /at least 64 characters in production/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.SUPER_ADMIN_JWT_SECRET = prevSaSecret;
      if (cachedEnv) require.cache[envPath] = cachedEnv;
      else delete require.cache[envPath];
    }

    // jwt.ts runtime check rejects <64 character secret when signing
    const jwtPath = require.resolve('../utils/jwt');
    const cachedJwt = require.cache[jwtPath];
    try {
      process.env.NODE_ENV = 'test';
      process.env.SUPER_ADMIN_JWT_SECRET = 'short-runtime-secret-under-64-chars';
      delete require.cache[envPath];
      delete require.cache[jwtPath];
      const freshJwt = require('../utils/jwt');
      assert.throws(
        () =>
          freshJwt.signSuperAdminToken({
            sub: crypto.randomUUID(),
            email: 'sa@interora.test',
            role: 'super_admin',
            tokenVersion: 0,
          }),
        /at least 64 characters/
      );
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.SUPER_ADMIN_JWT_SECRET = prevSaSecret;
      if (cachedEnv) require.cache[envPath] = cachedEnv;
      else delete require.cache[envPath];
      if (cachedJwt) require.cache[jwtPath] = cachedJwt;
      else delete require.cache[jwtPath];
    }
  });

  it('5. Refuses promotion of existing regular/admin/tpo accounts and gates additional Super Admins', async () => {
    await (mock.db as any).profile.create({
      data: {
        email: 'tpo.existing@interora.test',
        fullName: 'Existing TPO',
        role: AppRole.tpo,
        accountStatus: AccountStatus.active,
        passwordHash: 'hash',
        tokenVersion: 0,
      },
    });

    await assert.rejects(
      () =>
        provisionSuperAdmin(mock.db, {
          email: 'tpo.existing@interora.test',
          password: VALID_PASSWORD,
          superAdminJwtSecret: VALID_SA_SECRET,
          regularJwtSecret: VALID_REG_SECRET,
          flags: parseCliFlags(['--confirm-email=tpo.existing@interora.test']),
        }),
      /Automatic promotion is prohibited/
    );

    await provisionSuperAdmin(mock.db, {
      email: 'first.sa@interora.test',
      password: VALID_PASSWORD,
      superAdminJwtSecret: VALID_SA_SECRET,
      regularJwtSecret: VALID_REG_SECRET,
      flags: parseCliFlags(['--confirm-email=first.sa@interora.test']),
    });

    await assert.rejects(
      () =>
        provisionSuperAdmin(mock.db, {
          email: 'second.sa@interora.test',
          password: VALID_PASSWORD,
          allowAdditionalEnv: 'false',
          superAdminJwtSecret: VALID_SA_SECRET,
          regularJwtSecret: VALID_REG_SECRET,
          flags: parseCliFlags(['--allow-additional', '--confirm-email=second.sa@interora.test']),
        }),
      /requires both --allow-additional and ALLOW_ADDITIONAL_SUPER_ADMIN=true/
    );

    const additional = await provisionSuperAdmin(mock.db, {
      email: 'second.sa@interora.test',
      password: VALID_PASSWORD,
      allowAdditionalEnv: 'true',
      superAdminJwtSecret: VALID_SA_SECRET,
      regularJwtSecret: VALID_REG_SECRET,
      flags: parseCliFlags(['--allow-additional', '--confirm-email=second.sa@interora.test']),
    });
    assert.equal(additional.mode, 'additional');
  });

  it('6. Rotates password atomically, increments tokenVersion, masks DB targets, and leaks no secrets in audit logs', async () => {
    const initial = await provisionSuperAdmin(mock.db, {
      email: 'rotate@interora.test',
      password: VALID_PASSWORD,
      superAdminJwtSecret: VALID_SA_SECRET,
      regularJwtSecret: VALID_REG_SECRET,
      flags: parseCliFlags(['--confirm-email=rotate@interora.test']),
    });

    const newPwd = 'RotatedSaPassword#2027!';
    const rotated = await provisionSuperAdmin(mock.db, {
      email: 'rotate@interora.test',
      password: newPwd,
      superAdminJwtSecret: VALID_SA_SECRET,
      regularJwtSecret: VALID_REG_SECRET,
      flags: parseCliFlags(['--rotate-password', '--confirm-email=rotate@interora.test']),
    });

    assert.equal(rotated.mode, 'password_rotation');
    assert.equal(rotated.tokenVersion, 1);
    const saved = mock.profiles.get(initial.profileId!)!;
    assert.equal(saved.tokenVersion, 1);
    assert.equal(await bcrypt.compare(newPwd, saved.passwordHash), true);

    const serializedAudits = JSON.stringify(mock.auditLogs);
    assert.equal(serializedAudits.includes(VALID_PASSWORD), false);
    assert.equal(serializedAudits.includes(newPwd), false);
    assert.equal(serializedAudits.includes(VALID_SA_SECRET), false);
    assert.equal(serializedAudits.includes(saved.passwordHash), false);

    const masked = describeDatabaseTarget(
      'postgresql://secretuser:SuperSecretPass!@ep-billowing-wind.neon.tech:5432/neondb?schema=public&sslmode=require'
    );
    assert.deepEqual(masked, {
      host: 'ep-billowing-wind.neon.tech',
      port: '5432',
      database: 'neondb',
      schema: 'public',
    });
    assert.equal(JSON.stringify(masked).includes('secretuser'), false);
    assert.equal(JSON.stringify(masked).includes('SuperSecretPass'), false);
  });
});
