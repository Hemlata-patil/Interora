import {
  AccountStatus,
  AppRole,
  ApplicationStatus,
  CompanyStatus,
  InstituteStatus,
  PostingStatus,
} from '@prisma/client';
import prisma, { isDatabaseConnectionError, withDbRetry } from './prisma.service';
import { AppError } from '../middleware/errorHandler';

// ─────────────────────────────────────────────────────────────────────────────
// Super Admin Overview Service (Stage 2B)
//
// Strictly read-only aggregate queries against existing Prisma models.
// - Never fabricates metrics for unmigrated models (e.g., Institute).
// - Never creates audit log rows on dashboard reads.
// - Never returns PII, passwords, password hashes, JWTs, IPs, or raw secrets.
// ─────────────────────────────────────────────────────────────────────────────

export interface OverviewRecentAuditItem {
  id: string;
  action: string;
  entityType: string;
  hasEntityId: boolean;
  actorRole: string | null;
  createdAt: string;
}

export interface SuperAdminOverviewResponse {
  generatedAt: string;
  isEmpty: boolean;
  institutes: {
    available: true;
    total: number;
    activeCount: number;
    inactiveCount: number;
    byStatus: Record<InstituteStatus, number>;
  };
  users: {
    total: number;
    activeCount: number;
    inactiveCount: number;
    pendingCount: number;
    suspendedCount: number;
    tpoAndAdminCount: number;
    byRole: Record<AppRole, number>;
    byAccountStatus: Record<AccountStatus, number>;
  };
  companies: {
    total: number;
    byApprovalStatus: Record<CompanyStatus, number>;
  };
  postings: {
    total: number;
    byStatus: Record<PostingStatus, number>;
  };
  applications: {
    total: number;
    byStatus: Record<ApplicationStatus, number>;
  };
  audit: {
    eventsLast24h: number;
    recentEvents: OverviewRecentAuditItem[];
  };
}

function createZeroRoleCounts(): Record<AppRole, number> {
  return {
    student: 0,
    faculty: 0,
    company: 0,
    mentor: 0,
    admin: 0,
    hod: 0,
    tpo: 0,
    tpo_coordinator: 0,
    tpo_staff: 0,
    tpo_viewer: 0,
    dean: 0,
    super_admin: 0,
  };
}

function createZeroAccountStatusCounts(): Record<AccountStatus, number> {
  return {
    pending: 0,
    active: 0,
    inactive: 0,
    suspended: 0,
  };
}

function createZeroCompanyStatusCounts(): Record<CompanyStatus, number> {
  return {
    pending: 0,
    approved: 0,
    rejected: 0,
  };
}

function createZeroPostingStatusCounts(): Record<PostingStatus, number> {
  return {
    draft: 0,
    open: 0,
    closed: 0,
    archived: 0,
  };
}

function createZeroApplicationStatusCounts(): Record<ApplicationStatus, number> {
  return {
    submitted: 0,
    faculty_review: 0,
    faculty_approved: 0,
    faculty_rejected: 0,
    shortlisted: 0,
    selected: 0,
    rejected: 0,
    withdrawn: 0,
  };
}

function createZeroInstituteStatusCounts(): Record<InstituteStatus, number> {
  return {
    active: 0,
    inactive: 0,
  };
}

export async function getSuperAdminOverview(): Promise<SuperAdminOverviewResponse> {
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  try {
    const [
      totalInstitutes,
      institutesByStatusRows,
      totalUsers,
      usersByRoleRows,
      usersByStatusRows,
      totalCompanies,
      companiesByStatusRows,
      totalPostings,
      postingsByStatusRows,
      totalApplications,
      applicationsByStatusRows,
      eventsLast24h,
      recentAuditRows,
    ] = await withDbRetry(() =>
      Promise.all([
        prisma.institute.count(),
        prisma.institute.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),
        prisma.profile.count(),
        prisma.profile.groupBy({
          by: ['role'],
          _count: { _all: true },
        }),
        prisma.profile.groupBy({
          by: ['accountStatus'],
          _count: { _all: true },
        }),
        prisma.companyProfile.count(),
        prisma.companyProfile.groupBy({
          by: ['approvalStatus'],
          _count: { _all: true },
        }),
        prisma.internshipPosting.count(),
        prisma.internshipPosting.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),
        prisma.studentApplication.count(),
        prisma.studentApplication.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),
        prisma.auditLog.count({
          where: {
            createdAt: { gte: twentyFourHoursAgo },
          },
        }),
        prisma.auditLog.findMany({
          take: 6,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            action: true,
            entityType: true,
            entityId: true,
            actorRole: true,
            createdAt: true,
          },
        }),
      ])
    );

    const institutesByStatus = createZeroInstituteStatusCounts();
    for (const row of institutesByStatusRows) {
      if (row.status in institutesByStatus) {
        institutesByStatus[row.status] = row._count._all;
      }
    }

    const byRole = createZeroRoleCounts();
    for (const row of usersByRoleRows) {
      if (row.role in byRole) {
        byRole[row.role] = row._count._all;
      }
    }

    const byAccountStatus = createZeroAccountStatusCounts();
    for (const row of usersByStatusRows) {
      if (row.accountStatus in byAccountStatus) {
        byAccountStatus[row.accountStatus] = row._count._all;
      }
    }

    const companiesByStatus = createZeroCompanyStatusCounts();
    for (const row of companiesByStatusRows) {
      if (row.approvalStatus in companiesByStatus) {
        companiesByStatus[row.approvalStatus] = row._count._all;
      }
    }

    const postingsByStatus = createZeroPostingStatusCounts();
    for (const row of postingsByStatusRows) {
      if (row.status in postingsByStatus) {
        postingsByStatus[row.status] = row._count._all;
      }
    }

    const applicationsByStatus = createZeroApplicationStatusCounts();
    for (const row of applicationsByStatusRows) {
      if (row.status in applicationsByStatus) {
        applicationsByStatus[row.status] = row._count._all;
      }
    }

    const recentEvents: OverviewRecentAuditItem[] = recentAuditRows.map((row) => ({
      id: row.id,
      action: row.action,
      entityType: row.entityType,
      hasEntityId: row.entityId !== null,
      actorRole: row.actorRole,
      createdAt: row.createdAt.toISOString(),
    }));

    const isEmpty =
      totalInstitutes === 0 &&
      totalUsers === 0 &&
      totalCompanies === 0 &&
      totalPostings === 0 &&
      totalApplications === 0;

    return {
      generatedAt: new Date().toISOString(),
      isEmpty,
      institutes: {
        available: true,
        total: totalInstitutes,
        activeCount: institutesByStatus.active,
        inactiveCount: institutesByStatus.inactive,
        byStatus: institutesByStatus,
      },
      users: {
        total: totalUsers,
        activeCount: byAccountStatus.active,
        inactiveCount: byAccountStatus.inactive,
        pendingCount: byAccountStatus.pending,
        suspendedCount: byAccountStatus.suspended,
        tpoAndAdminCount: byRole.tpo + byRole.admin,
        byRole,
        byAccountStatus,
      },
      companies: {
        total: totalCompanies,
        byApprovalStatus: companiesByStatus,
      },
      postings: {
        total: totalPostings,
        byStatus: postingsByStatus,
      },
      applications: {
        total: totalApplications,
        byStatus: applicationsByStatus,
      },
      audit: {
        eventsLast24h,
        recentEvents,
      },
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }

    if (isDatabaseConnectionError(err)) {
      const safeCode =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : 'CONNECTION_ERROR';
      console.error('[SuperAdminOverview] Database connectivity failure:', safeCode);
      throw new AppError(
        503,
        'Database service is temporarily unavailable. Please try again shortly.'
      );
    }

    const safeErrorType = err instanceof Error ? err.name : 'UnknownError';
    console.error('[SuperAdminOverview] Failed to load overview metrics:', safeErrorType);
    throw new AppError(500, 'Unable to load platform overview metrics.');
  }
}
