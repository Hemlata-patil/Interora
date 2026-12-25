import React from 'react';
import { Badge, Card, PageHeader } from '@/components';

interface RoleSpec {
  role: string;
  canonicalKey: string;
  scope: string;
  badgeVariant: 'indigo' | 'emerald' | 'sky' | 'amber' | 'neutral' | 'rose';
  enforcedPermissions: string[];
}

const APPROVED_ROLE_HIERARCHY: RoleSpec[] = [
  {
    role: 'Super Admin',
    canonicalKey: 'super_admin',
    scope: 'Platform-Wide (Isolated Auth Boundary)',
    badgeVariant: 'indigo',
    enforcedPermissions: [
      'Separate login cookie (interora_sa_session), secret, issuer, and audience.',
      'Create institutes and provision each institute’s first Dean atomically.',
      'View, replace, and deactivate Deans (revokes active sessions via tokenVersion).',
      'Read-only platform overview and TPO oversight (direct TPO creation/edit returns 403).',
    ],
  },
  {
    role: 'Dean (Institute Admin)',
    canonicalKey: 'dean',
    scope: 'Single Assigned Institute (One Active Dean per Institute)',
    badgeVariant: 'emerald',
    enforcedPermissions: [
      'View institute overview, departments, HOD directory, and faculty directory.',
      'Create, view, edit, activate, and deactivate TPO accounts for their own institute only.',
      'Blocked from /api/super-admin/* and other institutes’ data.',
    ],
  },
  {
    role: 'Training & Placement Officer (TPO)',
    canonicalKey: 'tpo',
    scope: 'Single Assigned Institute (Multiple TPOs Allowed)',
    badgeVariant: 'sky',
    enforcedPermissions: [
      'Must always belong to an active institute (DB CHECK constraint).',
      'Restricted from /api/super-admin/*, /api/dean/*, and global /api/admin/* routes.',
    ],
  },
  {
    role: 'Head of Department (HOD)',
    canonicalKey: 'hod',
    scope: 'Assigned Department & Institute',
    badgeVariant: 'amber',
    enforcedPermissions: [
      'View department overview, faculty, students, internships, and progress.',
      'Assign faculty mentors and create faculty within their own institute/department.',
    ],
  },
  {
    role: 'Faculty',
    canonicalKey: 'faculty',
    scope: 'Assigned Students & Institute',
    badgeVariant: 'neutral',
    enforcedPermissions: [
      'View assigned students, attendance monitoring, guidance notes, and application reviews.',
    ],
  },
  {
    role: 'Student',
    canonicalKey: 'student',
    scope: 'Own Profile & Assigned Institute',
    badgeVariant: 'neutral',
    enforcedPermissions: [
      'Self-registration requires explicit active instituteId and matching departmentId.',
      'Access only own applications, assignments, tasks, logs, certificates, and chats.',
    ],
  },
  {
    role: 'Company',
    canonicalKey: 'company',
    scope: 'Global Entity (Company-Sharing Phase Pending)',
    badgeVariant: 'neutral',
    enforcedPermissions: [
      'Manage own postings, applicants, interns, evaluations, PPO offers, and certificates.',
    ],
  },
  {
    role: 'Industry Mentor',
    canonicalKey: 'mentor',
    scope: 'Assigned Internships Only',
    badgeVariant: 'neutral',
    enforcedPermissions: [
      'View and evaluate only assigned interns, tasks, milestones, and participant chats.',
    ],
  },
  {
    role: 'Legacy Admin',
    canonicalKey: 'admin',
    scope: 'Legacy Compatibility (Not Promoted to Dean or TPO)',
    badgeVariant: 'rose',
    enforcedPermissions: [
      'Never automatically promoted to Dean, TPO, or Super Admin.',
      'Unassigned legacy admin accounts fail closed (403) on institute-scoped routes.',
    ],
  },
];

export const RolesGovernancePage: React.FC = () => {
  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Roles & Access Governance"
        description="Approved Interora role hierarchy and permissions enforced by the backend."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {APPROVED_ROLE_HIERARCHY.map((spec) => (
          <Card key={spec.canonicalKey} className="p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">{spec.role}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{spec.scope}</p>
              </div>
              <Badge variant={spec.badgeVariant}>{spec.canonicalKey}</Badge>
            </div>
            <ul className="list-disc list-inside space-y-1 text-xs text-slate-700">
              {spec.enforcedPermissions.map((perm) => (
                <li key={perm}>{perm}</li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
};
