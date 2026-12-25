// ─────────────────────────────────────────────────────────────────────────────
// Super Admin Frontend Service Layer
//
// Live Auth Endpoints (Stage 1):
//   - POST /api/super-admin/auth/login
//   - POST /api/super-admin/auth/logout
//   - GET  /api/super-admin/auth/me
//
// Live Management & Oversight Endpoints:
//   - GET  /api/super-admin/overview
//   - GET/POST/PATCH /api/super-admin/institutes
//   - GET  /api/super-admin/tpos (read-only oversight)
// ─────────────────────────────────────────────────────────────────────────────

import { apiClient, ApiClientError, type ApiResponse } from '@/services/api/apiClient';

export interface SuperAdminProfile {
  id: string;
  email: string;
  fullName: string;
  role: 'super_admin';
  accountStatus: string;
  phone?: string | null;
  avatarUrl?: string | null;
  designation?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SuperAdminLoginResponse {
  success: boolean;
  user?: SuperAdminProfile;
  error?: string;
  statusCode?: number;
}

// ── Live Stage 1 Super Admin Authentication ──────────────────────────────────

export async function loginSuperAdminBackend(
  email: string,
  password: string
): Promise<SuperAdminLoginResponse> {
  try {
    const res = await apiClient.post<SuperAdminProfile>('/super-admin/auth/login', {
      email: email.trim().toLowerCase(),
      password,
    });

    if (!res.data || res.data.role !== 'super_admin') {
      return {
        success: false,
        error: 'Access Denied: Super Admin privileges are required.',
      };
    }

    return {
      success: true,
      user: res.data,
    };
  } catch (err) {
    if (err instanceof ApiClientError) {
      return {
        success: false,
        statusCode: err.statusCode,
        error: err.message || 'Super Admin authentication failed.',
      };
    }
    return {
      success: false,
      error: 'Unable to verify Super Admin credentials.',
    };
  }
}

export async function getSuperAdminMeBackend(): Promise<SuperAdminProfile | null> {
  try {
    const res = await apiClient.get<SuperAdminProfile>('/super-admin/auth/me');
    if (!res.data || res.data.role !== 'super_admin') {
      return null;
    }
    return res.data;
  } catch (err) {
    if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
      return null;
    }
    throw err;
  }
}

export async function logoutSuperAdminBackend(): Promise<void> {
  try {
    await apiClient.post('/super-admin/auth/logout');
  } catch {
    // Ignore transport failures on logout; cookie expiry clears on backend response when reachable
  }
}

export interface LiveOverviewRecentAuditItem {
  id: string;
  action: string;
  entityType: string;
  hasEntityId: boolean;
  actorRole: string | null;
  createdAt: string;
}

export interface LiveSuperAdminOverviewData {
  generatedAt: string;
  isEmpty: boolean;
  institutes: {
    available: true;
    total: number;
    activeCount: number;
    inactiveCount: number;
    byStatus: Record<'active' | 'inactive', number>;
  };
  users: {
    total: number;
    activeCount: number;
    inactiveCount: number;
    pendingCount: number;
    suspendedCount: number;
    tpoAndAdminCount: number;
    byRole: Record<
      'student' | 'faculty' | 'company' | 'mentor' | 'admin' | 'hod' | 'tpo' | 'super_admin',
      number
    >;
    byAccountStatus: Record<'pending' | 'active' | 'inactive' | 'suspended', number>;
  };
  companies: {
    total: number;
    byApprovalStatus: Record<'pending' | 'approved' | 'rejected', number>;
  };
  postings: {
    total: number;
    byStatus: Record<'draft' | 'open' | 'closed' | 'archived', number>;
  };
  applications: {
    total: number;
    byStatus: Record<
      | 'submitted'
      | 'faculty_review'
      | 'faculty_approved'
      | 'faculty_rejected'
      | 'shortlisted'
      | 'selected'
      | 'rejected'
      | 'withdrawn',
      number
    >;
  };
  audit: {
    eventsLast24h: number;
    recentEvents: LiveOverviewRecentAuditItem[];
  };
}

function isValidLiveOverviewData(payload: unknown): payload is LiveSuperAdminOverviewData {
  if (!payload || typeof payload !== 'object') return false;
  const candidate = payload as Record<string, unknown>;
  const users = candidate.users as Record<string, unknown> | undefined;
  const companies = candidate.companies as Record<string, unknown> | undefined;
  const postings = candidate.postings as Record<string, unknown> | undefined;
  const applications = candidate.applications as Record<string, unknown> | undefined;
  const institutes = candidate.institutes as Record<string, unknown> | undefined;
  const audit = candidate.audit as Record<string, unknown> | undefined;

  return (
    typeof candidate.generatedAt === 'string' &&
    typeof candidate.isEmpty === 'boolean' &&
    Boolean(
      institutes &&
        institutes.available === true &&
        typeof institutes.total === 'number' &&
        typeof institutes.activeCount === 'number' &&
        typeof institutes.inactiveCount === 'number' &&
        institutes.byStatus
    ) &&
    Boolean(
      users &&
        typeof users.total === 'number' &&
        typeof users.activeCount === 'number' &&
        typeof users.inactiveCount === 'number' &&
        users.byRole &&
        users.byAccountStatus
    ) &&
    Boolean(companies && typeof companies.total === 'number' && companies.byApprovalStatus) &&
    Boolean(postings && typeof postings.total === 'number' && postings.byStatus) &&
    Boolean(applications && typeof applications.total === 'number' && applications.byStatus) &&
    Boolean(audit && typeof audit.eventsLast24h === 'number' && Array.isArray(audit.recentEvents))
  );
}

export async function fetchSuperAdminOverviewLive(): Promise<LiveSuperAdminOverviewData> {
  const res = await apiClient.get<LiveSuperAdminOverviewData>('/super-admin/overview');
  if (!res.success || !isValidLiveOverviewData(res.data)) {
    throw new ApiClientError(502, 'Received an invalid overview response from the server.');
  }
  return res.data;
}

// ── Live Stage 3A Institute Management CRUD ──────────────────────────────────

export interface LiveDeanSummary {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  accountStatus: 'pending' | 'active' | 'inactive' | 'suspended';
  createdAt: string;
  updatedAt: string;
}

export interface LiveInstitute {
  id: string;
  code: string;
  name: string;
  domain: string | null;
  city: string | null;
  state: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  status: 'active' | 'inactive';
  deactivatedAt: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  dean?: LiveDeanSummary | null;
}

export interface LivePaginationMeta {
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
}

export interface PaginatedLiveInstitutesResult {
  items: LiveInstitute[];
  meta: LivePaginationMeta;
}

export interface DeanAccountPayload {
  fullName: string;
  email: string;
  password: string;
  phone?: string | null;
}

export interface InstituteMutationPayload {
  code: string;
  name: string;
  domain?: string | null;
  city?: string | null;
  state?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  dean?: DeanAccountPayload;
}

function isValidLiveInstitute(payload: unknown): payload is LiveInstitute {
  if (!payload || typeof payload !== 'object') return false;
  const item = payload as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.code === 'string' &&
    typeof item.name === 'string' &&
    (item.status === 'active' || item.status === 'inactive')
  );
}

export async function listInstitutesLive(params: {
  search?: string;
  status?: 'all' | 'active' | 'inactive';
  page?: number;
  limit?: number;
}): Promise<PaginatedLiveInstitutesResult> {
  const res = (await apiClient.get<LiveInstitute[]>('/super-admin/institutes', {
    params: {
      search: params.search?.trim() || undefined,
      status: params.status || 'all',
      page: params.page ?? 1,
      limit: params.limit ?? 10,
    },
  })) as ApiResponse<LiveInstitute[]> & { meta?: LivePaginationMeta };

  if (!res.success || !Array.isArray(res.data) || !res.data.every(isValidLiveInstitute)) {
    throw new ApiClientError(502, 'Received an invalid institute list response from the server.');
  }

  const meta: LivePaginationMeta =
    res.meta &&
    typeof res.meta.total === 'number' &&
    typeof res.meta.page === 'number' &&
    typeof res.meta.perPage === 'number' &&
    typeof res.meta.totalPages === 'number'
      ? res.meta
      : {
          total: res.data.length,
          page: params.page ?? 1,
          perPage: params.limit ?? 10,
          totalPages: 1,
        };

  return {
    items: res.data,
    meta,
  };
}

export async function getInstituteByIdLive(id: string): Promise<LiveInstitute> {
  const res = await apiClient.get<LiveInstitute>(`/super-admin/institutes/${id}`);
  if (!res.success || !isValidLiveInstitute(res.data)) {
    throw new ApiClientError(502, 'Received an invalid institute detail response from the server.');
  }
  return res.data;
}

export async function createInstituteLive(
  payload: InstituteMutationPayload
): Promise<LiveInstitute> {
  const res = await apiClient.post<LiveInstitute>('/super-admin/institutes', payload);
  if (!res.success || !isValidLiveInstitute(res.data)) {
    throw new ApiClientError(502, 'Received an invalid create institute response from the server.');
  }
  return res.data;
}

export async function updateInstituteLive(
  id: string,
  payload: Partial<InstituteMutationPayload>
): Promise<LiveInstitute> {
  const res = await apiClient.patch<LiveInstitute>(`/super-admin/institutes/${id}`, payload);
  if (!res.success || !isValidLiveInstitute(res.data)) {
    throw new ApiClientError(502, 'Received an invalid update institute response from the server.');
  }
  return res.data;
}

export async function updateInstituteStatusLive(
  id: string,
  status: 'active' | 'inactive'
): Promise<LiveInstitute> {
  const res = await apiClient.patch<LiveInstitute>(`/super-admin/institutes/${id}/status`, {
    status,
  });
  if (!res.success || !isValidLiveInstitute(res.data)) {
    throw new ApiClientError(502, 'Received an invalid institute status response from the server.');
  }
  return res.data;
}

export async function replaceInstituteDeanLive(
  instituteId: string,
  payload: DeanAccountPayload
): Promise<LiveInstitute> {
  const res = await apiClient.post<LiveInstitute>(
    `/super-admin/institutes/${instituteId}/dean/replace`,
    payload
  );
  if (!res.success || !isValidLiveInstitute(res.data)) {
    throw new ApiClientError(502, 'Received an invalid replace Dean response from the server.');
  }
  return res.data;
}

export async function updateInstituteDeanStatusLive(
  instituteId: string,
  status: 'active' | 'inactive'
): Promise<LiveInstitute> {
  const res = await apiClient.patch<LiveInstitute>(
    `/super-admin/institutes/${instituteId}/dean/status`,
    { status }
  );
  if (!res.success || !isValidLiveInstitute(res.data)) {
    throw new ApiClientError(502, 'Received an invalid Dean status response from the server.');
  }
  return res.data;
}

// ── Live Stage 4A Institute-Scoped TPO Management CRUD ───────────────────────

export interface LiveTpoInstituteSummary {
  id: string;
  code: string;
  name: string;
  status: 'active' | 'inactive';
}

export interface LiveTpoRecord {
  id: string;
  email: string;
  fullName: string;
  role: 'tpo';
  accountStatus: 'pending' | 'active' | 'inactive' | 'suspended';
  phone: string | null;
  designation: string | null;
  instituteId: string | null;
  institute: LiveTpoInstituteSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedLiveTposResult {
  items: LiveTpoRecord[];
  meta: LivePaginationMeta;
}

export interface CreateTpoPayload {
  fullName: string;
  email: string;
  instituteId: string;
  initialPassword: string;
  phone?: string | null;
  designation?: string | null;
}

export interface UpdateTpoPayload {
  fullName?: string;
  email?: string;
  instituteId?: string;
  phone?: string | null;
  designation?: string | null;
}

function isValidLiveTpo(payload: unknown): payload is LiveTpoRecord {
  if (!payload || typeof payload !== 'object') return false;
  const item = payload as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.email === 'string' &&
    typeof item.fullName === 'string' &&
    item.role === 'tpo' &&
    typeof item.accountStatus === 'string'
  );
}

export async function listTposLive(params: {
  search?: string;
  instituteId?: string;
  status?: 'all' | 'active' | 'inactive' | 'suspended';
  page?: number;
  limit?: number;
}): Promise<PaginatedLiveTposResult> {
  const res = (await apiClient.get<LiveTpoRecord[]>('/super-admin/tpos', {
    params: {
      search: params.search?.trim() || undefined,
      instituteId: params.instituteId && params.instituteId !== 'all' ? params.instituteId : 'all',
      status: params.status || 'all',
      page: params.page ?? 1,
      limit: params.limit ?? 10,
    },
  })) as ApiResponse<LiveTpoRecord[]> & { meta?: LivePaginationMeta };

  if (!res.success || !Array.isArray(res.data) || !res.data.every(isValidLiveTpo)) {
    throw new ApiClientError(502, 'Received an invalid TPO list response from the server.');
  }

  const meta: LivePaginationMeta =
    res.meta &&
    typeof res.meta.total === 'number' &&
    typeof res.meta.page === 'number' &&
    typeof res.meta.perPage === 'number' &&
    typeof res.meta.totalPages === 'number'
      ? res.meta
      : {
          total: res.data.length,
          page: params.page ?? 1,
          perPage: params.limit ?? 10,
          totalPages: 1,
        };

  return {
    items: res.data,
    meta,
  };
}

export async function getTpoByIdLive(id: string): Promise<LiveTpoRecord> {
  const res = await apiClient.get<LiveTpoRecord>(`/super-admin/tpos/${id}`);
  if (!res.success || !isValidLiveTpo(res.data)) {
    throw new ApiClientError(502, 'Received an invalid TPO detail response from the server.');
  }
  return res.data;
}

export async function createTpoLive(payload: CreateTpoPayload): Promise<LiveTpoRecord> {
  const res = await apiClient.post<LiveTpoRecord>('/super-admin/tpos', payload);
  if (!res.success || !isValidLiveTpo(res.data)) {
    throw new ApiClientError(502, 'Received an invalid create TPO response from the server.');
  }
  return res.data;
}

export async function updateTpoLive(
  id: string,
  payload: UpdateTpoPayload
): Promise<LiveTpoRecord> {
  const res = await apiClient.patch<LiveTpoRecord>(`/super-admin/tpos/${id}`, payload);
  if (!res.success || !isValidLiveTpo(res.data)) {
    throw new ApiClientError(502, 'Received an invalid update TPO response from the server.');
  }
  return res.data;
}

export async function updateTpoStatusLive(
  id: string,
  status: 'active' | 'inactive'
): Promise<LiveTpoRecord> {
  const res = await apiClient.patch<LiveTpoRecord>(`/super-admin/tpos/${id}/status`, {
    status,
  });
  if (!res.success || !isValidLiveTpo(res.data)) {
    throw new ApiClientError(502, 'Received an invalid TPO status update response from the server.');
  }
  return res.data;
}
