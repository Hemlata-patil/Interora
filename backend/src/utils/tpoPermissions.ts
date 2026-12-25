import { Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/errorHandler';

// ─────────────────────────────────────────────────────────────────────────────
// Centralized TPO Team Role & Permission Architecture (Stage 7)
//
// Roles:
//   - tpo (Head TPO):       Full placement operations + team management + audit
//   - tpo_coordinator:      Manage drives, shortlist apps, send announcements
//   - tpo_staff:            Read student/drive/app info + assigned tasks only
//   - tpo_viewer:           Strictly read-only
//   - dean:                 Strictly read-only TPO team & placement visibility
//
// Legacy 'admin' receives NO automatic TPO permissions.
// ─────────────────────────────────────────────────────────────────────────────

export type TpoTeamSubRole = 'tpo_coordinator' | 'tpo_staff' | 'tpo_viewer';
export type TpoAccessRole = 'tpo' | TpoTeamSubRole | 'dean';

export type TpoPermission =
  | 'tpo:read'
  | 'drives:write'
  | 'applications:shortlist'
  | 'applications:select'
  | 'applications:reject'
  | 'announcements:write'
  | 'team:read'
  | 'team:manage'
  | 'audit:read';

export const TPO_TEAM_SUB_ROLES: readonly TpoTeamSubRole[] = [
  'tpo_coordinator',
  'tpo_staff',
  'tpo_viewer',
];

export const TPO_PORTAL_ROLES: readonly TpoAccessRole[] = [
  'tpo',
  'tpo_coordinator',
  'tpo_staff',
  'tpo_viewer',
];

export const TPO_READ_ALLOWED_ROLES: readonly TpoAccessRole[] = [
  ...TPO_PORTAL_ROLES,
  'dean',
];

const ROLE_PERMISSIONS: Record<TpoAccessRole, ReadonlySet<TpoPermission>> = {
  tpo: new Set<TpoPermission>([
    'tpo:read',
    'drives:write',
    'applications:shortlist',
    'applications:select',
    'applications:reject',
    'announcements:write',
    'team:read',
    'team:manage',
    'audit:read',
  ]),
  tpo_coordinator: new Set<TpoPermission>([
    'tpo:read',
    'drives:write',
    'applications:shortlist',
    'announcements:write',
  ]),
  tpo_staff: new Set<TpoPermission>(['tpo:read']),
  tpo_viewer: new Set<TpoPermission>(['tpo:read']),
  // Dean has strictly read-only visibility into TPO team & placement data
  dean: new Set<TpoPermission>(['tpo:read', 'team:read', 'audit:read']),
};

export function hasTpoPermission(role: string | undefined, permission: TpoPermission): boolean {
  if (!role || !(role in ROLE_PERMISSIONS)) return false;
  return ROLE_PERMISSIONS[role as TpoAccessRole].has(permission);
}

export function getTpoPermissions(role: string | undefined): TpoPermission[] {
  if (!role || !(role in ROLE_PERMISSIONS)) return [];
  return Array.from(ROLE_PERMISSIONS[role as TpoAccessRole]);
}

export function requireTpoPermission(permission: TpoPermission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const role = req.user?.role;
    if (!role) {
      next(new AppError(401, 'Authentication required.'));
      return;
    }
    if (!hasTpoPermission(role, permission)) {
      next(new AppError(403, `Forbidden: missing required permission '${permission}'.`));
      return;
    }
    next();
  };
}
