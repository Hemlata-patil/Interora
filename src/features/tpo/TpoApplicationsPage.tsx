import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Select,
  Table,
  type Column,
} from '@/components';
import { CheckCircle2, FileText, RefreshCw, Search, XCircle } from 'lucide-react';
import {
  fetchTpoApplications,
  updateTpoApplicationStatus,
  type TpoApplicationRecord,
} from '@/services/api/tpoService';

function getStatusVariant(status: string): 'emerald' | 'indigo' | 'amber' | 'rose' | 'neutral' {
  switch (status) {
    case 'selected':
      return 'emerald';
    case 'shortlisted':
    case 'faculty_approved':
      return 'indigo';
    case 'submitted':
    case 'faculty_review':
      return 'amber';
    case 'rejected':
    case 'faculty_rejected':
      return 'rose';
    default:
      return 'neutral';
  }
}

export const TpoApplicationsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialDriveId = searchParams.get('driveId') || 'all';

  const [applications, setApplications] = useState<TpoApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [driveFilter, setDriveFilter] = useState(initialDriveId);

  const [rejectTarget, setRejectTarget] = useState<TpoApplicationRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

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

  const driveOptions = useMemo(() => {
    const map = new Map<string, string>();
    applications.forEach((a) => map.set(a.internshipId, `${a.internshipTitle} (${a.companyName})`));
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [applications]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((a) => {
      const matchesDrive = driveFilter === 'all' || a.internshipId === driveFilter;
      const matchesStatus = statusFilter === 'all' || a.status === statusFilter;
      const matchesQuery =
        !q ||
        a.studentName.toLowerCase().includes(q) ||
        a.studentCode.toLowerCase().includes(q) ||
        a.internshipTitle.toLowerCase().includes(q) ||
        a.companyName.toLowerCase().includes(q);
      return matchesDrive && matchesStatus && matchesQuery;
    });
  }, [applications, search, statusFilter, driveFilter]);

  const handleTransition = async (
    app: TpoApplicationRecord,
    nextStatus: 'shortlisted' | 'selected' | 'rejected',
    remarks?: string
  ) => {
    setUpdatingId(app.id);
    setFeedback(null);
    try {
      await updateTpoApplicationStatus(app.id, nextStatus, remarks);
      setFeedback({
        type: 'success',
        message: `Application for ${app.studentName} updated to ${nextStatus}.`,
      });
      setRejectTarget(null);
      setRejectReason('');
      await loadApplications();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update application status.',
      });
    } finally {
      setUpdatingId(null);
    }
  };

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
      header: 'Status & Remarks',
      cell: (row) => (
        <div className="space-y-1">
          <Badge variant={getStatusVariant(row.status)} className="capitalize">
            {row.status.replace(/_/g, ' ')}
          </Badge>
          {row.companyRemarks && (
            <p className="text-[11px] text-slate-500 max-w-[200px] truncate">
              {row.companyRemarks}
            </p>
          )}
        </div>
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => {
        const canShortlist = ['submitted', 'faculty_review', 'faculty_approved'].includes(
          row.status
        );
        const canSelect = row.status === 'shortlisted';
        const canReject = canShortlist || canSelect;

        return (
          <div className="flex items-center justify-end gap-1.5">
            {canShortlist && (
              <Button
                variant="outline"
                size="sm"
                disabled={updatingId === row.id}
                onClick={() => void handleTransition(row, 'shortlisted')}
              >
                Shortlist
              </Button>
            )}
            {canSelect && (
              <Button
                variant="primary"
                size="sm"
                disabled={updatingId === row.id}
                onClick={() => void handleTransition(row, 'selected')}
              >
                <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Select
              </Button>
            )}
            {canReject && (
              <Button
                variant="outline"
                size="sm"
                disabled={updatingId === row.id}
                onClick={() => {
                  setRejectTarget(row);
                  setRejectReason('');
                }}
              >
                <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
              </Button>
            )}
            {!canShortlist && !canSelect && !canReject && (
              <span className="text-[11px] text-slate-400">Final</span>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Student Applications"
        description="Review, shortlist, select, or reject applications for students in your assigned institute."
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

      {feedback && (
        <Alert type={feedback.type} title={feedback.type === 'success' ? 'Updated' : 'Error'}>
          {feedback.message}
        </Alert>
      )}

      <Card>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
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
            value={driveFilter}
            onChange={(e) => setDriveFilter(e.target.value)}
            options={[{ value: 'all', label: 'All Drives' }, ...driveOptions]}
          />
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

      <Modal
        isOpen={Boolean(rejectTarget)}
        onClose={() => !updatingId && setRejectTarget(null)}
        title="Reject Application"
        description={
          rejectTarget
            ? `${rejectTarget.studentName} — ${rejectTarget.internshipTitle}`
            : undefined
        }
      >
        {rejectTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleTransition(rejectTarget, 'rejected', rejectReason.trim());
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rejection Reason (Required)
              </label>
              <textarea
                required
                minLength={3}
                rows={3}
                placeholder="Provide a brief, clear reason for rejection..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={Boolean(updatingId)}
                onClick={() => setRejectTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="danger"
                size="sm"
                disabled={Boolean(updatingId) || rejectReason.trim().length < 3}
              >
                Confirm Rejection
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
