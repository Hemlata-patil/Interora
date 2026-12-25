import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PageHeader,
  Card,
  Table,
  Badge,
  Button,
  Input,
  Select,
  Alert,
  LoadingState,
  EmptyState,
  type Column,
} from '@/components';
import {
  Search,
  RefreshCw,
  LogOut,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
} from 'lucide-react';
import { ApiClientError } from '@/services/api/apiClient';
import {
  listInstitutesLive,
  listTposLive,
  type LiveInstitute,
  type LivePaginationMeta,
  type LiveTpoRecord,
} from '@/services/api/superAdminService';

type LiveLoadStatus = 'loading' | 'ready' | 'error' | 'auth_expired';

const PAGE_LIMIT = 10;

export const TpoManagementPage: React.FC = () => {
  const navigate = useNavigate();

  const [liveStatus, setLiveStatus] = useState<LiveLoadStatus>('loading');
  const [liveTpos, setLiveTpos] = useState<LiveTpoRecord[]>([]);
  const [liveInstitutes, setLiveInstitutes] = useState<LiveInstitute[]>([]);
  const [liveMeta, setLiveMeta] = useState<LivePaginationMeta>({
    total: 0,
    page: 1,
    perPage: PAGE_LIMIT,
    totalPages: 1,
  });
  const [liveError, setLiveError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Filters & pagination
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [instituteFilter, setInstituteFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);

  // Debounce search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setAppliedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Live API loader (read-only Super Admin oversight)
  useEffect(() => {
    let active = true;

    const loadLive = async () => {
      setLiveStatus('loading');
      setLiveError(null);

      try {
        const [tpoRes, instRes] = await Promise.all([
          listTposLive({
            search: appliedSearch || undefined,
            instituteId: instituteFilter,
            status: statusFilter,
            page,
            limit: PAGE_LIMIT,
          }),
          listInstitutesLive({
            status: 'all',
            page: 1,
            limit: 100,
          }),
        ]);
        if (!active) return;
        setLiveTpos(tpoRes.items);
        setLiveMeta(tpoRes.meta);
        setLiveInstitutes(instRes.items);
        setLiveStatus('ready');
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
          setLiveStatus('auth_expired');
          setLiveError(
            err.message || 'Your Super Admin session has expired or is no longer authorized.'
          );
          return;
        }
        setLiveStatus('error');
        setLiveError(
          err instanceof Error ? err.message : 'Unable to load TPO accounts from the backend.'
        );
      }
    };

    void loadLive();
    return () => {
      active = false;
    };
  }, [appliedSearch, instituteFilter, statusFilter, page, reloadNonce]);

  const handleRefresh = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  const handleClearFilters = useCallback(() => {
    setSearchInput('');
    setAppliedSearch('');
    setInstituteFilter('all');
    setStatusFilter('all');
    setPage(1);
  }, []);

  const activeLiveInstitutes = useMemo(
    () => liveInstitutes.filter((inst) => inst.status === 'active'),
    [liveInstitutes]
  );

  const liveColumns: Column<LiveTpoRecord>[] = [
    {
      header: 'TPO Account',
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-900 truncate">{row.fullName}</span>
            <Badge variant="indigo">TPO</Badge>
          </div>
          <p className="text-xs text-slate-500 truncate mt-0.5">{row.email}</p>
          {row.designation && (
            <p className="text-[11px] text-slate-400 truncate">{row.designation}</p>
          )}
        </div>
      ),
    },
    {
      header: 'Assigned Institute',
      cell: (row) => (
        <div>
          <p className="text-xs font-mono font-semibold text-slate-800">
            {row.institute?.code || 'UNASSIGNED'}
          </p>
          <p className="text-[11px] text-slate-500 truncate max-w-[240px]">
            {row.institute?.name || 'No institute'}
          </p>
        </div>
      ),
    },
    {
      header: 'Contact',
      cell: (row) => <span className="text-xs text-slate-600">{row.phone || '—'}</span>,
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge
          variant={
            row.accountStatus === 'active'
              ? 'emerald'
              : row.accountStatus === 'suspended'
                ? 'rose'
                : 'neutral'
          }
          className="capitalize"
        >
          {row.accountStatus}
        </Badge>
      ),
    },
  ];

  const hasActiveFilter =
    Boolean(appliedSearch) || instituteFilter !== 'all' || statusFilter !== 'all';

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="TPO Oversight"
        description="Read-only oversight of institute-scoped Training & Placement Officer (TPO) accounts."
        action={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={liveStatus === 'loading'}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 mr-1.5 ${liveStatus === 'loading' ? 'animate-spin' : ''}`}
              />
              Refresh
            </Button>
            <Badge variant="neutral">Read-Only Oversight</Badge>
          </div>
        }
      />

      <Alert type="info">
        TPO accounts are created and managed exclusively by each institute&apos;s Dean through the
        Dean Portal. Super Admin retains read-only oversight access here.
      </Alert>

      <Alert type="info" title="Institute-Scoped TPO Architecture & Legacy Compatibility">
        Each <code className="font-mono font-semibold">tpo</code> account belongs to{' '}
        <strong>exactly one institute</strong> (multiple TPOs may share an institute) and authenticates
        via the regular <code className="font-mono">/login</code> boundary. Legacy{' '}
        <code className="font-mono">admin</code> accounts remain untouched and are not promoted to
        Dean or TPO.
      </Alert>

      {liveStatus === 'auth_expired' ? (
        <Alert type="warning" title="Super Admin Session Expired or Unauthorized">
          <div className="space-y-3">
            <p>
              {liveError ||
                'Your Super Admin session is invalid or has expired. Please authenticate again via the hidden logo trigger on the home portal.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => navigate('/')}>
                <LogOut className="w-3.5 h-3.5 mr-1.5" />
                Return to Home Portal
              </Button>
              <Button variant="outline" size="sm" onClick={handleRefresh}>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                Retry Verification
              </Button>
            </div>
          </div>
        </Alert>
      ) : (
        <Card>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
            <div className="md:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <Input
                placeholder="Search TPO name, email, or institute..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select
              value={instituteFilter}
              onChange={(e) => {
                setInstituteFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: 'all', label: 'All Institutes' },
                ...liveInstitutes.map((inst) => ({
                  value: inst.id,
                  label: `${inst.code} — ${inst.name}`,
                })),
              ]}
            />
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
                setPage(1);
              }}
              options={[
                { value: 'all', label: 'All Statuses' },
                { value: 'active', label: 'Active Only' },
                { value: 'inactive', label: 'Inactive Only' },
              ]}
            />
          </div>

          {liveStatus === 'loading' ? (
            <LoadingState message="Loading TPO accounts..." />
          ) : liveStatus === 'error' ? (
            <Alert type="error" title="Unable to Load TPO Accounts">
              <div className="space-y-3">
                <p>{liveError || 'An error occurred while loading TPO accounts.'}</p>
                <Button variant="outline" size="sm" onClick={handleRefresh}>
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
                </Button>
              </div>
            </Alert>
          ) : liveTpos.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="w-6 h-6" />}
              title={hasActiveFilter ? 'No Matching TPOs' : 'No TPO Accounts Created Yet'}
              description={
                hasActiveFilter
                  ? 'No TPO accounts matched your search, institute, or status filter.'
                  : activeLiveInstitutes.length === 0
                    ? 'Create an active institute in Institute Management first so its Dean can provision TPO accounts.'
                    : 'No TPO accounts have been provisioned by institute Deans yet.'
              }
              action={
                hasActiveFilter ? (
                  <Button variant="outline" size="sm" onClick={handleClearFilters}>
                    Clear Filters
                  </Button>
                ) : activeLiveInstitutes.length === 0 ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate('/super-admin/institutes')}
                  >
                    Go to Institute Management
                  </Button>
                ) : null
              }
            />
          ) : (
            <Table columns={liveColumns} data={liveTpos} keyExtractor={(row) => row.id} />
          )}

          {liveStatus === 'ready' && liveMeta.total > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500">
              <span>
                Showing page <strong className="text-slate-800">{page}</strong> of{' '}
                <strong className="text-slate-800">{liveMeta.totalPages}</strong> ({liveMeta.total}{' '}
                {liveMeta.total === 1 ? 'TPO account' : 'TPO accounts'})
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="w-3.5 h-3.5 mr-1" /> Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= liveMeta.totalPages}
                  onClick={() => setPage((p) => Math.min(liveMeta.totalPages, p + 1))}
                >
                  Next <ChevronRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
};
