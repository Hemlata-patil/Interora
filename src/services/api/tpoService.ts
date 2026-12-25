import { apiClient, ApiClientError } from '@/services/api/apiClient';

export interface TpoInstituteInfo {
  id: string;
  code: string;
  name: string;
  domain?: string | null;
  city?: string | null;
  state?: string | null;
  status: string;
}

export interface TpoProfileData {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  designation?: string | null;
  role: 'tpo';
  accountStatus: string;
  instituteId: string;
  avatarUrl?: string | null;
  institute: TpoInstituteInfo | null;
}

export interface TpoOverviewData {
  institute: TpoInstituteInfo | null;
  metrics: {
    totalStudents: number;
    eligibleStudents: number;
    activeDrives: number;
    totalApplications: number;
    studentsPlaced: number;
    placementPercentage: number;
  };
}

export interface TpoCompanyOption {
  id: string;
  companyName: string;
  industryDomain: string;
}

export interface TpoStudentRecord {
  id: string;
  studentId: string;
  fullName: string;
  email: string;
  accountStatus: string;
  course: string;
  batchYear: string;
  batchDivision: string;
  currentSemester: string;
  cgpa: number | null;
  skills: string[];
  department: { id: string; code: string; name: string };
  applicationCount: number;
  isEligible: boolean;
  isPlaced: boolean;
}

export interface TpoDriveRecord {
  id: string;
  companyId: string;
  title: string;
  description: string;
  industryDomain: string;
  location: string;
  workMode: 'on_site' | 'remote' | 'hybrid';
  internshipType: 'full_time' | 'part_time';
  duration: string;
  stipend: string;
  eligibility: string;
  vacancies: number;
  skills: string[];
  applicationDeadline: string | null;
  startDate: string | null;
  endDate: string | null;
  status: 'draft' | 'open' | 'closed' | 'archived';
  companyName: string;
  instituteApplicationCount: number;
}

export interface TpoDrivePayload {
  companyId: string;
  title: string;
  description: string;
  industryDomain: string;
  location: string;
  workMode: 'on_site' | 'remote' | 'hybrid';
  internshipType: 'full_time' | 'part_time';
  duration: string;
  stipend: string;
  eligibility: string;
  vacancies: number;
  skills: string[];
  applicationDeadline?: string | null;
  status?: 'draft' | 'open';
}

export interface TpoApplicationRecord {
  id: string;
  status: string;
  appliedAt: string;
  updatedAt: string;
  companyRemarks: string | null;
  facultyRating: number | null;
  allocatorMatchScore: number | null;
  studentName: string;
  studentEmail: string;
  studentCode: string;
  departmentCode: string;
  internshipId: string;
  internshipTitle: string;
  companyName: string;
  stipend: string;
  location: string;
}

export interface TpoNotificationRecord {
  id: string;
  title: string;
  message: string;
  category?: string;
  priority?: string;
  read?: boolean;
  createdAt?: string;
}

export interface TpoAnnouncementRecord {
  id: string;
  title: string;
  message: string;
  priority: string;
  recipientCount: number;
  departmentId: string | null;
  createdAt: string;
}

export async function fetchTpoOverview(): Promise<TpoOverviewData> {
  const res = await apiClient.get<TpoOverviewData>('/tpo/overview');
  if (!res.success || !res.data) {
    throw new ApiClientError(500, res.message || 'Unable to load TPO overview.');
  }
  return res.data;
}

export async function fetchTpoProfile(): Promise<TpoProfileData> {
  const res = await apiClient.get<TpoProfileData>('/tpo/profile');
  if (!res.success || !res.data) {
    throw new ApiClientError(500, res.message || 'Unable to load TPO profile.');
  }
  return res.data;
}

export async function fetchTpoCompanies(): Promise<TpoCompanyOption[]> {
  const res = await apiClient.get<TpoCompanyOption[]>('/tpo/companies');
  if (!res.success || !Array.isArray(res.data)) {
    throw new ApiClientError(500, res.message || 'Unable to load approved companies.');
  }
  return res.data;
}

export async function fetchTpoStudents(params?: {
  search?: string;
  departmentId?: string;
}): Promise<TpoStudentRecord[]> {
  const res = await apiClient.get<TpoStudentRecord[]>('/tpo/students', {
    params: {
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.departmentId && params.departmentId !== 'all'
        ? { departmentId: params.departmentId }
        : {}),
    },
  });
  if (!res.success || !Array.isArray(res.data)) {
    throw new ApiClientError(500, res.message || 'Unable to load students.');
  }
  return res.data;
}

export async function fetchTpoDrives(params?: {
  search?: string;
  status?: string;
}): Promise<TpoDriveRecord[]> {
  const res = await apiClient.get<TpoDriveRecord[]>('/tpo/drives', {
    params: {
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.status && params.status !== 'all' ? { status: params.status } : {}),
    },
  });
  if (!res.success || !Array.isArray(res.data)) {
    throw new ApiClientError(500, res.message || 'Unable to load placement drives.');
  }
  return res.data;
}

export async function createTpoDrive(payload: TpoDrivePayload): Promise<TpoDriveRecord> {
  const res = await apiClient.post<TpoDriveRecord>('/tpo/drives', payload);
  if (!res.success || !res.data) {
    throw new ApiClientError(400, res.message || 'Unable to create placement drive.');
  }
  return res.data;
}

export async function updateTpoDrive(
  id: string,
  payload: Partial<Omit<TpoDrivePayload, 'companyId' | 'status'>>
): Promise<TpoDriveRecord> {
  const res = await apiClient.patch<TpoDriveRecord>(`/tpo/drives/${id}`, payload);
  if (!res.success || !res.data) {
    throw new ApiClientError(400, res.message || 'Unable to update placement drive.');
  }
  return res.data;
}

export async function updateTpoDriveStatus(
  id: string,
  status: 'draft' | 'open' | 'closed' | 'archived'
): Promise<{ id: string; status: string; title: string }> {
  const res = await apiClient.patch<{ id: string; status: string; title: string }>(
    `/tpo/drives/${id}/status`,
    { status }
  );
  if (!res.success || !res.data) {
    throw new ApiClientError(400, res.message || 'Unable to update drive status.');
  }
  return res.data;
}

export async function fetchTpoApplications(params?: {
  search?: string;
  status?: string;
  driveId?: string;
}): Promise<TpoApplicationRecord[]> {
  const res = await apiClient.get<TpoApplicationRecord[]>('/tpo/applications', {
    params: {
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.status && params.status !== 'all' ? { status: params.status } : {}),
      ...(params?.driveId && params.driveId !== 'all' ? { driveId: params.driveId } : {}),
    },
  });
  if (!res.success || !Array.isArray(res.data)) {
    throw new ApiClientError(500, res.message || 'Unable to load student applications.');
  }
  return res.data;
}

export async function updateTpoApplicationStatus(
  id: string,
  status: 'shortlisted' | 'selected' | 'rejected',
  remarks?: string
): Promise<{ id: string; status: string; companyRemarks: string | null }> {
  const res = await apiClient.patch<{ id: string; status: string; companyRemarks: string | null }>(
    `/tpo/applications/${id}/status`,
    { status, ...(remarks ? { remarks } : {}) }
  );
  if (!res.success || !res.data) {
    throw new ApiClientError(400, res.message || 'Unable to update application status.');
  }
  return res.data;
}

export async function fetchTpoNotifications(): Promise<TpoNotificationRecord[]> {
  const res = await apiClient.get<TpoNotificationRecord[]>('/notifications');
  if (!res.success || !Array.isArray(res.data)) {
    throw new ApiClientError(500, res.message || 'Unable to load notifications.');
  }
  return res.data;
}

export async function fetchTpoAnnouncements(): Promise<TpoAnnouncementRecord[]> {
  const res = await apiClient.get<TpoAnnouncementRecord[]>('/tpo/announcements');
  if (!res.success || !Array.isArray(res.data)) {
    throw new ApiClientError(500, res.message || 'Unable to load announcements.');
  }
  return res.data;
}

export async function createTpoAnnouncement(payload: {
  title: string;
  message: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
}): Promise<TpoAnnouncementRecord> {
  const res = await apiClient.post<TpoAnnouncementRecord>('/tpo/announcements', payload);
  if (!res.success || !res.data) {
    throw new ApiClientError(400, res.message || 'Unable to send announcement.');
  }
  return res.data;
}

// ── Stage 7: TPO Team Management ─────────────────────────────────────────────

export type TpoTeamSubRole = 'tpo_coordinator' | 'tpo_staff' | 'tpo_viewer';

export interface TpoTeamMemberRecord {
  id: string;
  fullName: string;
  email: string;
  role: 'tpo' | TpoTeamSubRole;
  accountStatus: string;
  phone: string | null;
  designation: string | null;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TpoTeamActivityRecord {
  id: string;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export async function fetchTpoTeam(params?: {
  search?: string;
  role?: string;
  status?: string;
}): Promise<TpoTeamMemberRecord[]> {
  const res = await apiClient.get<TpoTeamMemberRecord[]>('/tpo/team', {
    params: {
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.role && params.role !== 'all' ? { role: params.role } : {}),
      ...(params?.status && params.status !== 'all' ? { status: params.status } : {}),
    },
  });
  if (!res.success || !Array.isArray(res.data)) {
    throw new ApiClientError(500, res.message || 'Unable to load TPO team members.');
  }
  return res.data;
}

export async function fetchTpoTeamActivity(): Promise<TpoTeamActivityRecord[]> {
  const res = await apiClient.get<TpoTeamActivityRecord[]>('/tpo/team/activity');
  if (!res.success || !Array.isArray(res.data)) {
    throw new ApiClientError(500, res.message || 'Unable to load team activity.');
  }
  return res.data;
}

export async function createTpoTeamMember(payload: {
  fullName: string;
  email: string;
  password: string;
  role: TpoTeamSubRole;
  phone?: string;
  designation?: string;
}): Promise<TpoTeamMemberRecord> {
  const res = await apiClient.post<TpoTeamMemberRecord>('/tpo/team', payload);
  if (!res.success || !res.data) {
    throw new ApiClientError(400, res.message || 'Unable to create team member.');
  }
  return res.data;
}

export async function updateTpoTeamMember(
  id: string,
  payload: {
    fullName?: string;
    role?: TpoTeamSubRole;
    phone?: string | null;
    designation?: string | null;
  }
): Promise<TpoTeamMemberRecord> {
  const res = await apiClient.patch<TpoTeamMemberRecord>(`/tpo/team/${id}`, payload);
  if (!res.success || !res.data) {
    throw new ApiClientError(400, res.message || 'Unable to update team member.');
  }
  return res.data;
}

export async function updateTpoTeamMemberStatus(
  id: string,
  status: 'active' | 'inactive'
): Promise<TpoTeamMemberRecord> {
  const res = await apiClient.patch<TpoTeamMemberRecord>(`/tpo/team/${id}/status`, { status });
  if (!res.success || !res.data) {
    throw new ApiClientError(400, res.message || 'Unable to update team member status.');
  }
  return res.data;
}
