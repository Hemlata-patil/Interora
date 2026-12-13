import { apiClient } from './apiClient';
import { getCachedCurrentUser } from './backendService';

const HOD_CACHE_KEY = 'interora_hod_cache_v1';
const HOD_CACHE_TTL_MS = 30_000;
const HOD_STALE_REVALIDATE_MS = 10_000;

interface CacheItem<T> {
  data: T;
  timestamp: number;
  userId?: string;
}

type HodCacheStore = Record<string, CacheItem<unknown>>;

const memoryCache = new Map<string, CacheItem<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

function getActiveUserId(): string | undefined {
  return getCachedCurrentUser()?.id;
}

function readStorageStore(): HodCacheStore {
  try {
    const raw = sessionStorage.getItem(HOD_CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as HodCacheStore;
  } catch {
    return {};
  }
}

function writeStorageStore(store: HodCacheStore): void {
  try {
    sessionStorage.setItem(HOD_CACHE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or serialization errors
  }
}

function getCacheEntry<T>(key: string): CacheItem<T> | null {
  const userId = getActiveUserId();
  const mem = memoryCache.get(key) as CacheItem<T> | undefined;
  if (mem && (!userId || !mem.userId || mem.userId === userId)) {
    if (Date.now() - mem.timestamp < HOD_CACHE_TTL_MS) {
      return mem;
    }
  }

  const store = readStorageStore();
  const stored = store[key] as CacheItem<T> | undefined;
  if (stored && (!userId || !stored.userId || stored.userId === userId)) {
    if (Date.now() - stored.timestamp < HOD_CACHE_TTL_MS) {
      memoryCache.set(key, stored);
      return stored;
    }
  }

  return null;
}

function setCacheEntry<T>(key: string, data: T): void {
  const item: CacheItem<T> = {
    data,
    timestamp: Date.now(),
    userId: getActiveUserId(),
  };
  memoryCache.set(key, item);
  const store = readStorageStore();
  store[key] = item;
  writeStorageStore(store);
}

export function getCachedHodResource<T>(key: string): T | null {
  return getCacheEntry<T>(key)?.data ?? null;
}

export function isHodResourceStale(key: string): boolean {
  const entry = getCacheEntry<unknown>(key);
  if (!entry) return true;
  return Date.now() - entry.timestamp > HOD_STALE_REVALIDATE_MS;
}

export function invalidateHodClientCache(keys?: string[]): void {
  if (!keys) {
    memoryCache.clear();
    try {
      sessionStorage.removeItem(HOD_CACHE_KEY);
    } catch {
      // Ignore
    }
    return;
  }

  const store = readStorageStore();
  for (const key of keys) {
    memoryCache.delete(key);
    delete store[key];
  }
  writeStorageStore(store);
}

async function fetchWithCache<T>(
  key: string,
  path: string,
  forceRefresh = false
): Promise<T> {
  if (!forceRefresh) {
    const cached = getCacheEntry<T>(key);
    if (cached && Date.now() - cached.timestamp < HOD_STALE_REVALIDATE_MS) {
      return cached.data;
    }
  }

  const inflightKey = forceRefresh ? `${key}:refresh` : key;
  const existing = inflightRequests.get(inflightKey);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = (async () => {
    try {
      const response = await apiClient.get<T>(path, {
        params: forceRefresh ? { refresh: 'true' } : undefined,
      });
      const data = response.data as T;
      if (data !== undefined) {
        setCacheEntry(key, data);
      }
      return data;
    } finally {
      inflightRequests.delete(inflightKey);
    }
  })();

  inflightRequests.set(inflightKey, promise);
  return promise;
}

export interface HodOverviewResponse<TMetrics = any, TStudent = any, TFaculty = any, TInternship = any> {
  metrics: TMetrics;
  students: TStudent[];
  faculty: TFaculty[];
  internships: TInternship[];
}

export async function fetchHodOverview<
  TMetrics = any,
  TStudent = any,
  TFaculty = any,
  TInternship = any,
>(forceRefresh = false): Promise<HodOverviewResponse<TMetrics, TStudent, TFaculty, TInternship>> {
  const inflightKey = forceRefresh ? 'overview:refresh' : 'overview';
  const existing = inflightRequests.get(inflightKey);
  if (existing) {
    return existing as Promise<HodOverviewResponse<TMetrics, TStudent, TFaculty, TInternship>>;
  }

  const promise = (async () => {
    try {
      const response = await apiClient.get<
        HodOverviewResponse<TMetrics, TStudent, TFaculty, TInternship>
      >('/hod/overview', {
        params: forceRefresh ? { refresh: 'true' } : undefined,
      });
      const overview = response.data!;
      if (overview.metrics !== undefined) setCacheEntry('dashboard', overview.metrics);
      if (overview.students !== undefined) setCacheEntry('students', overview.students);
      if (overview.faculty !== undefined) setCacheEntry('faculty', overview.faculty);
      if (overview.internships !== undefined) setCacheEntry('internships', overview.internships);
      return overview;
    } finally {
      inflightRequests.delete(inflightKey);
    }
  })();

  inflightRequests.set(inflightKey, promise);
  return promise;
}

export function fetchHodDashboardMetrics<T = any>(forceRefresh = false): Promise<T> {
  return fetchWithCache<T>('dashboard', '/hod/dashboard', forceRefresh);
}

export function fetchHodStudents<T = any[]>(forceRefresh = false): Promise<T> {
  return fetchWithCache<T>('students', '/hod/students', forceRefresh);
}

export function fetchHodFaculty<T = any[]>(forceRefresh = false): Promise<T> {
  return fetchWithCache<T>('faculty', '/hod/faculty', forceRefresh);
}

export function fetchHodInternships<T = any[]>(forceRefresh = false): Promise<T> {
  return fetchWithCache<T>('internships', '/hod/internships', forceRefresh);
}

export function fetchHodProgress<T = any[]>(forceRefresh = false): Promise<T> {
  return fetchWithCache<T>('progress', '/hod/progress', forceRefresh);
}

export async function createHodFaculty(payload: {
  name: string;
  email: string;
  designation?: string;
  phone?: string;
  password: string;
}) {
  const res = await apiClient.post('/hod/faculty', payload);
  invalidateHodClientCache(['faculty', 'dashboard']);
  return res;
}

export async function updateHodFacultyStatus(facultyId: string, status: 'active' | 'inactive') {
  const res = await apiClient.patch(`/hod/faculty/${facultyId}/status`, { status });
  invalidateHodClientCache(['faculty', 'dashboard']);
  return res;
}

export async function assignHodFaculty(studentId: string, facultyId: string) {
  const res = await apiClient.post<{ message: string }>('/hod/faculty-assignment', {
    studentId,
    facultyId,
  });
  invalidateHodClientCache(['students', 'dashboard', 'progress']);
  return res;
}

export async function bulkAssignHodFaculty<T = any>(payload: {
  studentIds: string[];
  facultyId: string;
  reassignExisting: boolean;
}) {
  const res = await apiClient.post<T>('/hod/bulk-faculty-assignment', payload);
  invalidateHodClientCache(['students', 'dashboard', 'progress']);
  return res;
}
