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
  };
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
  title: string;
  description: string;
  industryDomain: string;
  location: string;
  workMode: string;
  internshipType: string;
  duration: string;
  stipend: string;
  eligibility: string;
  vacancies: number;
  skills: string[];
  applicationDeadline: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
  companyName: string;
  instituteApplicationCount: number;
}

export interface TpoApplicationRecord {
  id: string;
  status: string;
  appliedAt: string;
  updatedAt: string;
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

export async function fetchTpoDrives(search?: string): Promise<TpoDriveRecord[]> {
  const res = await apiClient.get<TpoDriveRecord[]>('/tpo/drives', {
    params: search ? { search } : undefined,
  });
  if (!res.success || !Array.isArray(res.data)) {
    throw new ApiClientError(
      500,
      res.message || 'Unable to load placement drives.'
    );
  }
  return res.data;
}

export async function fetchTpoApplications(params?: {
  search?: string;
  status?: string;
}): Promise<TpoApplicationRecord[]> {
  const res = await apiClient.get<TpoApplicationRecord[]>('/tpo/applications', {
    params: {
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.status && params.status !== 'all' ? { status: params.status } : {}),
    },
  });
  if (!res.success || !Array.isArray(res.data)) {
    throw new ApiClientError(
      500,
      res.message || 'Unable to load student applications.'
    );
  }
  return res.data;
}

export async function fetchTpoNotifications(): Promise<TpoNotificationRecord[]> {
  const res = await apiClient.get<TpoNotificationRecord[]>('/notifications');
  if (!res.success || !Array.isArray(res.data)) {
    throw new ApiClientError(
      500,
      res.message || 'Unable to load notifications.'
    );
  }
  return res.data;
}
