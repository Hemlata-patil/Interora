import bcrypt from 'bcryptjs';
import { AppRole, AccountStatus, CompanyStatus, Prisma } from '@prisma/client';
import prisma, { withDbRetry, isDatabaseConnectionError } from './prisma.service';
import { signToken } from '../utils/jwt';
import { createAuditLog } from './auditLog.service';
import { shouldLogThrottledSecurityEvent } from '../middleware/rateLimit.middleware';
import { AppError } from '../middleware/errorHandler';
import type { UserRole } from '../types';
import type { UpdateProfileInput } from '../validators/auth.validators';

// ─────────────────────────────────────────────────────────────────────────────
// Auth service — business logic for registration, login, and session management.
//
// Rules (mirroring the Supabase handle_new_user() trigger):
//   - 'student' accounts are created immediately ACTIVE.
//   - 'company' accounts are created as PENDING, awaiting admin approval.
//   - Faculty / admin accounts are NOT self-registerable via this service.
//
// Security rules:
//   - Passwords are hashed with bcrypt (12 rounds).
//   - passwordHash is NEVER returned in any public response.
//   - Generic error messages are used for auth failures to prevent enumeration.
// ─────────────────────────────────────────────────────────────────────────────

const BCRYPT_ROUNDS = 12;

// ── Public types ──────────────────────────────────────────────────────────────

/** Safe user object — never includes passwordHash. */
export interface SafeUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  accountStatus: string;
  phone?: string | null;
  avatarUrl?: string | null;
  designation?: string | null;
  qualification?: string | null;
  instituteId?: string | null;
  createdAt: Date;
  updatedAt: Date;
  companyProfile?: {
    id?: string;
    companyName: string;
    approvalStatus: string;
    verified: boolean;
    industryDomain?: string;
    contactPerson?: string;
    officialEmail?: string;
    phone?: string;
    website?: string | null;
    companyAddress?: string | null;
    geoLat?: number | null;
    geoLng?: number | null;
    geoFenceRadiusM?: number;
    approvedAt?: Date | null;
    rejectionReason?: string | null;
  } | null;
  studentProfile?: {
    studentId: string;
    departmentId: string;
    department?: {
      id: string;
      name: string;
      code: string;
    } | null;
    course: string;
    batchYear: string;
    batchDivision: string;
    currentSemester: string;
    cgpa: string | null;
    skills: string[];
    resumeUrl: string | null;
  } | null;
  facultyProfile?: {
    facultyId: string;
    designation: string;
    cabinLocation?: string | null;
    officePhone?: string | null;
    department?: {
      id: string;
      name: string;
      code: string;
    } | null;
  } | null;
  departmentName?: string | null;
}

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  role?: 'student' | 'company';
  instituteId?: string;
  departmentId?: string;
  departmentCode?: string;
  phone?: string | null;
  studentId?: string;
  course?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface AuthResult {
  user: SafeUser;
  token: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Strips passwordHash and returns only safe public fields. */
function toSafeUser(profile: {
  id: string;
  email: string;
  fullName: string;
  role: AppRole;
  accountStatus: AccountStatus;
  instituteId?: string | null;
  createdAt: Date;
  updatedAt: Date;
  companyProfile?: {
    companyName: string;
    approvalStatus: string;
    verified: boolean;
  } | null;
}): SafeUser {
  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.fullName,
    role: profile.role as UserRole,
    accountStatus: profile.accountStatus,
    instituteId: profile.instituteId ?? null,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
    companyProfile: profile.companyProfile ?? null,
  };
}

// ── Register ──────────────────────────────────────────────────────────────────

/**
 * Registers a new user, hashes their password, and returns a signed JWT.
 *
 * Creates:
 *   - Profile row (all roles)
 *   - StudentProfile row  (when role = 'student')
 *   - CompanyProfile row  (when role = 'company')
 *
 * Mirrors the logic in the Supabase handle_new_user() trigger so the data
 * model stays consistent when migrating to this backend.
 */
export async function register(payload: RegisterPayload): Promise<AuthResult> {
  const { email, password, fullName, role = 'student' } = payload;

  // 1. Duplicate email check (with auto-retry for Neon compute wake-up)
  let existing;
  try {
    existing = await withDbRetry(() => prisma.profile.findUnique({ where: { email } }));
  } catch (err: any) {
    if (isDatabaseConnectionError(err)) {
      throw new AppError(503, 'Database service is temporarily unavailable. Please try again in a few moments.');
    }
    throw err;
  }
  if (existing) {
    throw new AppError(409, 'An account with this email already exists.');
  }

  // 2. Hash password (never store plaintext)
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  // 3. Determine initial account status (mirrors Supabase trigger)
  const accountStatus: AccountStatus =
    role === 'company' ? AccountStatus.pending : AccountStatus.active;

  // 3b. For student registration, strictly validate explicit active institute + matching department.
  // Never infer institute from department code, never fall back to CSE/first department, and never auto-create.
  let verifiedInstituteId: string | null = null;
  let verifiedDepartmentId: string | null = null;

  if (role === 'student') {
    if (!payload.instituteId) {
      throw new AppError(400, 'Institute selection is required for student registration.');
    }
    if (!payload.departmentId) {
      throw new AppError(400, 'Department selection is required for student registration.');
    }

    const institute = await withDbRetry(() =>
      prisma.institute.findUnique({
        where: { id: payload.instituteId },
        select: { id: true, status: true },
      })
    );
    if (!institute) {
      throw new AppError(404, 'Selected institute was not found.');
    }
    if (institute.status !== 'active') {
      throw new AppError(400, 'Selected institute is not active for registration.');
    }

    const department = await withDbRetry(() =>
      prisma.department.findUnique({
        where: { id: payload.departmentId },
        select: { id: true, instituteId: true },
      })
    );
    if (!department) {
      throw new AppError(404, 'Selected department was not found.');
    }
    if (!department.instituteId || department.instituteId !== institute.id) {
      throw new AppError(400, 'Selected department does not belong to the selected institute.');
    }

    verifiedInstituteId = institute.id;
    verifiedDepartmentId = department.id;
  }

  // 4. Create Profile + extended sub-profile in a single transaction
  const profile = await prisma.$transaction(async (tx) => {
    const newProfile = await tx.profile.create({
      data: {
        email,
        fullName,
        role: role as AppRole,
        accountStatus,
        passwordHash,
        phone: payload.phone || null,
        instituteId: verifiedInstituteId,
      },
    });

    if (role === 'student') {
      // Create StudentProfile with verified institute-scoped department
      await tx.studentProfile.create({
        data: {
          id: newProfile.id,
          studentId: payload.studentId || `STU-${newProfile.id.substring(0, 8).toUpperCase()}`,
          departmentId: verifiedDepartmentId!,
          course: payload.course ?? '',
          batchYear: '2026',
          batchDivision: 'CS1',
          currentSemester: '6th Semester',
          skills: [],
        },
      });
    } else if (role === 'company') {
      // Create CompanyProfile with minimal pending defaults (mirrors trigger)
      // Full company details are filled in by the company after approval.
      await tx.companyProfile.create({
        data: {
          id: newProfile.id,
          companyName: fullName, // placeholder; company updates this in their profile
          contactPerson: fullName,
          officialEmail: email,
          phone: payload.phone ?? 'N/A',
          industryDomain: 'Software & Cloud Services',
          approvalStatus: CompanyStatus.pending,
        },
      });
    }

    return newProfile;
  });

  // 5. Issue JWT
  const token = signToken({
    sub: profile.id,
    email: profile.email,
    role: profile.role as UserRole,
    tokenVersion: profile.tokenVersion,
  });

  return { user: toSafeUser(profile), token };
}

// ── Login ─────────────────────────────────────────────────────────────────────

/**
 * Validates credentials and returns a signed JWT.
 *
 * Uses a generic error message for all auth failures to prevent
 * credential enumeration attacks (timing-safe by design).
 */
export interface LoginContext {
  ipAddress?: string | null;
}

export async function login(
  payload: LoginPayload,
  ctx: LoginContext = {}
): Promise<AuthResult> {
  const { email, password } = payload;

  // Generic error reused for all failure branches — do NOT vary the message
  const AUTH_ERROR = new AppError(401, 'Invalid email or password.');

  // 1. Find profile by email (with auto-retry for Neon compute wake-up)
  let profile;
  try {
    profile = await withDbRetry(() => prisma.profile.findUnique({ where: { email } }));
  } catch (err: any) {
    if (isDatabaseConnectionError(err)) {
      throw new AppError(503, 'Database service is temporarily unavailable. Please try again in a few moments.');
    }
    throw err;
  }
  if (!profile) {
    // Run a dummy bcrypt to maintain consistent response time (timing attack prevention)
    await bcrypt.hash(password, BCRYPT_ROUNDS);
    throw AUTH_ERROR;
  }

  // 2. Check that a password hash exists (new backend users only).
  //    If null, log internally for observability and throw the generic AUTH_ERROR
  //    after a dummy hash to prevent user enumeration and timing attacks.
  if (!profile.passwordHash) {
    console.warn(`[Auth] Login attempted for account without password hash (legacy/unmigrated): ${email}`);
    await bcrypt.hash(password, BCRYPT_ROUNDS);
    throw AUTH_ERROR;
  }

  // 3. Compare password (timing-safe via bcrypt internals)
  const isValid = await bcrypt.compare(password, profile.passwordHash);

  // 4. Reject Super Admin accounts from regular login using generic 401 after bcrypt timing parity.
  //    Audit logging is throttled per IP/profile to prevent write amplification on repeated attempts.
  if (profile.role === AppRole.super_admin) {
    const ipAddress = ctx.ipAddress ?? null;
    const throttleKey = `reg_sa_block:${ipAddress ?? 'unknown'}:${profile.id}`;
    if (shouldLogThrottledSecurityEvent(throttleKey)) {
      try {
        await createAuditLog({
          actorId: null,
          actorRole: null,
          action: 'AUTH_REGULAR_LOGIN_BLOCKED_SUPER_ADMIN',
          entityType: 'profile',
          entityId: profile.id,
          details: {
            authBoundary: 'regular',
            reason: isValid
              ? 'SUPER_ADMIN_REGULAR_LOGIN_REJECTED'
              : 'SUPER_ADMIN_REGULAR_LOGIN_FAILED',
            attemptedEmail: profile.email,
          },
          ipAddress,
        });
      } catch (auditErr) {
        console.error('[Auth] Failed to record regular-login Super Admin block audit log:', auditErr);
      }
    }
    throw AUTH_ERROR;
  }

  if (!isValid) {
    throw AUTH_ERROR;
  }

  // 5. Block inactive accounts AFTER password verification
  //    (avoids revealing account existence via different errors)
  if (profile.accountStatus === AccountStatus.inactive) {
    throw new AppError(401, 'Your account has been deactivated. Please contact support.');
  }

  // 5b. Enforce institute validity for assigned accounts, TPO, and Dean roles
  const instituteRequiredRoles = new Set<AppRole>([
    AppRole.tpo,
    AppRole.tpo_coordinator,
    AppRole.tpo_staff,
    AppRole.tpo_viewer,
    AppRole.dean,
  ]);
  if (instituteRequiredRoles.has(profile.role) && !profile.instituteId) {
    throw new AppError(
      403,
      'Your account is not assigned to an institute. Contact the Super Admin.'
    );
  }
  if (profile.instituteId) {
    const institute = await withDbRetry(() =>
      prisma.institute.findUnique({
        where: { id: profile.instituteId! },
        select: { status: true },
      })
    );
    if (!institute || institute.status !== 'active') {
      throw new AppError(403, 'Your assigned institute is currently inactive.');
    }
  }

  // 6. Issue JWT (pending company accounts get a token but will be blocked by route guards)
  const token = signToken({
    sub: profile.id,
    email: profile.email,
    role: profile.role as UserRole,
    tokenVersion: profile.tokenVersion,
  });

  return { user: toSafeUser(profile), token };
}

// ── Get current user ──────────────────────────────────────────────────────────

/**
 * Loads the full profile for an authenticated user by their ID.
 * Called by GET /api/auth/me after auth middleware has verified the token.
 */
export async function getCurrentUser(userId: string): Promise<SafeUser> {
  let profile;
  try {
    profile = await withDbRetry(() =>
      prisma.profile.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          accountStatus: true,
          phone: true,
          avatarUrl: true,
          designation: true,
          qualification: true,
          instituteId: true,
          createdAt: true,
          updatedAt: true,
          companyProfile: {
            select: {
              id: true,
              companyName: true,
              industryDomain: true,
              contactPerson: true,
              officialEmail: true,
              phone: true,
              website: true,
              companyAddress: true,
              geoLat: true,
              geoLng: true,
              geoFenceRadiusM: true,
              approvalStatus: true,
              verified: true,
              approvedAt: true,
              rejectionReason: true,
            },
          },
          studentProfile: {
            select: {
              studentId: true,
              departmentId: true,
              department: {
                select: {
                  id: true,
                  name: true,
                  code: true,
                },
              },
              course: true,
              batchYear: true,
              batchDivision: true,
              currentSemester: true,
              cgpa: true,
              skills: true,
              resumeUrl: true,
            },
          },
          facultyProfile: {
            select: {
              facultyId: true,
              designation: true,
              cabinLocation: true,
              officePhone: true,
              department: {
                select: {
                  id: true,
                  name: true,
                  code: true,
                },
              },
            },
          },
          headOfDepartments: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
          // passwordHash intentionally NOT selected
        },
      })
    );
  } catch (err: any) {
    if (isDatabaseConnectionError(err)) {
      throw new AppError(503, 'Database service is temporarily unavailable. Please try again in a few moments.');
    }
    throw err;
  }

  if (!profile) {
    throw new AppError(401, 'Authenticated user not found. Please log in again.');
  }

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.fullName,
    role: profile.role as UserRole,
    accountStatus: profile.accountStatus,
    phone: profile.phone ?? null,
    avatarUrl: profile.avatarUrl ?? null,
    designation: profile.designation ?? profile.facultyProfile?.designation ?? null,
    qualification: profile.qualification ?? null,
    instituteId: profile.instituteId ?? null,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
    companyProfile: profile.companyProfile ?? null,
    studentProfile: profile.studentProfile
      ? {
        studentId: profile.studentProfile.studentId,
        departmentId: profile.studentProfile.departmentId,
        department: profile.studentProfile.department ?? null,
        course: profile.studentProfile.course,
        batchYear: profile.studentProfile.batchYear,
        batchDivision: profile.studentProfile.batchDivision,
        currentSemester: profile.studentProfile.currentSemester,
        cgpa: profile.studentProfile.cgpa ? profile.studentProfile.cgpa.toString() : null,
        skills: profile.studentProfile.skills,
        resumeUrl: profile.studentProfile.resumeUrl ?? null,
      }
      : null,
    facultyProfile: profile.facultyProfile
      ? {
        facultyId: profile.facultyProfile.facultyId,
        designation: profile.facultyProfile.designation,
        cabinLocation: profile.facultyProfile.cabinLocation,
        officePhone: profile.facultyProfile.officePhone,
        department: profile.facultyProfile.department,
      }
      : null,
    departmentName:
      profile.studentProfile?.department?.name ??
      profile.facultyProfile?.department?.name ??
      profile.headOfDepartments?.[0]?.name ??
      null,
  };
}

// ── Update current user profile ──────────────────────────────────────────────

/**
 * Updates permitted profile fields for the authenticated user.
 * Called by PATCH /api/auth/me.
 *
 * Rules:
 * - User identity is strictly derived from req.user.id.
 * - Only approved profile and sub-profile fields may be modified.
 * - Protected administrative and auth fields (role, email, accountStatus) cannot be updated.
 * - Changes are persisted via Prisma transaction.
 */
export async function updateCurrentUser(
  userId: string,
  payload: UpdateProfileInput
): Promise<SafeUser> {
  const profile = await prisma.profile.findUnique({
    where: { id: userId },
    include: { studentProfile: true, facultyProfile: true, companyProfile: true },
  });

  if (!profile) {
    throw new AppError(401, 'Authenticated user not found. Please log in again.');
  }

  // 1. Prepare Base Profile updates
  const profileData: Prisma.ProfileUpdateInput = {};
  if (payload.fullName !== undefined) profileData.fullName = payload.fullName;
  if (payload.phone !== undefined) profileData.phone = payload.phone;
  if (payload.avatarUrl !== undefined) profileData.avatarUrl = payload.avatarUrl;
  if (payload.designation !== undefined) profileData.designation = payload.designation;
  if (payload.qualification !== undefined) profileData.qualification = payload.qualification;

  // 2. Prepare Student Profile updates if user has a studentProfile
  const studentData: Prisma.StudentProfileUpdateInput = {};
  if (payload.course !== undefined) studentData.course = payload.course;
  if (payload.currentSemester !== undefined) studentData.currentSemester = String(payload.currentSemester);
  if (payload.batchYear !== undefined) studentData.batchYear = String(payload.batchYear);
  if (payload.batchDivision !== undefined) studentData.batchDivision = payload.batchDivision;
  if (payload.skills !== undefined) studentData.skills = payload.skills;
  if (payload.resumeUrl !== undefined) studentData.resumeUrl = payload.resumeUrl;

  // 3. Prepare Faculty Profile updates if user has a facultyProfile
  const facultyData: Prisma.FacultyProfileUpdateInput = {};
  if (payload.designation !== undefined && payload.designation !== null) {
    facultyData.designation = payload.designation;
  }
  if (payload.cabinLocation !== undefined) facultyData.cabinLocation = payload.cabinLocation;
  if (payload.officePhone !== undefined) facultyData.officePhone = payload.officePhone;

  // 4. Prepare Company Profile updates if user has a companyProfile
  const companyData: Prisma.CompanyProfileUpdateInput = {};
  if (payload.companyName !== undefined) companyData.companyName = payload.companyName;
  if (payload.industryDomain !== undefined) companyData.industryDomain = payload.industryDomain;
  if (payload.contactPerson !== undefined) companyData.contactPerson = payload.contactPerson;
  if (payload.website !== undefined) companyData.website = payload.website;
  if (payload.companyAddress !== undefined) companyData.companyAddress = payload.companyAddress;
  if (payload.geoLat !== undefined) companyData.geoLat = payload.geoLat;
  if (payload.geoLng !== undefined) companyData.geoLng = payload.geoLng;
  if (payload.geoFenceRadiusM !== undefined) companyData.geoFenceRadiusM = payload.geoFenceRadiusM;

  await prisma.$transaction(async (tx) => {
    if (Object.keys(profileData).length > 0) {
      await tx.profile.update({
        where: { id: userId },
        data: profileData,
      });
    }

    if (profile.studentProfile && Object.keys(studentData).length > 0) {
      await tx.studentProfile.update({
        where: { id: userId },
        data: studentData,
      });
    }

    if (profile.facultyProfile && Object.keys(facultyData).length > 0) {
      await tx.facultyProfile.update({
        where: { id: userId },
        data: facultyData,
      });
    }

    if (profile.companyProfile && Object.keys(companyData).length > 0) {
      await tx.companyProfile.update({
        where: { id: userId },
        data: companyData,
      });
    }
  });

  return getCurrentUser(userId);
}

export async function changePassword(
  userId: string,
  input: { currentPassword: string; newPassword: string }
): Promise<void> {
  const { currentPassword, newPassword } = input;

  if (!currentPassword || !newPassword) {
    throw new AppError(400, 'Current password and new password are required.');
  }

  if (newPassword.length < 8) {
    throw new AppError(400, 'New password must be at least 8 characters long.');
  }

  const profile = await prisma.profile.findUnique({
    where: { id: userId },
    select: { id: true, passwordHash: true },
  });

  if (!profile || !profile.passwordHash) {
    throw new AppError(404, 'User profile not found or has no password set.');
  }

  const isCurrentValid = await bcrypt.compare(currentPassword, profile.passwordHash);
  if (!isCurrentValid) {
    throw new AppError(400, 'Incorrect current password.');
  }

  const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

  await prisma.profile.update({
    where: { id: userId },
    data: { passwordHash: newHash },
  });
}

