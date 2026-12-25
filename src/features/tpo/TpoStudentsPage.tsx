import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
  Select,
  Table,
  type Column,
} from '@/components';
import { RefreshCw, Search, Users } from 'lucide-react';
import { fetchTpoStudents, type TpoStudentRecord } from '@/services/api/tpoService';

export const TpoStudentsPage: React.FC = () => {
  const [students, setStudents] = useState<TpoStudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchTpoStudents();
      setStudents(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load institute students.');
      setStudents([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const departments = useMemo(() => {
    const map = new Map<string, string>();
    students.forEach((s) => map.set(s.department.id, `${s.department.code} — ${s.department.name}`));
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      const matchesDept = deptFilter === 'all' || s.department.id === deptFilter;
      const matchesQuery =
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.studentId.toLowerCase().includes(q) ||
        s.course.toLowerCase().includes(q);
      return matchesDept && matchesQuery;
    });
  }, [students, search, deptFilter]);

  const columns: Column<TpoStudentRecord>[] = [
    {
      header: 'Student',
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-semibold text-slate-900 truncate">{row.fullName}</p>
          <p className="text-xs text-slate-500 truncate">
            {row.studentId} • {row.email}
          </p>
        </div>
      ),
    },
    {
      header: 'Department & Batch',
      cell: (row) => (
        <div className="text-xs text-slate-700">
          <p className="font-medium">{row.department.code}</p>
          <p className="text-slate-500">
            {row.batchYear} • {row.batchDivision} ({row.currentSemester})
          </p>
        </div>
      ),
    },
    {
      header: 'CGPA',
      cell: (row) => (
        <span className="text-xs font-semibold text-slate-800">
          {row.cgpa !== null ? row.cgpa.toFixed(2) : '—'}
        </span>
      ),
    },
    {
      header: 'Applications',
      cell: (row) => <span className="text-xs text-slate-700">{row.applicationCount}</span>,
    },
    {
      header: 'Placement Status',
      cell: (row) =>
        row.isPlaced ? (
          <Badge variant="emerald">Placed</Badge>
        ) : row.isEligible ? (
          <Badge variant="indigo">Eligible</Badge>
        ) : (
          <Badge variant="neutral" className="capitalize">
            {row.accountStatus}
          </Badge>
        ),
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Student Management"
        description="Students belonging strictly to your assigned institute."
        action={
          <Button variant="outline" size="sm" onClick={() => void loadStudents()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      <Card>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              placeholder="Search student name, ID, email, or course..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            options={[{ value: 'all', label: 'All Departments' }, ...departments]}
          />
        </div>

        {loading ? (
          <LoadingState message="Loading institute students..." />
        ) : error ? (
          <Alert type="error" title="Unable to Load Students">
            <div className="space-y-3">
              <p>{error}</p>
              <Button variant="outline" size="sm" onClick={() => void loadStudents()}>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
              </Button>
            </div>
          </Alert>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No Students Found"
            description={
              students.length === 0
                ? 'No student profiles are currently registered under your institute.'
                : 'No students matched your current search or department filter.'
            }
          />
        ) : (
          <Table columns={columns} data={filtered} keyExtractor={(row) => row.id} />
        )}
      </Card>
    </div>
  );
};
