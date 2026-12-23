import React from 'react';
import { PageHeader, Card, Table, Badge, Alert, type Column } from '@/components';
import { PreviewModeBanner } from './components/PreviewModeBanner';

interface RoleCapabilityRow {
  id: string;
  role: string;
  scope: string;
  authEntry: string;
  capabilities: string;
  restrictions: string;
}

const ROLE_CAPABILITIES: RoleCapabilityRow[] = [
  {
    id: 'role-sa',
    role: 'super_admin',
    scope: 'Platform-Wide (Education Group)',
    authEntry: 'Hidden 4-click logo trigger -> /api/super-admin/auth/login',
    capabilities: 'Institutes, TPO provisioning/reassignment, platform settings, audit logs, global oversight',
    restrictions: 'Blocked from regular /api/auth/login; CLI-only initial creation; never auto-promoted',
  },
  {
    id: 'role-tpo',
    role: 'tpo (admin legacy alias)',
    scope: 'Assigned Institute Only',
    authEntry: 'Regular /login -> /api/auth/login',
    capabilities: 'Institute departments, HOD/faculty management, PPO approvals, certificates, company opt-in/sharing (later phase)',
    restrictions: 'Cannot access /api/super-admin/*; cannot edit another TPO company global record',
  },
  {
    id: 'role-hod',
    role: 'hod',
    scope: 'Assigned Department & Institute',
    authEntry: 'Regular /login -> /api/auth/login',
    capabilities: 'Department faculty, student cohorts, mentor assignments, progress monitoring',
    restrictions: 'Scoped to assigned department',
  },
  {
    id: 'role-faculty',
    role: 'faculty',
    scope: 'Assigned Students & Institute',
    authEntry: 'Regular /login -> /api/auth/login',
    capabilities: 'Application review, attendance/cross-verification, student evaluations, guidance',
    restrictions: 'Read/review within assigned student cohorts',
  },
  {
    id: 'role-company',
    role: 'company',
    scope: 'Global Entity + Opted-In Institutes',
    authEntry: 'Regular /login -> /api/auth/login',
    capabilities: 'Manage postings, review applicants, supervise interns, assign industry mentors, issue PPOs',
    restrictions: 'Self-registered companies require institute opt-in (later phase)',
  },
  {
    id: 'role-mentor',
    role: 'mentor',
    scope: 'Assigned Interns',
    authEntry: 'Regular /login -> /api/auth/login',
    capabilities: 'Daily tasks, milestones, evaluations, intern mentoring',
    restrictions: 'Scoped to assigned company interns',
  },
  {
    id: 'role-student',
    role: 'student',
    scope: 'Own Profile & Institute',
    authEntry: 'Regular /login & /register',
    capabilities: 'Discover eligible internships, apply, attendance, work logs, milestones, certificates',
    restrictions: 'Self-service student scope only',
  },
];

export const RolesGovernancePage: React.FC = () => {
  const columns: Column<RoleCapabilityRow>[] = [
    {
      header: 'Role',
      cell: (row) => (
        <Badge variant={row.role === 'super_admin' ? 'rose' : 'indigo'} className="font-mono">
          {row.role}
        </Badge>
      ),
    },
    {
      header: 'Data Scope',
      cell: (row) => <span className="text-xs font-semibold text-slate-800">{row.scope}</span>,
    },
    {
      header: 'Auth Boundary',
      cell: (row) => <span className="text-xs text-slate-600">{row.authEntry}</span>,
    },
    {
      header: 'Permitted Operations',
      cell: (row) => <span className="text-xs text-slate-700">{row.capabilities}</span>,
    },
    {
      header: 'Security Guardrails',
      cell: (row) => <span className="text-xs text-slate-500">{row.restrictions}</span>,
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Access & Role Governance"
        description="Authoritative role hierarchy, authentication boundary separation, and TPO compatibility policy."
      />

      <PreviewModeBanner futureEndpoint="GET /api/super-admin/roles-matrix" />

      <Alert type="info" title="Legacy Admin Compatibility Policy">
        <code className="font-mono">admin</code> and <code className="font-mono">tpo</code>{' '}
        represent the same institute-level TPO role. Legacy <code className="font-mono">admin</code>{' '}
        accounts retain temporary compatibility on <code className="font-mono">/login</code> and{' '}
        <code className="font-mono">/admin</code> until controlled migration, and are strictly
        blocked from Super Admin APIs.
      </Alert>

      <Card title="Platform Role & Boundary Matrix">
        <Table columns={columns} data={ROLE_CAPABILITIES} keyExtractor={(row) => row.id} />
      </Card>
    </div>
  );
};
