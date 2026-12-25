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
import { FileText, RefreshCw, Search } from 'lucide-react';
import { fetchTpoApplications, type TpoApplicationRecord } from '@/services/api/tpoService';

function getStatusVariant(status: string): 'emerald' | 'indigo' | 'amber' | 'rose' | 'neutral' {
  switch (status) {
    case 'selected':
    case 'offer_accepted':
      return 'emerald';
    case 'shortlisted':
    case 'faculty_approved':
      return 'indigo';
    case 'submitted':
    case 'under_review':
      return 'amber';
    case 'rejected':
      return 'rose';
    default:
      return 'neutral';
  }
}

export const TpoApplicationsPage: React.FC = () => {
  const [applications, setApplications] = useState<TpoApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchTpoApplications();
      setApplications(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load student applications.');
      setApplications([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((a) => {
      const matchesStatus = statusFilter === 'all' || a.status === statusFilter;
      const matchesQuery =
        !q ||
        a.studentName.toLowerCase().includes(q) ||
        a.studentCode.toLowerCase().includes(q) ||
        a.internshipTitle.toLowerCase().includes(q) ||
        a.companyName.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [applications, search, statusFilter]);

  const columns: Column<TpoApplicationRecord>[] = [
    {
      header: 'Student',
      cell: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.studentName}</p>
          <p className="text-xs text-slate-500">
            {row.studentCode} • {row.departmentCode}
          </p>
        </div>
      ),
    },
    {
      header: 'Drive & Company',
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.internshipTitle}</p>
          <p className="text-xs text-slate-500">{row.companyName}</p>
        </div>
      ),
    },
    {
      header: 'Applied',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {new Date(row.appliedAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge variant={getStatusVariant(row.status)} className="capitalize">
          {row.status.replace(/_/g, ' ')}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Student Applications"
        description="Read-only application status tracking for students in your assigned institute."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadApplications()}
            disabled={loading}
          >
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
              placeholder="Search student, ID, drive, or company..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Statuses' },
              { value: 'submitted', label: 'Submitted' },
              { value: 'faculty_approved', label: 'Faculty Approved' },
              { value: 'shortlisted', label: 'Shortlisted' },
              { value: 'selected', label: 'Selected' },
              { value: 'rejected', label: 'Rejected' },
            ]}
          />
        </div>

        {loading ? (
          <LoadingState message="Loading applications..." />
        ) : error ? (
          <Alert type="error" title="Unable to Load Applications">
            <div className="space-y-3">
              <p>{error}</p>
              <Button variant="outline" size="sm" onClick={() => void loadApplications()}>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
              </Button>
            </div>
          </Alert>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-6 h-6" />}
            title="No Applications Found"
            description="No student applications matched your current filter."
          />
        ) : (
          <Table columns={columns} data={filtered} keyExtractor={(row) => row.id} />
        )}
      </Card>
    </div>
  );
};
