import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  fetchHodOverview,
  fetchHodDashboardMetrics,
  fetchHodStudents,
  fetchHodFaculty,
  fetchHodInternships,
  getCachedHodResource,
  isHodResourceStale,
} from '@/services/api/hodService';
import {
  Users,
  GraduationCap,
  Briefcase,
  UserCheck,
  AlertCircle,
  RefreshCw,
  Search,
  ExternalLink,
  Building2,
  PieChart,
  BarChart2,
} from 'lucide-react';

// ─────────────────────────────────────────────────────────────────────────────
// Real API Data Types
// ─────────────────────────────────────────────────────────────────────────────

interface HodDashboardMetrics {
  totalFaculty: number;
  totalStudents: number;
  unassignedStudents: number;
  assignedStudents: number;
  totalInterns: number;
  activeInternships: number;
  departmentName: string;
}

interface FacultyRecord {
  id: string;
  facultyId: string;
  departmentId: string;
  designation: string;
  cabinLocation?: string | null;
  officePhone?: string | null;
  profile: {
    fullName: string;
    email: string;
    accountStatus: 'active' | 'inactive' | 'pending' | 'suspended';
  };
}

interface FacultyMapping {
  id: string;
  facultyId: string;
  studentId: string;
  assignedAt: string;
  status: string; // e.g. "Active"
  faculty?: {
    id: string;
    facultyId: string;
    designation: string;
    profile?: { fullName: string };
  };
}

interface StudentRecord {
  id: string;
  studentId: string;
  departmentId: string;
  course: string;
  batchYear: string;
  batchDivision: string;
  currentSemester: string;
  profile: {
    fullName: string;
    email: string;
  };
  facultyMappings?: FacultyMapping[];
}

interface InternshipRecord {
  id: string;
  applicationId: string;
  studentId: string;
  companyId: string;
  internshipId: string;
  startDate: string;
  endDate: string;
  status: 'upcoming' | 'active' | 'completed' | 'terminated' | 'suspended';
  student: {
    id?: string;
    studentId?: string;
    profile: {
      fullName: string;
      email: string;
    };
  };
  company: {
    companyName: string;
    industryDomain: string;
  };
  facultyMentor?: {
    profile?: {
      fullName: string;
    };
  };
}

interface SectionState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Reusable Centered SVG Donut Chart with Balanced Legend Grid
// ─────────────────────────────────────────────────────────────────────────────

interface DonutSegment {
  label: string;
  count: number;
  color: string;
}

const SvgDonutChart: React.FC<{
  segments: DonutSegment[];
  totalLabel: string;
  totalValue: number;
  size?: number;
}> = ({ segments, totalLabel, totalValue, size = 136 }) => {
  const radius = 54;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  if (totalValue <= 0) {
    return (
      <div className="flex flex-col items-center justify-center p-4 text-center my-auto">
        <div className="relative w-28 h-28 flex items-center justify-center">
          <svg className="w-full h-full transform -rotate-90" viewBox="0 0 140 140">
            <circle
              cx="70"
              cy="70"
              r={radius}
              stroke="#e2e8f0"
              strokeWidth={strokeWidth}
              fill="transparent"
            />
          </svg>
          <div className="absolute text-center">
            <span className="text-lg font-bold text-slate-400">0</span>
            <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">Empty</p>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">No records found</p>
      </div>
    );
  }

  let accumulatedPercent = 0;

  return (
    <div className="flex flex-col items-center w-full justify-between h-full">
      {/* Centered Donut */}
      <div className="relative flex items-center justify-center my-2" style={{ width: size, height: size }}>
        <svg className="w-full h-full transform -rotate-90" viewBox="0 0 140 140">
          <circle
            cx="70"
            cy="70"
            r={radius}
            stroke="#f1f5f9"
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          {segments.map((seg, idx) => {
            if (seg.count <= 0) return null;
            const pct = seg.count / totalValue;
            const strokeDashoffset = circumference * (1 - pct);
            const rotationOffset = accumulatedPercent * 360;
            accumulatedPercent += pct;

            return (
              <circle
                key={idx}
                cx="70"
                cy="70"
                r={radius}
                stroke={seg.color}
                strokeWidth={strokeWidth}
                fill="transparent"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                style={{
                  transformOrigin: '50% 50%',
                  transform: `rotate(${rotationOffset}deg)`,
                  transition: 'stroke-dashoffset 0.6s ease',
                }}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
          <span className="text-xl font-bold text-slate-900 leading-none">{totalValue}</span>
          <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mt-1">
            {totalLabel}
          </span>
        </div>
      </div>

      {/* Structured Balanced Legend Grid */}
      <div className="grid grid-cols-2 gap-2 w-full pt-3 border-t border-slate-100 mt-auto">
        {segments.map((seg, idx) => {
          const pct = totalValue > 0 ? Math.round((seg.count / totalValue) * 100) : 0;
          return (
            <div
              key={idx}
              className="flex items-center justify-between p-2 rounded-lg bg-slate-50/80 border border-slate-100 text-xs"
            >
              <div className="flex items-center space-x-1.5 min-w-0 pr-1">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="font-medium text-slate-700 truncate capitalize text-[11px]">
                  {seg.label}
                </span>
              </div>
              <div className="flex items-center space-x-1 shrink-0 font-semibold text-slate-900 text-[11px]">
                <span>{seg.count}</span>
                <span className="text-slate-400 font-normal text-[10px]">({pct}%)</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Section Error / Loading States
// ─────────────────────────────────────────────────────────────────────────────

const SectionErrorState: React.FC<{
  title: string;
  error: string;
  onRetry: () => void;
}> = ({ title, error, onRetry }) => (
  <div className="p-5 rounded-xl border border-rose-200 bg-rose-50/50 flex flex-col items-center justify-center text-center space-y-2 h-full my-auto">
    <AlertCircle className="w-5 h-5 text-rose-500" />
    <h4 className="text-xs font-semibold text-rose-900">{title} Failed to Load</h4>
    <p className="text-[11px] text-rose-600 max-w-xs">{error}</p>
    <button
      onClick={onRetry}
      className="mt-1 inline-flex items-center gap-1.5 px-3 py-1 bg-rose-600 text-white text-xs font-medium rounded-lg hover:bg-rose-700 transition"
    >
      <RefreshCw className="w-3 h-3" />
      Retry
    </button>
  </div>
);

const SectionLoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="animate-pulse space-y-3 p-3 w-full my-auto">
    <div className="h-4 bg-slate-200 rounded w-1/3 mx-auto"></div>
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-7 bg-slate-100 rounded w-full"></div>
    ))}
  </div>
);

// ─────────────────────────────────────────────────────────────────────────────
// Main HOD Dashboard Component
// ─────────────────────────────────────────────────────────────────────────────

export const HodDashboard: React.FC = () => {
  const cachedMetrics = getCachedHodResource<HodDashboardMetrics>('dashboard');
  const cachedStudents = getCachedHodResource<StudentRecord[]>('students');
  const cachedFaculty = getCachedHodResource<FacultyRecord[]>('faculty');
  const cachedInternships = getCachedHodResource<InternshipRecord[]>('internships');

  // Independent section states (pre-hydrated from safe cache for instant navigation)
  const [metricsState, setMetricsState] = useState<SectionState<HodDashboardMetrics>>({
    data: cachedMetrics,
    loading: !cachedMetrics,
    error: null,
  });

  const [studentsState, setStudentsState] = useState<SectionState<StudentRecord[]>>({
    data: cachedStudents,
    loading: !cachedStudents,
    error: null,
  });

  const [facultyState, setFacultyState] = useState<SectionState<FacultyRecord[]>>({
    data: cachedFaculty,
    loading: !cachedFaculty,
    error: null,
  });

  const [internshipsState, setInternshipsState] = useState<SectionState<InternshipRecord[]>>({
    data: cachedInternships,
    loading: !cachedInternships,
    error: null,
  });

  // Client-side search for students overview table
  const [studentSearch, setStudentSearch] = useState('');

  // ── Data Fetchers (Single overview call + independent single-section retries) ──

  const fetchOverview = async (forceRefresh = false) => {
    if (forceRefresh) {
      setMetricsState((prev) => ({ ...prev, loading: !prev.data, error: null }));
      setStudentsState((prev) => ({ ...prev, loading: !prev.data, error: null }));
      setFacultyState((prev) => ({ ...prev, loading: !prev.data, error: null }));
      setInternshipsState((prev) => ({ ...prev, loading: !prev.data, error: null }));
    }

    try {
      const overview = await fetchHodOverview<
        HodDashboardMetrics,
        StudentRecord,
        FacultyRecord,
        InternshipRecord
      >(forceRefresh);

      setMetricsState({ data: overview.metrics, loading: false, error: null });
      setStudentsState({ data: overview.students || [], loading: false, error: null });
      setFacultyState({ data: overview.faculty || [], loading: false, error: null });
      setInternshipsState({ data: overview.internships || [], loading: false, error: null });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch dashboard data.';
      setMetricsState((prev) =>
        prev.data ? { ...prev, loading: false } : { data: null, loading: false, error: message }
      );
      setStudentsState((prev) =>
        prev.data ? { ...prev, loading: false } : { data: null, loading: false, error: message }
      );
      setFacultyState((prev) =>
        prev.data ? { ...prev, loading: false } : { data: null, loading: false, error: message }
      );
      setInternshipsState((prev) =>
        prev.data ? { ...prev, loading: false } : { data: null, loading: false, error: message }
      );
    }
  };

  const fetchMetrics = async () => {
    setMetricsState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const data = await fetchHodDashboardMetrics<HodDashboardMetrics>(true);
      if (data) {
        setMetricsState({ data, loading: false, error: null });
      } else {
        setMetricsState({ data: null, loading: false, error: 'No data returned from server.' });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch dashboard metrics.';
      setMetricsState({ data: null, loading: false, error: message });
    }
  };

  const fetchStudents = async () => {
    setStudentsState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const data = await fetchHodStudents<StudentRecord[]>(true);
      setStudentsState({
        data: data || [],
        loading: false,
        error: null,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch department students.';
      setStudentsState({ data: null, loading: false, error: message });
    }
  };

  const fetchFaculty = async () => {
    setFacultyState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const data = await fetchHodFaculty<FacultyRecord[]>(true);
      setFacultyState({
        data: data || [],
        loading: false,
        error: null,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch department faculty.';
      setFacultyState({ data: null, loading: false, error: message });
    }
  };

  const fetchInternships = async () => {
    setInternshipsState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const data = await fetchHodInternships<InternshipRecord[]>(true);
      setInternshipsState({
        data: data || [],
        loading: false,
        error: null,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch department internships.';
      setInternshipsState({ data: null, loading: false, error: message });
    }
  };

  useEffect(() => {
    const hasAllCached = Boolean(
      cachedMetrics && cachedStudents && cachedFaculty && cachedInternships
    );
    const anyStale =
      !hasAllCached ||
      isHodResourceStale('dashboard') ||
      isHodResourceStale('students') ||
      isHodResourceStale('faculty') ||
      isHodResourceStale('internships');

    if (anyStale) {
      fetchOverview(false);
    }
  }, []);

  // ── Business Logic & Workload Derivation ───────────────────────────────────

  // Faculty workload map: facultyId -> assigned active student count
  // Respects active mappings (mapping.status === 'Active' or valid active mapping)
  const facultyWorkloadMap = useMemo<Map<string, number> | null>(() => {
    if (!studentsState.data) return null;
    const map = new Map<string, number>();

    studentsState.data.forEach((student) => {
      if (student.facultyMappings && student.facultyMappings.length > 0) {
        student.facultyMappings.forEach((m) => {
          const isActive = !m.status || m.status.toLowerCase() === 'active';
          if (isActive && m.facultyId) {
            map.set(m.facultyId, (map.get(m.facultyId) || 0) + 1);
          }
        });
      }
    });

    return map;
  }, [studentsState.data]);

  // Max workload for bar chart scaling
  const maxFacultyWorkload = useMemo(() => {
    if (!facultyState.data || !facultyWorkloadMap) return 1;
    let max = 1;
    facultyState.data.forEach((f) => {
      const count = facultyWorkloadMap.get(f.id) || 0;
      if (count > max) max = count;
    });
    return Math.max(max, 4); // minimum upper baseline of 4 for natural visual proportion
  }, [facultyState.data, facultyWorkloadMap]);

  // Dynamic Internship Status counts from real database records
  const internshipStatusBreakdown = useMemo(() => {
    if (!internshipsState.data) return null;

    const counts: Record<string, number> = {};
    internshipsState.data.forEach((item) => {
      const statusKey = item.status ? item.status.toLowerCase() : 'unknown';
      counts[statusKey] = (counts[statusKey] || 0) + 1;
    });

    // Color mappings tailored to Interora theme
    const colorMap: Record<string, string> = {
      active: '#6366f1', // Indigo / Purple
      completed: '#10b981', // Emerald
      upcoming: '#3b82f6', // Blue
      terminated: '#ef4444', // Red
      suspended: '#f59e0b', // Amber
    };

    const segments: DonutSegment[] = Object.entries(counts).map(([status, count]) => ({
      label: status.replace('_', ' '),
      count,
      color: colorMap[status] || '#94a3b8',
    }));

    return {
      segments,
      total: internshipsState.data.length,
    };
  }, [internshipsState.data]);

  // Student Assignment counts: prefer calculated from student records if available, otherwise backend metrics
  const studentAssignmentBreakdown = useMemo(() => {
    if (studentsState.data) {
      let assigned = 0;
      let unassigned = 0;

      studentsState.data.forEach((s) => {
        const hasActiveMapping =
          s.facultyMappings &&
          s.facultyMappings.some((m) => !m.status || m.status.toLowerCase() === 'active');
        if (hasActiveMapping) assigned++;
        else unassigned++;
      });

      return {
        total: studentsState.data.length,
        assigned,
        unassigned,
        segments: [
          { label: 'Assigned', count: assigned, color: '#6366f1' },
          { label: 'Unassigned', count: unassigned, color: '#f59e0b' },
        ],
      };
    }

    if (metricsState.data) {
      const { totalStudents, assignedStudents, unassignedStudents } = metricsState.data;
      return {
        total: totalStudents,
        assigned: assignedStudents,
        unassigned: unassignedStudents,
        segments: [
          { label: 'Assigned', count: assignedStudents, color: '#6366f1' },
          { label: 'Unassigned', count: unassignedStudents, color: '#f59e0b' },
        ],
      };
    }

    return null;
  }, [studentsState.data, metricsState.data]);

  // Filtered students for quick table preview
  const filteredStudents = useMemo(() => {
    if (!studentsState.data) return [];
    if (!studentSearch.trim()) return studentsState.data.slice(0, 7);

    const q = studentSearch.toLowerCase();
    return studentsState.data
      .filter(
        (s) =>
          s.profile.fullName.toLowerCase().includes(q) ||
          s.studentId.toLowerCase().includes(q) ||
          s.course.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [studentsState.data, studentSearch]);

  const departmentName = metricsState.data?.departmentName || 'Department';

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-7xl mx-auto">
      {/* ── HEADER ────────────────────────────────────────────────────────── */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">HOD Dashboard</h1>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
              Department Portal
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Department of <span className="font-semibold text-slate-700">{departmentName}</span> • Academic Oversight & Supervision
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchOverview(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-600 rounded-lg text-xs font-medium hover:bg-slate-50 hover:text-slate-900 shadow-2xs transition"
            title="Refresh all dashboard data"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Data
          </button>
          <Link
            to="/hod/assignments"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 shadow-2xs transition"
          >
            <UserCheck className="w-4 h-4" />
            Manage Assignments
          </Link>
        </div>
      </header>

      {/* ── SECTION 1: SUMMARY CARDS ─────────────────────────────────────── */}
      <section>
        {metricsState.loading && !metricsState.data ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-28 bg-white rounded-xl border border-slate-200 p-5 animate-pulse" />
            ))}
          </div>
        ) : metricsState.error && !metricsState.data ? (
          <SectionErrorState
            title="Summary Metrics"
            error={metricsState.error}
            onRetry={fetchMetrics}
          />
        ) : metricsState.data ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* Card 1: Total Students */}
            <Link
              to="/hod/students"
              className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs hover:shadow-sm hover:border-indigo-300 transition group block"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Total Students
                  </p>
                  <h3 className="text-2xl font-bold text-slate-900 mt-1 group-hover:text-indigo-600 transition">
                    {metricsState.data.totalStudents}
                  </h3>
                </div>
                <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl group-hover:scale-105 transition">
                  <GraduationCap className="w-6 h-6" />
                </div>
              </div>
              <div className="mt-3 flex items-center text-xs text-indigo-600 font-medium">
                <span>View student roster</span>
                <ExternalLink className="w-3 h-3 ml-1 opacity-70 group-hover:opacity-100" />
              </div>
            </Link>

            {/* Card 2: Total Faculty */}
            <Link
              to="/hod/faculty"
              className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs hover:shadow-sm hover:border-purple-300 transition group block"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Total Faculty
                  </p>
                  <h3 className="text-2xl font-bold text-slate-900 mt-1 group-hover:text-purple-600 transition">
                    {metricsState.data.totalFaculty}
                  </h3>
                </div>
                <div className="p-3 bg-purple-50 text-purple-600 rounded-xl group-hover:scale-105 transition">
                  <Users className="w-6 h-6" />
                </div>
              </div>
              <div className="mt-3 flex items-center text-xs text-purple-600 font-medium">
                <span>Manage department faculty</span>
                <ExternalLink className="w-3 h-3 ml-1 opacity-70 group-hover:opacity-100" />
              </div>
            </Link>

            {/* Card 3: Active Internships */}
            <Link
              to="/hod/internships"
              className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs hover:shadow-sm hover:border-emerald-300 transition group block"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Active Internships
                  </p>
                  <h3 className="text-2xl font-bold text-slate-900 mt-1 group-hover:text-emerald-600 transition">
                    {metricsState.data.activeInternships}
                  </h3>
                </div>
                <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl group-hover:scale-105 transition">
                  <Briefcase className="w-6 h-6" />
                </div>
              </div>
              <div className="mt-3 flex items-center text-xs text-emerald-600 font-medium">
                <span>Monitor active cohorts</span>
                <ExternalLink className="w-3 h-3 ml-1 opacity-70 group-hover:opacity-100" />
              </div>
            </Link>

            {/* Card 4: Students Requiring Faculty Assignment */}
            <Link
              to="/hod/assignments"
              className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs hover:shadow-sm hover:border-amber-300 transition group block"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Pending Assignment
                  </p>
                  <h3 className="text-2xl font-bold text-slate-900 mt-1 group-hover:text-amber-600 transition">
                    {metricsState.data.unassignedStudents}
                  </h3>
                </div>
                <div className="p-3 bg-amber-50 text-amber-600 rounded-xl group-hover:scale-105 transition">
                  <UserCheck className="w-6 h-6" />
                </div>
              </div>
              <div className="mt-3 flex items-center text-xs text-amber-600 font-medium">
                <span>{metricsState.data.unassignedStudents > 0 ? 'Requires mentor allocation' : 'All students assigned'}</span>
                <ExternalLink className="w-3 h-3 ml-1 opacity-70 group-hover:opacity-100" />
              </div>
            </Link>
          </div>
        ) : null}
      </section>

      {/* ── SECTION 2: CHARTS (BALANCED RESPONSIVE GRID) ─────────────────── */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
        {/* Chart 1: Student Assignment Status Donut */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs flex flex-col min-h-[340px] overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/40">
            <div className="flex items-center space-x-2">
              <PieChart className="w-4 h-4 text-indigo-600" />
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Student Assignment Status</h2>
            </div>
            <Link to="/hod/assignments" className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition">
              Allocate &rarr;
            </Link>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between">
            {studentsState.loading && !studentAssignmentBreakdown ? (
              <SectionLoadingSkeleton rows={4} />
            ) : studentsState.error && !studentAssignmentBreakdown ? (
              <SectionErrorState
                title="Assignment Status"
                error={studentsState.error}
                onRetry={fetchStudents}
              />
            ) : studentAssignmentBreakdown ? (
              <SvgDonutChart
                segments={studentAssignmentBreakdown.segments}
                totalLabel="Students"
                totalValue={studentAssignmentBreakdown.total}
              />
            ) : (
              <p className="text-xs text-slate-500 m-auto">No student assignment data found.</p>
            )}
          </div>
        </div>

        {/* Chart 2: Internship Status Distribution Donut */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs flex flex-col min-h-[340px] overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/40">
            <div className="flex items-center space-x-2">
              <PieChart className="w-4 h-4 text-emerald-600" />
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Internship Status Breakdown</h2>
            </div>
            <Link to="/hod/internships" className="text-xs font-semibold text-emerald-600 hover:text-emerald-800 transition">
              Details &rarr;
            </Link>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between">
            {internshipsState.loading ? (
              <SectionLoadingSkeleton rows={4} />
            ) : internshipsState.error ? (
              <SectionErrorState
                title="Internship Status"
                error={internshipsState.error}
                onRetry={fetchInternships}
              />
            ) : internshipStatusBreakdown ? (
              <SvgDonutChart
                segments={internshipStatusBreakdown.segments}
                totalLabel="Internships"
                totalValue={internshipStatusBreakdown.total}
              />
            ) : (
              <p className="text-xs text-slate-500 m-auto">No internship data found.</p>
            )}
          </div>
        </div>

        {/* Chart 3: Faculty Mentorship Workload Genuine Horizontal Bar Chart */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs flex flex-col min-h-[340px] overflow-hidden md:col-span-2 lg:col-span-1">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/40">
            <div className="flex items-center space-x-2">
              <BarChart2 className="w-4 h-4 text-purple-600" />
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Faculty Mentorship Workload</h2>
            </div>
            <Link to="/hod/faculty" className="text-xs font-semibold text-purple-600 hover:text-purple-800 transition">
              Faculty &rarr;
            </Link>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between">
            {facultyState.loading || (studentsState.loading && !facultyWorkloadMap) ? (
              <SectionLoadingSkeleton rows={4} />
            ) : facultyState.error ? (
              <SectionErrorState
                title="Faculty Workload"
                error={facultyState.error}
                onRetry={fetchFaculty}
              />
            ) : studentsState.error && !facultyWorkloadMap ? (
              <div className="p-4 bg-amber-50 rounded-lg text-xs text-amber-800 border border-amber-200 my-auto">
                <p className="font-semibold">Student assignment data unavailable</p>
                <p className="mt-1 text-slate-600 text-[11px]">
                  Cannot accurately compute faculty workload without student assignment records.
                </p>
                <button
                  onClick={fetchStudents}
                  className="mt-2 text-indigo-600 underline font-medium hover:text-indigo-800"
                >
                  Retry loading student records
                </button>
              </div>
            ) : !facultyState.data || facultyState.data.length === 0 ? (
              <div className="text-center py-6 text-xs text-slate-500 my-auto">
                No faculty members registered in this department.
              </div>
            ) : (
              <div className="flex flex-col justify-between h-full">
                {/* Horizontal Comparative Bar Chart Rows */}
                <div className="space-y-3.5 max-h-[220px] overflow-y-auto pr-1">
                  {facultyState.data.map((fac) => {
                    const assignedCount = facultyWorkloadMap?.get(fac.id) || 0;
                    const percentage =
                      maxFacultyWorkload > 0 ? (assignedCount / maxFacultyWorkload) * 100 : 0;

                    return (
                      <div key={fac.id} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <div className="min-w-0 pr-2">
                            <span className="font-semibold text-slate-800 truncate block text-[11px]" title={fac.profile.fullName}>
                              {fac.profile.fullName}
                            </span>
                            <span className="text-[10px] text-slate-400 truncate block">
                              {fac.designation}
                            </span>
                          </div>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-purple-50 text-purple-700 shrink-0">
                            {assignedCount} {assignedCount === 1 ? 'student' : 'students'}
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-md h-3 overflow-hidden relative">
                          <div
                            className="h-full bg-purple-600 rounded-md transition-all duration-500"
                            style={{
                              width: `${Math.max(percentage, assignedCount > 0 ? 5 : 0)}%`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Comparative Scale / Benchmark Footer */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[10px] font-medium text-slate-400 mt-auto">
                  <span>0 students</span>
                  <span>Scale Max: {maxFacultyWorkload}</span>
                  <span className="font-semibold text-purple-600">Active Load</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── SECTION 3: RECENT STUDENTS OVERVIEW TABLE ─────────────────────── */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50/40">
          <div className="flex items-center space-x-2">
            <GraduationCap className="w-4 h-4 text-indigo-600" />
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Department Students Overview</h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search student..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 w-44 transition"
              />
            </div>
            <Link
              to="/hod/students"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition shrink-0"
            >
              View All Students &rarr;
            </Link>
          </div>
        </div>

        {studentsState.loading && !studentsState.data ? (
          <SectionLoadingSkeleton rows={5} />
        ) : studentsState.error && !studentsState.data ? (
          <div className="p-6">
            <SectionErrorState
              title="Students Table"
              error={studentsState.error}
              onRetry={fetchStudents}
            />
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {studentSearch ? 'No matching students found.' : 'No students registered in this department.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5 pl-5">Student</th>
                  <th className="p-3.5">Roll / Student ID</th>
                  <th className="p-3.5">Course / Batch</th>
                  <th className="p-3.5">Current Semester</th>
                  <th className="p-3.5">Assigned Faculty Mentor</th>
                  <th className="p-3.5 pr-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((s) => {
                  const activeMapping = s.facultyMappings?.find(
                    (m) => !m.status || m.status.toLowerCase() === 'active'
                  );
                  const facultyName =
                    activeMapping?.faculty?.profile?.fullName || 'Unassigned';
                  const isAssigned = facultyName !== 'Unassigned';

                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition">
                      <td className="p-3.5 pl-5">
                        <div className="font-semibold text-slate-900">{s.profile.fullName}</div>
                        <div className="text-[11px] text-slate-400">{s.profile.email}</div>
                      </td>
                      <td className="p-3.5 font-mono text-slate-700 font-medium">{s.studentId}</td>
                      <td className="p-3.5 text-slate-600">
                        {s.course} <span className="text-slate-400">({s.batchYear})</span>
                      </td>
                      <td className="p-3.5 text-slate-600">{s.currentSemester}</td>
                      <td className="p-3.5">
                        {isAssigned ? (
                          <span className="font-medium text-slate-800">{facultyName}</span>
                        ) : (
                          <span className="text-amber-600 font-medium italic">Pending Allocation</span>
                        )}
                      </td>
                      <td className="p-3.5 pr-5 text-right">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                            isAssigned
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {isAssigned ? 'Assigned' : 'Unassigned'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── SECTION 4: DEPARTMENT FACULTY WORKLOAD OVERVIEW ───────────────── */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/40">
          <div className="flex items-center space-x-2">
            <Users className="w-4 h-4 text-purple-600" />
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Faculty Roster & Allocation</h2>
          </div>
          <Link
            to="/hod/faculty"
            className="text-xs font-semibold text-purple-600 hover:text-purple-800 transition"
          >
            Manage Faculty &rarr;
          </Link>
        </div>

        {facultyState.loading && !facultyState.data ? (
          <SectionLoadingSkeleton rows={4} />
        ) : facultyState.error && !facultyState.data ? (
          <div className="p-6">
            <SectionErrorState
              title="Faculty Roster"
              error={facultyState.error}
              onRetry={fetchFaculty}
            />
          </div>
        ) : !facultyState.data || facultyState.data.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No faculty members found in your department.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5 pl-5">Faculty Member</th>
                  <th className="p-3.5">Designation</th>
                  <th className="p-3.5">Office / Phone</th>
                  <th className="p-3.5 text-center">Account Status</th>
                  <th className="p-3.5 pr-5 text-right">Students Supervised</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {facultyState.data.map((fac) => {
                  const assignedCount = facultyWorkloadMap?.get(fac.id) ?? null;

                  return (
                    <tr key={fac.id} className="hover:bg-slate-50/70 transition">
                      <td className="p-3.5 pl-5">
                        <div className="font-semibold text-slate-900">{fac.profile.fullName}</div>
                        <div className="text-[11px] text-slate-400">{fac.profile.email}</div>
                      </td>
                      <td className="p-3.5 text-slate-700 font-medium">{fac.designation}</td>
                      <td className="p-3.5 text-slate-500">
                        {fac.officePhone || fac.cabinLocation ? (
                          <span>
                            {fac.cabinLocation && `${fac.cabinLocation} `}
                            {fac.officePhone && `• ${fac.officePhone}`}
                          </span>
                        ) : (
                          <span className="text-slate-400">Not listed</span>
                        )}
                      </td>
                      <td className="p-3.5 text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                            fac.profile.accountStatus === 'active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {fac.profile.accountStatus}
                        </span>
                      </td>
                      <td className="p-3.5 pr-5 text-right font-bold text-slate-900">
                        {assignedCount === null ? (
                          <span className="text-slate-400 font-normal">Unavailable</span>
                        ) : (
                          <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700">
                            {assignedCount}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── SECTION 5: ACTIVE INTERNSHIPS SUMMARY ─────────────────────────── */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/40">
          <div className="flex items-center space-x-2">
            <Building2 className="w-4 h-4 text-emerald-600" />
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Department Active Internships</h2>
          </div>
          <Link
            to="/hod/internships"
            className="text-xs font-semibold text-emerald-600 hover:text-emerald-800 transition"
          >
            All Placements &rarr;
          </Link>
        </div>

        {internshipsState.loading && !internshipsState.data ? (
          <SectionLoadingSkeleton rows={4} />
        ) : internshipsState.error && !internshipsState.data ? (
          <div className="p-6">
            <SectionErrorState
              title="Department Internships"
              error={internshipsState.error}
              onRetry={fetchInternships}
            />
          </div>
        ) : !internshipsState.data || internshipsState.data.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No internships registered for students in this department.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5 pl-5">Student Intern</th>
                  <th className="p-3.5">Host Company</th>
                  <th className="p-3.5">Faculty Mentor</th>
                  <th className="p-3.5">Start Date</th>
                  <th className="p-3.5 pr-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {internshipsState.data.slice(0, 6).map((item) => {
                  const startDate = item.startDate
                    ? new Date(item.startDate).toLocaleDateString()
                    : '—';

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition">
                      <td className="p-3.5 pl-5">
                        <div className="font-semibold text-slate-900">{item.student.profile.fullName}</div>
                        <div className="text-[11px] text-slate-400">{item.student.profile.email}</div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-medium text-slate-900">{item.company.companyName}</div>
                        <div className="text-[11px] text-slate-400">{item.company.industryDomain}</div>
                      </td>
                      <td className="p-3.5 font-medium text-slate-700">
                        {item.facultyMentor?.profile?.fullName || (
                          <span className="text-slate-400 italic">Unassigned</span>
                        )}
                      </td>
                      <td className="p-3.5 text-slate-600">{startDate}</td>
                      <td className="p-3.5 pr-5 text-right">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                            item.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : item.status === 'completed'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
