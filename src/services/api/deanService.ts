import { apiClient } from '@/services/api/apiClient';

export interface DeanOverviewData {
  institute: {
    id: string;
    code: string;
    name: string;
    city: string | null;
    state: string | null;
    status: 'active' | 'inactive';
  };
  metrics: {
    departments: number;
    hods: number;
    faculty: number;
    students: number;
    tpos: { active: number; inactive: number; total: number };
    applications: number;
    activeAssignments: number;
  };
}

export interface DeanDepartmentRecord {
  id: string;
  code: string;
  name: string;
  program: string;
  headOfDepartment: { id: string; fullName: string; email: string; accountStatus: string } | null;
  _count: { students: number; facultyMembers: number };
}

export interface DeanTpoRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  designation: string | null;
  accountStatus: 'active' | 'inactive' | 'pending' | 'suspended';
  instituteId: string;
  createdAt: string;
  updatedAt: string;
}

export async function fetchDeanOverview(): Promise<DeanOverviewData> {
  const res = await apiClient.get<DeanOverviewData>('/dean/overview');
  if (!res.data) throw new Error('Invalid overview response.');
  return res.data;
}

export async function fetchDeanDepartments(): Promise<DeanDepartmentRecord[]> {
  const res = await apiClient.get<DeanDepartmentRecord[]>('/dean/departments');
  return Array.isArray(res.data) ? res.data : [];
}

export interface DeanHodRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  accountStatus: string;
  headOfDepartments: Array<{ id: string; code: string; name: string }>;
  createdAt: string;
}

export interface DeanFacultyRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  designation: string | null;
  accountStatus: string;
  facultyProfile: {
    facultyId: string;
    department: { id: string; code: string; name: string };
  } | null;
  createdAt: string;
}

export async function fetchDeanHods(): Promise<DeanHodRecord[]> {
  const res = await apiClient.get<DeanHodRecord[]>('/dean/hods');
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchDeanFaculty(): Promise<DeanFacultyRecord[]> {
  const res = await apiClient.get<DeanFacultyRecord[]>('/dean/faculty');
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchDeanTpos(): Promise<DeanTpoRecord[]> {
  const res = await apiClient.get<DeanTpoRecord[]>('/dean/tpos');
  return Array.isArray(res.data) ? res.data : [];
}

export async function createDeanTpo(payload: {
  fullName: string;
  email: string;
  password: string;
  phone?: string | null;
  designation?: string | null;
}): Promise<DeanTpoRecord> {
  const res = await apiClient.post<DeanTpoRecord>('/dean/tpos', payload);
  if (!res.data) throw new Error('Failed to create TPO account.');
  return res.data;
}

export async function updateDeanTpo(
  id: string,
  payload: { fullName?: string; phone?: string | null; designation?: string | null }
): Promise<DeanTpoRecord> {
  const res = await apiClient.patch<DeanTpoRecord>(`/dean/tpos/${id}`, payload);
  if (!res.data) throw new Error('Failed to update TPO account.');
  return res.data;
}

export async function updateDeanTpoStatus(
  id: string,
  status: 'active' | 'inactive'
): Promise<DeanTpoRecord> {
  const res = await apiClient.patch<DeanTpoRecord>(`/dean/tpos/${id}/status`, { status });
  if (!res.data) throw new Error('Failed to update TPO status.');
  return res.data;
}
