export interface SuperAdminOverviewMetrics {
  totalInstitutes: number;
  activeInstitutes: number;
  totalTpos: number;
  legacyAdminAliases: number;
  totalCompanies: number;
  totalUsers: number;
  recentAuditCount24h: number;
}

export interface PreviewInstitute {
  id: string;
  name: string;
  code: string;
  domain: string;
  city: string;
  state: string;
  contactEmail: string;
  contactPhone: string;
  status: 'active' | 'inactive';
  tpoCount: number;
  studentCount: number;
  facultyCount: number;
  createdAt: string;
}

export interface PreviewTpoAccount {
  id: string;
  fullName: string;
  email: string;
  role: 'tpo' | 'admin';
  isLegacyAdmin: boolean;
  instituteId: string | null;
  instituteName: string;
  instituteCode: string;
  phone: string;
  designation: string;
  accountStatus: 'active' | 'inactive' | 'suspended';
  lastLoginAt: string;
}

export interface PreviewGlobalCompany {
  id: string;
  companyName: string;
  industryDomain: string;
  contactPerson: string;
  officialEmail: string;
  website: string;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  verified: boolean;
  activePostingsCount: number;
  createdAt: string;
}

export interface PreviewPlatformUser {
  id: string;
  fullName: string;
  email: string;
  role: 'super_admin' | 'tpo' | 'admin' | 'hod' | 'faculty' | 'company' | 'mentor' | 'student';
  instituteName: string;
  accountStatus: 'active' | 'inactive' | 'suspended' | 'pending';
  createdAt: string;
}

export interface PreviewAuditLogEntry {
  id: string;
  actorName: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface PreviewPlatformSetting {
  key: string;
  category: 'authentication' | 'governance' | 'platform';
  value: string;
  description: string;
  updatedAt: string;
  updatedBy: string;
}

export interface PreviewInstituteReportRow {
  instituteId: string;
  instituteName: string;
  instituteCode: string;
  students: number;
  faculty: number;
  hods: number;
  tpos: number;
  activeAssignments: number;
  pposOffered: number;
  placementRatePct: number;
}

export const PREVIEW_INSTITUTES: PreviewInstitute[] = [
  {
    id: 'inst-preview-001',
    name: 'Interora Institute of Technology — Main Campus',
    code: 'IIT-MAIN',
    domain: 'iitmain.interora.edu',
    city: 'Pune',
    state: 'Maharashtra',
    contactEmail: 'tpo.main@interora.edu',
    contactPhone: '+91 20 4100 2200',
    status: 'active',
    tpoCount: 2,
    studentCount: 640,
    facultyCount: 48,
    createdAt: '2026-10-05',
  },
  {
    id: 'inst-preview-002',
    name: 'Interora School of Engineering & Computing',
    code: 'ISEC-WEST',
    domain: 'isec.interora.edu',
    city: 'Mumbai',
    state: 'Maharashtra',
    contactEmail: 'placements@isec.interora.edu',
    contactPhone: '+91 22 6120 8900',
    status: 'active',
    tpoCount: 1,
    studentCount: 410,
    facultyCount: 31,
    createdAt: '2026-11-12',
  },
  {
    id: 'inst-preview-003',
    name: 'Interora Polytechnic & Applied Sciences',
    code: 'IPAS-NORTH',
    domain: 'ipas.interora.edu',
    city: 'Nagpur',
    state: 'Maharashtra',
    contactEmail: 'admin@ipas.interora.edu',
    contactPhone: '+91 712 245 3100',
    status: 'inactive',
    tpoCount: 1,
    studentCount: 195,
    facultyCount: 16,
    createdAt: '2026-12-01',
  },
];

export const PREVIEW_TPOS: PreviewTpoAccount[] = [
  {
    id: 'tpo-preview-001',
    fullName: 'Dr. Arvind Kulkarni',
    email: 'admin.demo@interora.local',
    role: 'admin',
    isLegacyAdmin: true,
    instituteId: 'inst-preview-001',
    instituteName: 'Interora Institute of Technology — Main Campus',
    instituteCode: 'IIT-MAIN',
    phone: '+91 98220 11001',
    designation: 'Chief Training & Placement Officer (Legacy Alias)',
    accountStatus: 'active',
    lastLoginAt: '2026-12-23 09:40 IST',
  },
  {
    id: 'tpo-preview-002',
    fullName: 'Sneha Deshmukh',
    email: 'sneha.tpo@iitmain.interora.edu',
    role: 'tpo',
    isLegacyAdmin: false,
    instituteId: 'inst-preview-001',
    instituteName: 'Interora Institute of Technology — Main Campus',
    instituteCode: 'IIT-MAIN',
    phone: '+91 98220 11002',
    designation: 'Associate TPO — Corporate Relations',
    accountStatus: 'active',
    lastLoginAt: '2026-12-22 18:15 IST',
  },
  {
    id: 'tpo-preview-003',
    fullName: 'Rohan Mehta',
    email: 'rohan.tpo@isec.interora.edu',
    role: 'tpo',
    isLegacyAdmin: false,
    instituteId: 'inst-preview-002',
    instituteName: 'Interora School of Engineering & Computing',
    instituteCode: 'ISEC-WEST',
    phone: '+91 98201 44512',
    designation: 'Institute TPO',
    accountStatus: 'active',
    lastLoginAt: '2026-12-21 15:05 IST',
  },
  {
    id: 'tpo-preview-004',
    fullName: 'Meera Joshi',
    email: 'meera.tpo@ipas.interora.edu',
    role: 'tpo',
    isLegacyAdmin: false,
    instituteId: 'inst-preview-003',
    instituteName: 'Interora Polytechnic & Applied Sciences',
    instituteCode: 'IPAS-NORTH',
    phone: '+91 97650 88210',
    designation: 'Placement Coordinator',
    accountStatus: 'suspended',
    lastLoginAt: '2026-12-14 11:20 IST',
  },
];

export const PREVIEW_GLOBAL_COMPANIES: PreviewGlobalCompany[] = [
  {
    id: 'comp-preview-001',
    companyName: 'CloudPulse Systems Pvt. Ltd.',
    industryDomain: 'Cloud & Distributed Systems',
    contactPerson: 'Ananya Verma',
    officialEmail: 'talent@cloudpulse.example',
    website: 'https://cloudpulse.example',
    approvalStatus: 'approved',
    verified: true,
    activePostingsCount: 4,
    createdAt: '2026-10-18',
  },
  {
    id: 'comp-preview-002',
    companyName: 'FinStack Analytics India',
    industryDomain: 'FinTech & Data Engineering',
    contactPerson: 'Vikram Nair',
    officialEmail: 'campus@finstack.example',
    website: 'https://finstack.example',
    approvalStatus: 'approved',
    verified: true,
    activePostingsCount: 2,
    createdAt: '2026-11-04',
  },
  {
    id: 'comp-preview-003',
    companyName: 'NovaRobotics Labs',
    industryDomain: 'Embedded & Robotics',
    contactPerson: 'Karan Shah',
    officialEmail: 'hr@novarobotics.example',
    website: 'https://novarobotics.example',
    approvalStatus: 'pending',
    verified: false,
    activePostingsCount: 1,
    createdAt: '2026-12-19',
  },
];

export const PREVIEW_PLATFORM_USERS: PreviewPlatformUser[] = [
  {
    id: 'usr-preview-001',
    fullName: 'Central Platform Super Admin',
    email: 'superadmin@interora.local',
    role: 'super_admin',
    instituteName: 'Platform-Wide (Global)',
    accountStatus: 'active',
    createdAt: '2026-12-23',
  },
  {
    id: 'usr-preview-002',
    fullName: 'Dr. Arvind Kulkarni',
    email: 'admin.demo@interora.local',
    role: 'admin',
    instituteName: 'IIT-MAIN (Preview)',
    accountStatus: 'active',
    createdAt: '2026-10-05',
  },
  {
    id: 'usr-preview-003',
    fullName: 'Sneha Deshmukh',
    email: 'sneha.tpo@iitmain.interora.edu',
    role: 'tpo',
    instituteName: 'IIT-MAIN (Preview)',
    accountStatus: 'active',
    createdAt: '2026-11-18',
  },
  {
    id: 'usr-preview-004',
    fullName: 'Prof. Rajeshwari Iyer',
    email: 'hod.cse@iitmain.interora.edu',
    role: 'hod',
    instituteName: 'IIT-MAIN (Preview)',
    accountStatus: 'active',
    createdAt: '2026-10-12',
  },
  {
    id: 'usr-preview-005',
    fullName: 'Prof. Sameer Patwardhan',
    email: 'faculty.demo@interora.local',
    role: 'faculty',
    instituteName: 'IIT-MAIN (Preview)',
    accountStatus: 'active',
    createdAt: '2026-10-15',
  },
  {
    id: 'usr-preview-006',
    fullName: 'Aarav Sharma',
    email: 'student.demo@interora.local',
    role: 'student',
    instituteName: 'IIT-MAIN (Preview)',
    accountStatus: 'active',
    createdAt: '2026-10-20',
  },
  {
    id: 'usr-preview-007',
    fullName: 'Ananya Verma',
    email: 'talent@cloudpulse.example',
    role: 'company',
    instituteName: 'Global Company Entity',
    accountStatus: 'active',
    createdAt: '2026-10-18',
  },
];

export const PREVIEW_AUDIT_LOGS: PreviewAuditLogEntry[] = [
  {
    id: 'aud-preview-001',
    actorName: 'Central Platform Super Admin',
    actorRole: 'super_admin',
    action: 'SUPER_ADMIN_LOGIN_SUCCESS',
    entityType: 'profile',
    entityId: '00000000-0000-4000-8000-000000000001',
    ipAddress: '127.0.0.1',
    details: { authBoundary: 'super_admin' },
    createdAt: '2026-12-23T13:20:00+05:30',
  },
  {
    id: 'aud-preview-002',
    actorName: null,
    actorRole: 'system_cli',
    action: 'SUPER_ADMIN_PROVISIONED',
    entityType: 'profile',
    entityId: '00000000-0000-4000-8000-000000000001',
    ipAddress: null,
    details: { source: 'cli', mode: 'initial', targetEmail: 'superadmin@interora.local' },
    createdAt: '2026-12-23T13:15:00+05:30',
  },
  {
    id: 'aud-preview-003',
    actorName: null,
    actorRole: null,
    action: 'SUPER_ADMIN_LOGIN_FAILED',
    entityType: 'auth',
    entityId: null,
    ipAddress: '203.0.113.45',
    details: { authBoundary: 'super_admin', reason: 'UNKNOWN_EMAIL', attemptedEmail: 'probe@example.com' },
    createdAt: '2026-12-23T12:48:00+05:30',
  },
  {
    id: 'aud-preview-004',
    actorName: null,
    actorRole: null,
    action: 'AUTH_REGULAR_LOGIN_BLOCKED_SUPER_ADMIN',
    entityType: 'profile',
    entityId: '00000000-0000-4000-8000-000000000001',
    ipAddress: '198.51.100.22',
    details: { authBoundary: 'regular', reason: 'SUPER_ADMIN_REGULAR_LOGIN_REJECTED' },
    createdAt: '2026-12-23T11:30:00+05:30',
  },
];

export const PREVIEW_PLATFORM_SETTINGS: PreviewPlatformSetting[] = [
  {
    key: 'auth.require_token_version',
    category: 'authentication',
    value: 'false',
    description: 'Phase A JWT compatibility flag; enable after 1 full JWT_EXPIRES_IN cycle.',
    updatedAt: '2026-12-23',
    updatedBy: 'Stage 1 Default Config',
  },
  {
    key: 'auth.super_admin_session_ttl',
    category: 'authentication',
    value: '8h',
    description: 'Isolated Super Admin JWT & cookie lifetime (cookie path: /api/super-admin).',
    updatedAt: '2026-12-23',
    updatedBy: 'Stage 1 Default Config',
  },
  {
    key: 'auth.super_admin_rate_limit_window',
    category: 'authentication',
    value: '5 attempts / 15 minutes',
    description: 'Single-instance in-memory limiter before profile lookup and audit insertion.',
    updatedAt: '2026-12-23',
    updatedBy: 'Stage 1 Default Config',
  },
  {
    key: 'governance.company_self_reg_visibility',
    category: 'governance',
    value: 'institute_opt_in_required',
    description: 'Self-registered companies require institute opt-in before student visibility.',
    updatedAt: '2026-12-23',
    updatedBy: 'Architecture Policy',
  },
  {
    key: 'platform.legacy_admin_tpo_alias',
    category: 'platform',
    value: 'enabled',
    description: 'Keep legacy admin role temporarily compatible with TPO until controlled migration.',
    updatedAt: '2026-12-23',
    updatedBy: 'Architecture Policy',
  },
];

export const PREVIEW_INSTITUTE_REPORTS: PreviewInstituteReportRow[] = [
  {
    instituteId: 'inst-preview-001',
    instituteName: 'Interora Institute of Technology — Main Campus',
    instituteCode: 'IIT-MAIN',
    students: 640,
    faculty: 48,
    hods: 6,
    tpos: 2,
    activeAssignments: 284,
    pposOffered: 42,
    placementRatePct: 74,
  },
  {
    instituteId: 'inst-preview-002',
    instituteName: 'Interora School of Engineering & Computing',
    instituteCode: 'ISEC-WEST',
    students: 410,
    faculty: 31,
    hods: 4,
    tpos: 1,
    activeAssignments: 162,
    pposOffered: 19,
    placementRatePct: 68,
  },
  {
    instituteId: 'inst-preview-003',
    instituteName: 'Interora Polytechnic & Applied Sciences',
    instituteCode: 'IPAS-NORTH',
    students: 195,
    faculty: 16,
    hods: 3,
    tpos: 1,
    activeAssignments: 58,
    pposOffered: 5,
    placementRatePct: 51,
  },
  {
    instituteId: 'unassigned-legacy',
    instituteName: 'Unassigned / Legacy Records (Pre-Backfill Bucket)',
    instituteCode: 'LEGACY',
    students: 7,
    faculty: 3,
    hods: 4,
    tpos: 1,
    activeAssignments: 2,
    pposOffered: 0,
    placementRatePct: 29,
  },
];
