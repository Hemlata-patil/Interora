import React, { useEffect, useState, useMemo } from 'react';
import {
  fetchHodStudents,
  fetchHodFaculty,
  assignHodFaculty,
  bulkAssignHodFaculty,
  getCachedHodResource,
} from '@/services/api/hodService';
import {
  UserCheck,
  Users,
  Search,
  Filter,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  X,
  AlertTriangle,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';

interface FacultyProfile {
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
  status: string; // e.g. "Active" | "Inactive"
  faculty?: {
    id: string;
    facultyId: string;
    designation: string;
    profile?: { fullName: string };
  };
}

interface StudentProfile {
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

interface BulkAssignResult {
  totalRequested: number;
  assignedCount: number;
  newlyAssignedCount: number;
  reassignedCount: number;
  skippedCount: number;
  facultyName: string;
  message: string;
}

export const HodAssignments: React.FC = () => {
  const cachedStudents = getCachedHodResource<StudentProfile[]>('students');
  const cachedFaculty = getCachedHodResource<FacultyProfile[]>('faculty');
  const [students, setStudents] = useState<StudentProfile[]>(cachedStudents || []);
  const [faculty, setFaculty] = useState<FacultyProfile[]>(cachedFaculty || []);
  const [loading, setLoading] = useState(!(cachedStudents && cachedFaculty));
  const [error, setError] = useState<string | null>(null);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unassigned' | 'assigned'>('all');

  // Individual assignment row state
  const [assigningStudentId, setAssigningStudentId] = useState<string | null>(null);
  const [individualFacultyId, setIndividualFacultyId] = useState<string>('');
  const [individualSubmitting, setIndividualSubmitting] = useState(false);

  // Bulk assignment state
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [bulkFacultyId, setBulkFacultyId] = useState<string>('');
  const [showBulkConfirmModal, setShowBulkConfirmModal] = useState(false);
  const [bulkReassignConfirmed, setBulkReassignConfirmed] = useState(false);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  // Notification banners
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // ── Fetch Real Department Data ─────────────────────────────────────────────

  const fetchData = async (forceRefresh = false) => {
    if (students.length === 0 || faculty.length === 0) {
      setLoading(true);
    }
    setError(null);
    try {
      const [studentsData, facultyData] = await Promise.all([
        fetchHodStudents<StudentProfile[]>(forceRefresh),
        fetchHodFaculty<FacultyProfile[]>(forceRefresh),
      ]);
      setStudents(studentsData || []);
      setFaculty(facultyData || []);
    } catch (err: unknown) {
      if (students.length === 0) {
        const msg = err instanceof Error ? err.message : 'Failed to fetch department data.';
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // ── Helper: Compute Active Faculty Workload Map ───────────────────────────

  const facultyWorkloadMap = useMemo(() => {
    const map = new Map<string, number>();
    students.forEach((s) => {
      s.facultyMappings?.forEach((m) => {
        const isActive = !m.status || m.status.toLowerCase() === 'active';
        if (isActive && m.facultyId) {
          map.set(m.facultyId, (map.get(m.facultyId) || 0) + 1);
        }
      });
    });
    return map;
  }, [students]);

  // ── Helper: Active Faculty Filter (only eligible active faculty) ───────────

  const activeFacultyList = useMemo(() => {
    return faculty.filter((f) => f.profile.accountStatus === 'active');
  }, [faculty]);

  // ── Helper: Student Active Assignment Resolver ────────────────────────────

  const getStudentActiveMapping = (student: StudentProfile) => {
    return student.facultyMappings?.find(
      (m) => !m.status || m.status.toLowerCase() === 'active'
    );
  };

  // ── Filtered Students List ────────────────────────────────────────────────

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const activeMapping = getStudentActiveMapping(s);
      const isAssigned = Boolean(activeMapping);

      if (statusFilter === 'assigned' && !isAssigned) return false;
      if (statusFilter === 'unassigned' && isAssigned) return false;

      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase();
      const name = s.profile.fullName.toLowerCase();
      const email = s.profile.email.toLowerCase();
      const studentId = s.studentId.toLowerCase();
      const course = s.course.toLowerCase();
      const facultyName = activeMapping?.faculty?.profile?.fullName?.toLowerCase() || '';

      return (
        name.includes(q) ||
        email.includes(q) ||
        studentId.includes(q) ||
        course.includes(q) ||
        facultyName.includes(q)
      );
    });
  }, [students, searchQuery, statusFilter]);

  // ── Selection Handlers ────────────────────────────────────────────────────

  const handleToggleStudent = (id: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    const allFilteredIds = filteredStudents.map((s) => s.id);
    const allSelected = allFilteredIds.every((id) => selectedStudentIds.has(id));

    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        allFilteredIds.forEach((id) => next.delete(id));
      } else {
        allFilteredIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedStudentIds(new Set());
    setBulkFacultyId('');
  };

  // ── Selected Students Breakdown for Modal ─────────────────────────────────

  const selectedBreakdown = useMemo(() => {
    const selectedList = students.filter((s) => selectedStudentIds.has(s.id));
    const unassigned: StudentProfile[] = [];
    const assigned: StudentProfile[] = [];

    selectedList.forEach((s) => {
      const activeMapping = getStudentActiveMapping(s);
      if (activeMapping) assigned.push(s);
      else unassigned.push(s);
    });

    const targetFaculty = faculty.find((f) => f.id === bulkFacultyId);

    return {
      total: selectedList.length,
      unassigned,
      assigned,
      targetFaculty,
    };
  }, [students, selectedStudentIds, bulkFacultyId, faculty]);

  // ── Individual Assignment Handler (PRESERVED WORKFLOW) ───────────────────

  const handleIndividualAssign = async (studentId: string) => {
    if (!individualFacultyId) {
      setActionError('Please select a faculty member.');
      return;
    }

    setIndividualSubmitting(true);
    setActionError(null);
    setSuccessBanner(null);

    try {
      const response = await assignHodFaculty(studentId, individualFacultyId);

      setSuccessBanner(response.message || 'Faculty assigned successfully.');
      setAssigningStudentId(null);
      setIndividualFacultyId('');
      await fetchData(true); // Refresh live data
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to assign faculty.';
      setActionError(msg);
    } finally {
      setIndividualSubmitting(false);
    }
  };

  // ── Bulk Assignment Submission Handler ────────────────────────────────────

  const handleBulkSubmit = async () => {
    if (!bulkFacultyId) {
      setActionError('Please select a target faculty member for bulk assignment.');
      return;
    }

    if (selectedStudentIds.size === 0) {
      setActionError('No students selected.');
      return;
    }

    setBulkSubmitting(true);
    setActionError(null);
    setSuccessBanner(null);

    try {
      const payload = {
        studentIds: Array.from(selectedStudentIds),
        facultyId: bulkFacultyId,
        reassignExisting: bulkReassignConfirmed,
      };

      const response = await bulkAssignHodFaculty<BulkAssignResult>(payload);

      const resData = response.data;
      setSuccessBanner(
        resData?.message ||
          `Successfully processed bulk assignment for ${selectedStudentIds.size} students.`
      );

      // Clean up bulk states and modal
      setShowBulkConfirmModal(false);
      setBulkReassignConfirmed(false);
      setSelectedStudentIds(new Set());
      setBulkFacultyId('');

      // Refresh live records from Neon/PostgreSQL
      await fetchData(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to execute bulk assignment.';
      setActionError(msg);
    } finally {
      setBulkSubmitting(false);
    }
  };

  // ── RENDER ────────────────────────────────────────────────────────────────

  if (loading && students.length === 0) {
    return (
      <div className="p-8 max-w-7xl mx-auto space-y-4">
        <div className="h-8 bg-slate-200 rounded w-1/4 animate-pulse"></div>
        <div className="h-64 bg-slate-100 rounded-xl animate-pulse"></div>
      </div>
    );
  }

  if (error && students.length === 0) {
    return (
      <div className="p-8 max-w-7xl mx-auto">
        <div className="p-6 bg-rose-50 border border-rose-200 rounded-xl text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <h3 className="text-base font-bold text-rose-900">Failed to Load Assign Students Portal</h3>
          <p className="text-xs text-rose-600 max-w-md mx-auto">{error}</p>
          <button
            onClick={() => fetchData(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const isAllFilteredSelected =
    filteredStudents.length > 0 &&
    filteredStudents.every((s) => selectedStudentIds.has(s.id));

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* ── HEADER ────────────────────────────────────────────────────────── */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Assign Students</h1>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
              Academic Supervision
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Allocate faculty supervisors to department students individually or in bulk batches.
          </p>
        </div>

        <button
          onClick={() => fetchData(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-600 rounded-lg text-xs font-medium hover:bg-slate-50 hover:text-slate-900 shadow-2xs transition self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh List
        </button>
      </header>

      {/* ── TOAST / BANNERS ───────────────────────────────────────────────── */}
      {successBanner && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start justify-between text-xs text-emerald-800 shadow-2xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">{successBanner}</span>
          </div>
          <button
            onClick={() => setSuccessBanner(null)}
            className="text-emerald-600 hover:text-emerald-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {actionError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start justify-between text-xs text-rose-800 shadow-2xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-semibold">{actionError}</span>
          </div>
          <button
            onClick={() => setActionError(null)}
            className="text-rose-600 hover:text-rose-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ── CONTROLS: SEARCH & STATUS FILTER ─────────────────────────────── */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by student name, roll number, course, or mentor..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-purple-500 focus:bg-white transition"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 flex items-center gap-1 mr-1">
            <Filter className="w-3.5 h-3.5" /> Filter:
          </span>
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              statusFilter === 'all'
                ? 'bg-purple-600 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All Students ({students.length})
          </button>
          <button
            onClick={() => setStatusFilter('unassigned')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              statusFilter === 'unassigned'
                ? 'bg-amber-600 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Unassigned (
            {students.filter((s) => !getStudentActiveMapping(s)).length})
          </button>
          <button
            onClick={() => setStatusFilter('assigned')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              statusFilter === 'assigned'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Assigned (
            {students.filter((s) => Boolean(getStudentActiveMapping(s))).length})
          </button>
        </div>
      </div>

      {/* ── BULK ACTION FLOATING / STICKY BAR ──────────────────────────────── */}
      {selectedStudentIds.size > 0 && (
        <div className="sticky top-4 z-20 bg-purple-900 text-white p-4 rounded-xl shadow-lg border border-purple-800 flex flex-col md:flex-row md:items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-purple-700/80 flex items-center justify-center font-bold text-sm">
              {selectedStudentIds.size}
            </div>
            <div>
              <p className="text-xs font-semibold text-purple-100">
                {selectedStudentIds.size} {selectedStudentIds.size === 1 ? 'student' : 'students'} selected for bulk assignment
              </p>
              <button
                onClick={handleClearSelection}
                className="text-[11px] text-purple-300 hover:text-white underline mt-0.5"
              >
                Clear selection
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <select
              value={bulkFacultyId}
              onChange={(e) => setBulkFacultyId(e.target.value)}
              className="bg-purple-800 border border-purple-700 text-white text-xs rounded-lg px-3 py-2 focus:outline-hidden focus:ring-1 focus:ring-purple-400"
            >
              <option value="">Select Faculty Supervisor...</option>
              {activeFacultyList.map((f) => {
                const count = facultyWorkloadMap.get(f.id) || 0;
                return (
                  <option key={f.id} value={f.id}>
                    {f.profile.fullName} ({f.designation}) — {count} assigned
                  </option>
                );
              })}
            </select>

            <button
              onClick={() => {
                if (!bulkFacultyId) {
                  setActionError('Please select a target faculty member from the dropdown.');
                  return;
                }
                setShowBulkConfirmModal(true);
              }}
              className="px-4 py-2 bg-white text-purple-900 rounded-lg text-xs font-bold hover:bg-purple-50 transition shadow-2xs shrink-0"
            >
              Review & Assign
            </button>
          </div>
        </div>
      )}

      {/* ── STUDENTS ROSTER TABLE ─────────────────────────────────────────── */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200 overflow-hidden">
        {filteredStudents.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            {searchQuery || statusFilter !== 'all'
              ? 'No students found matching current filters.'
              : 'No students found in your department.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5 pl-4 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={isAllFilteredSelected}
                      onChange={handleSelectAllFiltered}
                      aria-label="Select all filtered students"
                      className="rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                    />
                  </th>
                  <th className="p-3.5">Student</th>
                  <th className="p-3.5">Roll / Student ID</th>
                  <th className="p-3.5">Course / Batch</th>
                  <th className="p-3.5">Assigned Faculty</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 pr-4 text-right">Individual Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((s) => {
                  const isSelected = selectedStudentIds.has(s.id);
                  const activeMapping = getStudentActiveMapping(s);
                  const isAssigned = Boolean(activeMapping);
                  const assignedName =
                    activeMapping?.faculty?.profile?.fullName || 'Unassigned';
                  const isInlineEditing = assigningStudentId === s.id;

                  return (
                    <tr
                      key={s.id}
                      className={`hover:bg-slate-50/70 transition ${
                        isSelected ? 'bg-purple-50/40' : ''
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="p-3.5 pl-4 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleStudent(s.id)}
                          aria-label={`Select ${s.profile.fullName}`}
                          className="rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                        />
                      </td>

                      {/* Student Info */}
                      <td className="p-3.5">
                        <div className="font-semibold text-slate-900">
                          {s.profile.fullName}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {s.profile.email}
                        </div>
                      </td>

                      {/* Roll / Student ID */}
                      <td className="p-3.5 font-mono text-slate-700 font-medium">
                        {s.studentId}
                      </td>

                      {/* Course / Batch */}
                      <td className="p-3.5 text-slate-600">
                        {s.course}{' '}
                        <span className="text-slate-400">
                          ({s.batchYear || s.currentSemester})
                        </span>
                      </td>

                      {/* Assigned Faculty */}
                      <td className="p-3.5">
                        {isInlineEditing ? (
                          <div className="flex items-center space-x-2">
                            <select
                              value={individualFacultyId}
                              onChange={(e) => setIndividualFacultyId(e.target.value)}
                              className="text-xs bg-white border border-slate-300 rounded-lg p-1.5 focus:outline-hidden focus:ring-1 focus:ring-purple-500 max-w-[200px]"
                            >
                              <option value="">Select Faculty...</option>
                              {activeFacultyList.map((f) => {
                                const count = facultyWorkloadMap.get(f.id) || 0;
                                return (
                                  <option key={f.id} value={f.id}>
                                    {f.profile.fullName} ({count} assigned)
                                  </option>
                                );
                              })}
                            </select>
                            <button
                              onClick={() => handleIndividualAssign(s.id)}
                              disabled={individualSubmitting || !individualFacultyId}
                              className="bg-indigo-600 text-white px-2.5 py-1 rounded text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 transition"
                            >
                              {individualSubmitting ? '...' : 'Save'}
                            </button>
                            <button
                              onClick={() => {
                                setAssigningStudentId(null);
                                setIndividualFacultyId('');
                              }}
                              className="text-slate-500 hover:text-slate-700 text-xs underline"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <span
                            className={`font-medium ${
                              isAssigned ? 'text-slate-800' : 'text-amber-600 italic'
                            }`}
                          >
                            {assignedName}
                          </span>
                        )}
                      </td>

                      {/* Status Badge */}
                      <td className="p-3.5">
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

                      {/* Individual Workflow Action (Assign / Change) */}
                      <td className="p-3.5 pr-4 text-right">
                        {!isInlineEditing && (
                          <button
                            onClick={() => {
                              setAssigningStudentId(s.id);
                              // Pre-populate with existing active faculty if reassignment
                              setIndividualFacultyId(activeMapping?.facultyId || '');
                            }}
                            className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-semibold text-xs transition"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            {isAssigned ? 'Change' : 'Assign'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── MODAL: BULK CONFIRMATION & REASSIGNMENT REVIEW ─────────────────── */}
      {showBulkConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-lg w-full overflow-hidden">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-purple-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Confirm Bulk Assignment
                </h3>
              </div>
              <button
                onClick={() => setShowBulkConfirmModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 text-xs">
              {/* Target Faculty Summary */}
              <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-100 space-y-1">
                <p className="text-[11px] font-semibold text-purple-700 uppercase tracking-wider">
                  Target Faculty Supervisor
                </p>
                <p className="text-sm font-bold text-slate-900">
                  {selectedBreakdown.targetFaculty?.profile.fullName}
                </p>
                <p className="text-slate-500">
                  {selectedBreakdown.targetFaculty?.designation} • Currently supervising{' '}
                  <span className="font-semibold text-slate-700">
                    {facultyWorkloadMap.get(bulkFacultyId) || 0} students
                  </span>
                </p>
              </div>

              {/* Counts Breakdown */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 text-[11px] block">Unassigned Students</span>
                  <span className="text-lg font-bold text-emerald-700">
                    {selectedBreakdown.unassigned.length}
                  </span>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 text-[11px] block">Already Assigned</span>
                  <span className="text-lg font-bold text-amber-700">
                    {selectedBreakdown.assigned.length}
                  </span>
                </div>
              </div>

              {/* Already Assigned Warning & Explicit Reassignment Toggle */}
              {selectedBreakdown.assigned.length > 0 && (
                <div className="p-3.5 bg-amber-50 rounded-xl border border-amber-200 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="text-amber-900 font-semibold leading-snug">
                      {selectedBreakdown.assigned.length}{' '}
                      {selectedBreakdown.assigned.length === 1 ? 'student has' : 'students have'} an existing faculty supervisor.
                    </p>
                  </div>
                  <p className="text-[11px] text-slate-600 pl-6">
                    By default, bulk assignment assigns only currently unassigned students. To reassign already assigned students to {selectedBreakdown.targetFaculty?.profile.fullName}, check the confirmation box below.
                  </p>
                  <label className="flex items-center gap-2 pl-6 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkReassignConfirmed}
                      onChange={(e) => setBulkReassignConfirmed(e.target.checked)}
                      className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                    />
                    <span className="font-semibold text-amber-900">
                      Yes, reassign the {selectedBreakdown.assigned.length} already-assigned students
                    </span>
                  </label>
                </div>
              )}

              <p className="text-[11px] text-slate-400">
                Summary: This action will assign{' '}
                <span className="font-bold text-slate-700">
                  {bulkReassignConfirmed
                    ? selectedBreakdown.total
                    : selectedBreakdown.unassigned.length}
                </span>{' '}
                students in an atomic database transaction.
              </p>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-100 flex items-center justify-end gap-3 bg-slate-50/50">
              <button
                onClick={() => setShowBulkConfirmModal(false)}
                className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleBulkSubmit}
                disabled={
                  bulkSubmitting ||
                  (!bulkReassignConfirmed && selectedBreakdown.unassigned.length === 0)
                }
                className="px-4 py-2 bg-purple-600 text-white rounded-lg text-xs font-bold hover:bg-purple-700 disabled:opacity-50 transition shadow-2xs"
              >
                {bulkSubmitting ? 'Assigning...' : 'Confirm & Submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
