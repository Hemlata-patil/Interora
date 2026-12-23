import dotenv from 'dotenv';
import path from 'path';
import readline from 'readline';
import bcrypt from 'bcryptjs';
import { AccountStatus, AppRole, Prisma, PrismaClient } from '@prisma/client';

// Load backend/.env when run as an operator CLI (does not require HTTP/Groq env vars)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const BCRYPT_ROUNDS = 12;
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_UTF8_BYTES = 72;
const MIN_SUPER_ADMIN_JWT_SECRET_LENGTH = 64;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface CliFlags {
  rotatePassword: boolean;
  confirmEmail: string | null;
  allowAdditional: boolean;
  dryRun: boolean;
}

export interface ProvisionOptions {
  email?: string;
  password?: string;
  fullName?: string;
  allowAdditionalEnv?: string;
  superAdminJwtSecret?: string;
  regularJwtSecret?: string;
  flags: CliFlags;
}

export interface ProvisionResult {
  mode: 'initial' | 'additional' | 'password_rotation';
  dryRun: boolean;
  profileId: string | null;
  email: string;
  role: 'super_admin';
  tokenVersion: number;
}

export interface MaskedDatabaseTarget {
  host: string;
  port: string;
  database: string;
  schema: string;
}

/**
 * Extracts non-sensitive connection metadata (never credentials or query tokens)
 * so operators can verify the target database before writing.
 */
export function describeDatabaseTarget(rawDatabaseUrl: string): MaskedDatabaseTarget {
  try {
    const parsed = new URL(rawDatabaseUrl);
    return {
      host: parsed.hostname || 'unknown',
      port: parsed.port || '5432',
      database: parsed.pathname.replace(/^\//, '') || 'unknown',
      schema: parsed.searchParams.get('schema') || 'public',
    };
  } catch {
    throw new Error('DATABASE_URL is invalid and cannot be parsed.');
  }
}

/**
 * Parses CLI arguments for create-super-admin.
 * Supports:
 *   --confirm-email=<email> (or --confirm-email <email>)  [REQUIRED for create & rotate]
 *   --rotate-password
 *   --allow-additional
 *   --dry-run
 */
export function parseCliFlags(argv: string[]): CliFlags {
  let rotatePassword = false;
  let confirmEmail: string | null = null;
  let allowAdditional = false;
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--rotate-password') {
      rotatePassword = true;
    } else if (arg === '--allow-additional') {
      allowAdditional = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--confirm-email=')) {
      confirmEmail = arg.slice('--confirm-email='.length).trim().toLowerCase() || null;
    } else if (arg === '--confirm-email' && i + 1 < argv.length) {
      confirmEmail = argv[++i].trim().toLowerCase() || null;
    }
  }

  return {
    rotatePassword,
    confirmEmail,
    allowAdditional,
    dryRun,
  };
}

/**
 * Validates operator-supplied Super Admin password strength without logging it.
 */
export function validateSuperAdminPassword(password: string): void {
  if (!password || password.trim().length === 0) {
    throw new Error(
      'SUPER_ADMIN_PASSWORD environment variable is required and cannot be blank or whitespace-only.'
    );
  }

  if (password !== password.trim()) {
    throw new Error('SUPER_ADMIN_PASSWORD must not contain leading or trailing whitespace.');
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `SUPER_ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters.`
    );
  }

  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_UTF8_BYTES) {
    throw new Error(
      `SUPER_ADMIN_PASSWORD must not exceed ${MAX_PASSWORD_UTF8_BYTES} UTF-8 bytes for bcrypt.`
    );
  }

  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password)) {
    throw new Error(
      'SUPER_ADMIN_PASSWORD must contain both uppercase and lowercase letters.'
    );
  }

  if (!/[0-9]/.test(password)) {
    throw new Error('SUPER_ADMIN_PASSWORD must contain at least one number.');
  }

  if (!/[^A-Za-z0-9\s]/.test(password)) {
    throw new Error('SUPER_ADMIN_PASSWORD must contain at least one special character.');
  }
}

/**
 * Verifies SUPER_ADMIN_JWT_SECRET readiness before creating a Super Admin account.
 * Never logs or echoes secret values.
 */
export function validateSuperAdminJwtSecretForProvisioning(
  superAdminJwtSecret?: string,
  regularJwtSecret?: string
): void {
  const secret = (superAdminJwtSecret ?? '').trim();
  if (!secret) {
    throw new Error(
      'SUPER_ADMIN_JWT_SECRET must be configured before provisioning a Super Admin account.'
    );
  }

  if (secret.length < MIN_SUPER_ADMIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `SUPER_ADMIN_JWT_SECRET must be at least ${MIN_SUPER_ADMIN_JWT_SECRET_LENGTH} characters.`
    );
  }

  if (regularJwtSecret && superAdminJwtSecret === regularJwtSecret) {
    throw new Error('SUPER_ADMIN_JWT_SECRET must be distinct from JWT_SECRET.');
  }
}

/**
 * Core Super Admin CLI provisioning & password rotation logic.
 * Exported separately from CLI entrypoint so it can be unit-tested deterministically.
 *
 * Guarantees:
 *   - Never prints passwords, password hashes, or JWT secrets
 *   - Requires --confirm-email=<exact email> for EVERY creation and rotation
 *   - Requires valid SUPER_ADMIN_JWT_SECRET (>= 64 chars, distinct from JWT_SECRET)
 *   - Enforces strong password complexity + 12–72 UTF-8 byte boundary
 *   - Supports --dry-run (validates and checks DB state without writing)
 *   - Never promotes an existing non-super_admin account
 *   - Requires both --allow-additional and ALLOW_ADDITIONAL_SUPER_ADMIN=true for >1 Super Admin
 *   - Writes profile + AuditLog atomically with actorId: null, actorRole: 'system_cli'
 */
export async function provisionSuperAdmin(
  db: PrismaClient,
  options: ProvisionOptions
): Promise<ProvisionResult> {
  const email = (options.email ?? '').trim().toLowerCase();
  const password = options.password ?? '';
  const fullName = (options.fullName ?? '').trim() || 'Platform Super Admin';
  const { flags } = options;

  if (!email || !EMAIL_REGEX.test(email)) {
    throw new Error('SUPER_ADMIN_EMAIL environment variable must be a valid email address.');
  }

  if (!flags.confirmEmail || flags.confirmEmail !== email) {
    throw new Error(
      'Explicit confirmation required: pass --confirm-email=<exact email> matching SUPER_ADMIN_EMAIL.'
    );
  }

  validateSuperAdminPassword(password);

  const superAdminJwtSecret =
    options.superAdminJwtSecret !== undefined
      ? options.superAdminJwtSecret
      : process.env.SUPER_ADMIN_JWT_SECRET;
  const regularJwtSecret =
    options.regularJwtSecret !== undefined ? options.regularJwtSecret : process.env.JWT_SECRET;
  validateSuperAdminJwtSecretForProvisioning(superAdminJwtSecret, regularJwtSecret);

  const existing = await db.profile.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      role: true,
      accountStatus: true,
      tokenVersion: true,
    },
  });

  // Never automatically promote an existing regular/admin/tpo user
  if (existing && existing.role !== AppRole.super_admin) {
    throw new Error(
      `Refusing to provision: "${email}" already belongs to an existing '${existing.role}' account. Automatic promotion is prohibited.`
    );
  }

  // Rotation path for an existing super_admin account
  if (existing) {
    if (!flags.rotatePassword) {
      throw new Error(
        `Super Admin account "${email}" already exists. Re-run with --rotate-password and --confirm-email=${email} to rotate credentials.`
      );
    }

    if (flags.dryRun) {
      return {
        mode: 'password_rotation',
        dryRun: true,
        profileId: existing.id,
        email: existing.email,
        role: 'super_admin',
        tokenVersion: existing.tokenVersion + 1,
      };
    }

    const newPasswordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const updated = await db.$transaction(async (tx) => {
      const profile = await tx.profile.update({
        where: { id: existing.id },
        data: {
          passwordHash: newPasswordHash,
          tokenVersion: { increment: 1 },
        },
        select: {
          id: true,
          email: true,
          role: true,
          tokenVersion: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: null,
          actorRole: 'system_cli',
          action: 'SUPER_ADMIN_PASSWORD_ROTATED',
          entityType: 'profile',
          entityId: profile.id,
          details: {
            source: 'cli',
            mode: 'password_rotation',
            targetEmail: profile.email,
            tokenVersion: profile.tokenVersion,
          } as Prisma.InputJsonValue,
          ipAddress: null,
        },
      });

      return profile;
    });

    return {
      mode: 'password_rotation',
      dryRun: false,
      profileId: updated.id,
      email: updated.email,
      role: 'super_admin',
      tokenVersion: updated.tokenVersion,
    };
  }

  // New Super Admin creation path
  if (flags.rotatePassword) {
    throw new Error(
      `Cannot rotate password: no Super Admin account exists for "${email}".`
    );
  }

  const existingSuperAdminCount = await db.profile.count({
    where: { role: AppRole.super_admin },
  });

  if (existingSuperAdminCount > 0) {
    const envAuthorized = (options.allowAdditionalEnv ?? '').trim().toLowerCase() === 'true';
    if (!flags.allowAdditional || !envAuthorized) {
      throw new Error(
        'A Super Admin account already exists. Creating an additional Super Admin requires both --allow-additional and ALLOW_ADDITIONAL_SUPER_ADMIN=true.'
      );
    }
  }

  const mode: 'initial' | 'additional' = existingSuperAdminCount > 0 ? 'additional' : 'initial';

  if (flags.dryRun) {
    return {
      mode,
      dryRun: true,
      profileId: null,
      email,
      role: 'super_admin',
      tokenVersion: 0,
    };
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const created = await db.$transaction(async (tx) => {
    const profile = await tx.profile.create({
      data: {
        email,
        fullName,
        role: AppRole.super_admin,
        accountStatus: AccountStatus.active,
        passwordHash,
        tokenVersion: 0,
      },
      select: {
        id: true,
        email: true,
        role: true,
        tokenVersion: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: null,
        actorRole: 'system_cli',
        action: 'SUPER_ADMIN_PROVISIONED',
        entityType: 'profile',
        entityId: profile.id,
        details: {
          source: 'cli',
          mode,
          targetEmail: profile.email,
        } as Prisma.InputJsonValue,
        ipAddress: null,
      },
    });

    return profile;
  });

  return {
    mode,
    dryRun: false,
    profileId: created.id,
    email: created.email,
    role: 'super_admin',
    tokenVersion: created.tokenVersion,
  };
}

async function promptLine(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

async function promptHiddenPassword(label: string): Promise<string> {
  return new Promise((resolve, reject) => {
    process.stdout.write(label);
    const stdin = process.stdin;
    const wasRaw = Boolean(stdin.isRaw);
    if (stdin.isTTY && typeof stdin.setRawMode === 'function') {
      stdin.setRawMode(true);
    }
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const cleanup = () => {
      stdin.removeListener('data', onData);
      if (stdin.isTTY && typeof stdin.setRawMode === 'function') {
        stdin.setRawMode(wasRaw);
      }
      stdin.pause();
    };

    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          cleanup();
          process.stdout.write('\n');
          reject(new Error('Cancelled by user.'));
          return;
        }
        if (ch === '\r' || ch === '\n') {
          cleanup();
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0008' || ch === '\u007f') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
          continue;
        }
        if (ch >= ' ') {
          value += ch;
          process.stdout.write('*');
        }
      }
    };

    stdin.on('data', onData);
  });
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.error('[create-super-admin] Error: DATABASE_URL is not configured.');
    process.exitCode = 1;
    return;
  }

  const target = describeDatabaseTarget(process.env.DATABASE_URL);
  console.log(
    `[create-super-admin] Target DB: host=${target.host} port=${target.port} database=${target.database} schema=${target.schema}`
  );

  const prisma = new PrismaClient();
  try {
    const flags = parseCliFlags(process.argv.slice(2));
    let email = process.env.SUPER_ADMIN_EMAIL;
    let password = process.env.SUPER_ADMIN_PASSWORD;
    let fullName = process.env.SUPER_ADMIN_NAME;

    if ((!email || !password) && process.stdin.isTTY) {
      if (!email) {
        email = (await promptLine('Super Admin Email: ')).trim().toLowerCase();
      }
      if (!flags.confirmEmail) {
        const confirmed = (await promptLine('Confirm Super Admin Email: ')).trim().toLowerCase();
        flags.confirmEmail = confirmed || null;
      }
      if (!fullName && !flags.rotatePassword) {
        const enteredName = (
          await promptLine('Full Name (press Enter for "Platform Super Admin"): ')
        ).trim();
        if (enteredName) {
          fullName = enteredName;
        }
      }
      if (!password) {
        password = await promptHiddenPassword(
          'Super Admin Password (12-72 bytes, upper/lower/number/special): '
        );
      }
    }

    const result = await provisionSuperAdmin(prisma, {
      email,
      password,
      fullName,
      allowAdditionalEnv: process.env.ALLOW_ADDITIONAL_SUPER_ADMIN,
      superAdminJwtSecret: process.env.SUPER_ADMIN_JWT_SECRET,
      regularJwtSecret: process.env.JWT_SECRET,
      flags,
    });

    if (result.dryRun) {
      console.log(
        `[create-super-admin] Dry-run passed (${result.mode}): email=${result.email} profileId=${result.profileId ?? 'new'} tokenVersion=${result.tokenVersion} (no database writes performed)`
      );
    } else {
      console.log(
        `[create-super-admin] Success (${result.mode}): email=${result.email} id=${result.profileId} tokenVersion=${result.tokenVersion}`
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected provisioning failure.';
    console.error(`[create-super-admin] Failed: ${message}`);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main();
}
