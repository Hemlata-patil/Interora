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
  Modal,
  Alert,
  LoadingState,
  EmptyState,
  type Column,
} from '@/components';
import {
  Plus,
  Search,
  Edit2,
  Power,
  RefreshCw,
  LogOut,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
} from 'lucide-react';
import { ApiClientError } from '@/services/api/apiClient';
import {
  createTpoLive,
  fetchInstitutesPreview,
  fetchTposPreview,
  isSuperAdminPreviewEnabled,
  listInstitutesLive,
  listTposLive,
  updateTpoLive,
  updateTpoStatusLive,
  type LiveInstitute,
  type LivePaginationMeta,
  type LiveTpoRecord,
} from '@/services/api/superAdminService';
import type { PreviewInstitute, PreviewTpoAccount } from '@/features/superAdmin/previewData';
import { PreviewModeBanner } from './components/PreviewModeBanner';

type LiveLoadStatus = 'idle' | 'loading' | 'ready' | 'error' | 'auth_expired';

interface TpoFormState {
  fullName: string;
  email: string;
  instituteId: string;
  initialPassword: string;
  designation: string;
  phone: string;
}

const EMPTY_FORM: TpoFormState = {
  fullName: '',
  email: '',
  instituteId: '',
  initialPassword: '',
  designation: 'Institute TPO',
  phone: '',
};

const PAGE_LIMIT = 10;

export const TpoManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const previewMode = import.meta.env.DEV === true && isSuperAdminPreviewEnabled();

  // Strictly isolated preview state (used ONLY when dev preview mode is enabled)
  const [previewTpos, setPreviewTpos] = useState<PreviewTpoAccount[]>([]);
  const [previewInstitutes, setPreviewInstitutes] = useState<PreviewInstitute[]>([]);

  // Live state (Stage 4A) — zero fallback to preview data
  const [liveStatus, setLiveStatus] = useState<LiveLoadStatus>(previewMode ? 'idle' : 'loading');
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

  // Feedback banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<TpoFormState>(EMPTY_FORM);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  // Status confirmation modal
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{
    id: string;
    fullName: string;
    email: string;
    currentStatus: 'active' | 'inactive' | 'suspended' | 'pending';
    nextStatus: 'active' | 'inactive';
  } | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusModalError, setStatusModalError] = useState<string | null>(null);

  // Debounce search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setAppliedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Preview loader (dev preview mode only)
  useEffect(() => {
    if (!previewMode) return;
    let active = true;
    void Promise.all([fetchTposPreview(), fetchInstitutesPreview()]).then(([tpoRes, instRes]) => {
      if (!active) return;
      setPreviewTpos(tpoRes.data);
      setPreviewInstitutes(instRes.data);
    });
    return () => {
      active = false;
    };
  }, [previewMode]);

  // Live API loader (Stage 4A)
  useEffect(() => {
    if (previewMode) return;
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
  }, [previewMode, appliedSearch, instituteFilter, statusFilter, page, reloadNonce]);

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

  const activePreviewInstitutes = useMemo(
    () => previewInstitutes.filter((inst) => inst.status === 'active'),
    [previewInstitutes]
  );

  // Preview filtered + paged
  const previewFiltered = useMemo(() => {
    const q = appliedSearch.toLowerCase();
    return previewTpos.filter((row) => {
      const matchesInst = instituteFilter === 'all' || row.instituteId === instituteFilter;
      const matchesStatus = statusFilter === 'all' || row.accountStatus === statusFilter;
      const matchesQuery =
        !q ||
        row.fullName.toLowerCase().includes(q) ||
        row.email.toLowerCase().includes(q) ||
        row.instituteCode.toLowerCase().includes(q);
      return matchesInst && matchesStatus && matchesQuery;
    });
  }, [previewTpos, appliedSearch, instituteFilter, statusFilter]);

  const previewTotalPages = Math.max(1, Math.ceil(previewFiltered.length / PAGE_LIMIT));
  const previewPaged = useMemo(() => {
    const safePage = Math.min(page, previewTotalPages);
    const start = (safePage - 1) * PAGE_LIMIT;
    return previewFiltered.slice(start, start + PAGE_LIMIT);
  }, [previewFiltered, page, previewTotalPages]);

  const openCreateModal = () => {
    const defaultInstId = previewMode
      ? activePreviewInstitutes[0]?.id || ''
      : activeLiveInstitutes[0]?.id || '';
    setEditingId(null);
    setFormState({
      ...EMPTY_FORM,
      instituteId: defaultInstId,
    });
    setFormError(null);
    setFieldErrors({});
    setFormOpen(true);
  };

  const openEditLiveModal = (row: LiveTpoRecord) => {
    setEditingId(row.id);
    setFormState({
      fullName: row.fullName,
      email: row.email,
      instituteId: row.instituteId || activeLiveInstitutes[0]?.id || '',
      initialPassword: '',
      designation: row.designation || '',
      phone: row.phone || '',
    });
    setFormError(null);
    setFieldErrors({});
    setFormOpen(true);
  };

  const openEditPreviewModal = (row: PreviewTpoAccount) => {
    setEditingId(row.id);
    setFormState({
      fullName: row.fullName,
      email: row.email,
      instituteId: row.instituteId || activePreviewInstitutes[0]?.id || '',
      initialPassword: '',
      designation: row.designation || '',
      phone: row.phone || '',
    });
    setFormError(null);
    setFieldErrors({});
    setFormOpen(true);
  };

  const closeFormModal = () => {
    if (formSubmitting) return;
    setFormOpen(false);
    setFormState(EMPTY_FORM);
    setFormError(null);
    setFieldErrors({});
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formSubmitting) return;

    const trimmedName = formState.fullName.trim();
    const cleanEmail = formState.email.trim().toLowerCase();
    const selectedInstituteId = formState.instituteId.trim();

    const localErrors: Record<string, string[]> = {};
    if (trimmedName.length < 2) {
      localErrors.fullName = ['Full name must be at least 2 characters.'];
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      localErrors.email = ['A valid official email address is required.'];
    }
    if (!selectedInstituteId) {
      localErrors.instituteId = ['An active institute assignment is required.'];
    }

    if (!editingId && !previewMode) {
      const pwd = formState.initialPassword;
      if (!pwd || pwd.trim().length === 0) {
        localErrors.initialPassword = ['Initial password is required.'];
      } else if (pwd !== pwd.trim()) {
        localErrors.initialPassword = ['Initial password cannot start or end with spaces.'];
      } else if (
        pwd.length < 12 ||
        !/[A-Z]/.test(pwd) ||
        !/[a-z]/.test(pwd) ||
        !/[0-9]/.test(pwd) ||
        !/[^A-Za-z0-9\s]/.test(pwd)
      ) {
        localErrors.initialPassword = [
          'Password must be 12–72 chars with uppercase, lowercase, number, and special character.',
        ];
      }
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      setFormError('Please fix the highlighted validation errors.');
      return;
    }

    if (previewMode) {
      const inst = previewInstitutes.find((i) => i.id === selectedInstituteId);
      if (!inst) {
        setFieldErrors({ instituteId: ['Selected institute was not found.'] });
        setFormError('Please select a valid active institute.');
        return;
      }

      const duplicateEmail = previewTpos.some(
        (item) => item.email.toLowerCase() === cleanEmail && item.id !== editingId
      );
      if (duplicateEmail) {
        setFieldErrors({ email: [`An account with email '${cleanEmail}' already exists.`] });
        setFormError(`An account with email '${cleanEmail}' already exists.`);
        return;
      }

      if (editingId) {
        setPreviewTpos((prev) =>
          prev.map((item) =>
            item.id === editingId
              ? {
                  ...item,
                  fullName: trimmedName,
                  email: cleanEmail,
                  instituteId: inst.id,
                  instituteCode: inst.code,
                  instituteName: inst.name,
                  designation: formState.designation.trim() || 'Institute TPO',
                  phone: formState.phone.trim() || 'N/A',
                }
              : item
          )
        );
        setFeedback({
          type: 'success',
          message: `Preview updated TPO "${trimmedName}" (${inst.code}) in local state.`,
        });
      } else {
        const created: PreviewTpoAccount = {
          id: `tpo-preview-${Date.now()}`,
          fullName: trimmedName,
          email: cleanEmail,
          role: 'tpo',
          isLegacyAdmin: false,
          instituteId: inst.id,
          instituteName: inst.name,
          instituteCode: inst.code,
          phone: formState.phone.trim() || 'N/A',
          designation: formState.designation.trim() || 'Institute TPO',
          accountStatus: 'active',
          lastLoginAt: 'Never',
        };
        setPreviewTpos((prev) => [created, ...prev]);
        setFeedback({
          type: 'success',
          message: `Preview created TPO "${created.fullName}" assigned to ${inst.code}.`,
        });
      }
      setFormState(EMPTY_FORM);
      setFormOpen(false);
      return;
    }

    setFormSubmitting(true);
    setFormError(null);
    setFieldErrors({});

    try {
      if (editingId) {
        const updated = await updateTpoLive(editingId, {
          fullName: trimmedName,
          email: cleanEmail,
          instituteId: selectedInstituteId,
          designation: formState.designation.trim() ? formState.designation.trim() : null,
          phone: formState.phone.trim() ? formState.phone.trim() : null,
        });
        setFeedback({
          type: 'success',
          message: `Updated TPO "${updated.fullName}" (${updated.institute?.code || 'Assigned'}).`,
        });
      } else {
        const created = await createTpoLive({
          fullName: trimmedName,
          email: cleanEmail,
          instituteId: selectedInstituteId,
          initialPassword: formState.initialPassword,
          designation: formState.designation.trim() ? formState.designation.trim() : null,
          phone: formState.phone.trim() ? formState.phone.trim() : null,
        });
        setPage(1);
        setFeedback({
          type: 'success',
          message: `Created TPO "${created.fullName}" assigned to ${created.institute?.code || 'institute'}.`,
        });
      }
      setFormState(EMPTY_FORM);
      setFormOpen(false);
      handleRefresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.statusCode === 401 || err.statusCode === 403) {
          setFormState(EMPTY_FORM);
          setFormOpen(false);
          setLiveStatus('auth_expired');
          setLiveError(err.message || 'Your Super Admin session has expired.');
          return;
        }
        if (err.errors) {
          setFieldErrors(err.errors);
        }
        if (err.statusCode === 409) {
          setFieldErrors((prev) => ({ ...prev, email: [err.message] }));
        }
        setFormError(err.message || 'Failed to save TPO account.');
      } else {
        setFormError(err instanceof Error ? err.message : 'Failed to save TPO account.');
      }
    } finally {
      setFormSubmitting(false);
    }
  };

  const requestStatusToggle = (row: {
    id: string;
    fullName: string;
    email: string;
    accountStatus: 'active' | 'inactive' | 'suspended' | 'pending';
  }) => {
    setStatusModalError(null);
    setStatusConfirmTarget({
      id: row.id,
      fullName: row.fullName,
      email: row.email,
      currentStatus: row.accountStatus,
      nextStatus: row.accountStatus === 'active' ? 'inactive' : 'active',
    });
  };

  const handleConfirmStatusChange = async () => {
    if (!statusConfirmTarget || statusSubmitting) return;

    if (previewMode) {
      setPreviewTpos((prev) =>
        prev.map((item) =>
          item.id === statusConfirmTarget.id
            ? { ...item, accountStatus: statusConfirmTarget.nextStatus }
            : item
        )
      );
      setFeedback({
        type: 'success',
        message: `Preview status changed to "${statusConfirmTarget.nextStatus}" for ${statusConfirmTarget.email}.`,
      });
      setStatusConfirmTarget(null);
      return;
    }

    setStatusSubmitting(true);
    setStatusModalError(null);
    try {
      const updated = await updateTpoStatusLive(
        statusConfirmTarget.id,
        statusConfirmTarget.nextStatus
      );
      setFeedback({
        type: 'success',
        message:
          updated.accountStatus === 'inactive'
            ? `Deactivated TPO "${updated.fullName}" (${updated.email}). Active sessions revoked.`
            : `Activated TPO "${updated.fullName}" (${updated.email}).`,
      });
      setStatusConfirmTarget(null);
      handleRefresh();
    } catch (err) {
      if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
        setStatusConfirmTarget(null);
        setLiveStatus('auth_expired');
        setLiveError(err.message || 'Your Super Admin session has expired.');
        return;
      }
      setStatusModalError(err instanceof Error ? err.message : 'Unable to update TPO status.');
    } finally {
      setStatusSubmitting(false);
    }
  };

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
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => openEditLiveModal(row)}>
            <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit / Reassign
          </Button>
          <Button variant="outline" size="sm" onClick={() => requestStatusToggle(row)}>
            <Power className="w-3.5 h-3.5 mr-1" />
            {row.accountStatus === 'active' ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      ),
    },
  ];

  const previewColumns: Column<PreviewTpoAccount>[] = [
    {
      header: 'TPO / Legacy Admin',
      cell: (row) => (
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-900">{row.fullName}</span>
            {row.isLegacyAdmin ? (
              <Badge variant="amber">Legacy Admin Alias</Badge>
            ) : (
              <Badge variant="indigo">TPO</Badge>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{row.email}</p>
        </div>
      ),
    },
    {
      header: 'Assigned Institute',
      cell: (row) => (
        <div>
          <p className="text-xs font-semibold text-slate-800">{row.instituteCode}</p>
          <p className="text-[11px] text-slate-500 truncate max-w-[220px]">{row.instituteName}</p>
        </div>
      ),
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
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => openEditPreviewModal(row)}>
            <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit / Reassign
          </Button>
          <Button variant="outline" size="sm" onClick={() => requestStatusToggle(row)}>
            <Power className="w-3.5 h-3.5 mr-1" />
            {row.accountStatus === 'active' ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      ),
    },
  ];

  const hasActiveFilter =
    Boolean(appliedSearch) || instituteFilter !== 'all' || statusFilter !== 'all';
  const currentTotalPages = previewMode ? previewTotalPages : liveMeta.totalPages;
  const currentTotalCount = previewMode ? previewFiltered.length : liveMeta.total;
  const availableActiveInstitutes = previewMode ? activePreviewInstitutes : activeLiveInstitutes;
  const allInstituteOptions = previewMode ? previewInstitutes : liveInstitutes;

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="TPO Management"
        description={
          previewMode
            ? 'Provision institute-scoped TPO accounts, reassign campuses, and oversee legacy admin compatibility (development preview).'
            : 'Create and manage institute-scoped Training & Placement Officer (TPO) accounts.'
        }
        action={
          <div className="flex items-center gap-2">
            {!previewMode && (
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
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={openCreateModal}
              disabled={!previewMode && (liveStatus === 'auth_expired' || liveStatus === 'loading')}
            >
              <Plus className="w-4 h-4 mr-1.5" />
              {previewMode ? 'Provision TPO (Preview)' : 'Create TPO'}
            </Button>
          </div>
        }
      />

      {previewMode && (
        <PreviewModeBanner
          futureEndpoint="GET / POST / PATCH /api/super-admin/tpos"
          note="Development preview mode is active; changes remain in local browser memory only."
        />
      )}

      <Alert type="info" title="Institute-Scoped TPO Architecture & Legacy Compatibility">
        Each <code className="font-mono font-semibold">tpo</code> account belongs to{' '}
        <strong>exactly one institute</strong> (multiple TPOs may share an institute) and authenticates
        via the regular <code className="font-mono">/login</code> boundary. Legacy{' '}
        <code className="font-mono">admin</code> accounts remain untouched until institute backfill.
      </Alert>

      {feedback && (
        <Alert
          type={feedback.type}
          title={feedback.type === 'success' ? 'Success' : 'Action Failed'}
        >
          <div className="flex items-center justify-between gap-4">
            <span>{feedback.message}</span>
            <button
              type="button"
              className="underline font-medium shrink-0 cursor-pointer"
              onClick={() => setFeedback(null)}
            >
              Dismiss
            </button>
          </div>
        </Alert>
      )}

      {!previewMode && liveStatus === 'auth_expired' ? (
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
                ...allInstituteOptions.map((inst) => ({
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

          {!previewMode && liveStatus === 'loading' ? (
            <LoadingState message="Loading TPO accounts..." />
          ) : !previewMode && liveStatus === 'error' ? (
            <Alert type="error" title="Unable to Load TPO Accounts">
              <div className="space-y-3">
                <p>{liveError || 'An error occurred while loading TPO accounts.'}</p>
                <Button variant="outline" size="sm" onClick={handleRefresh}>
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
                </Button>
              </div>
            </Alert>
          ) : previewMode ? (
            previewPaged.length === 0 ? (
              <EmptyState
                icon={<GraduationCap className="w-6 h-6" />}
                title={hasActiveFilter ? 'No Matching TPOs' : 'No Preview TPOs'}
                description={
                  hasActiveFilter
                    ? 'No preview TPO accounts matched your filters.'
                    : 'Create a TPO account in preview mode to inspect the workflow.'
                }
                action={
                  hasActiveFilter ? (
                    <Button variant="outline" size="sm" onClick={handleClearFilters}>
                      Clear Filters
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" onClick={openCreateModal}>
                      <Plus className="w-4 h-4 mr-1.5" /> Provision TPO
                    </Button>
                  )
                }
              />
            ) : (
              <Table columns={previewColumns} data={previewPaged} keyExtractor={(row) => row.id} />
            )
          ) : liveTpos.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="w-6 h-6" />}
              title={hasActiveFilter ? 'No Matching TPOs' : 'No TPO Accounts Created Yet'}
              description={
                hasActiveFilter
                  ? 'No TPO accounts matched your search, institute, or status filter.'
                  : activeLiveInstitutes.length === 0
                    ? 'Create an active institute in Institute Management first, then assign TPO accounts here.'
                    : 'Create your first institute-scoped TPO account to delegate campus placement management.'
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
                ) : (
                  <Button variant="primary" size="sm" onClick={openCreateModal}>
                    <Plus className="w-4 h-4 mr-1.5" /> Create TPO
                  </Button>
                )
              }
            />
          ) : (
            <Table columns={liveColumns} data={liveTpos} keyExtractor={(row) => row.id} />
          )}

          {(previewMode || liveStatus === 'ready') && currentTotalCount > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500">
              <span>
                Showing page <strong className="text-slate-800">{page}</strong> of{' '}
                <strong className="text-slate-800">{currentTotalPages}</strong> ({currentTotalCount}{' '}
                {currentTotalCount === 1 ? 'TPO account' : 'TPO accounts'})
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
                  disabled={page >= currentTotalPages}
                  onClick={() => setPage((p) => Math.min(currentTotalPages, p + 1))}
                >
                  Next <ChevronRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Create / Edit TPO Modal */}
      <Modal
        isOpen={formOpen}
        onClose={closeFormModal}
        title={
          editingId
            ? previewMode
              ? 'Edit TPO & Institute (Preview)'
              : 'Edit TPO & Reassign Institute'
            : previewMode
              ? 'Provision TPO Account (Preview)'
              : 'Create TPO Account'
        }
        description={
          editingId
            ? 'Changing an assigned institute revokes active TPO sessions (increments tokenVersion).'
            : 'Assign exactly one active institute and supply a secure initial password.'
        }
      >
        <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-3">
          {formError && (
            <Alert type="error" title="Validation or Conflict Error">
              {formError}
            </Alert>
          )}

          {!previewMode && availableActiveInstitutes.length === 0 && (
            <Alert type="warning" title="No Active Institutes Available">
              An active institute is required before creating or reassigning a TPO account.
            </Alert>
          )}

          <div>
            <Input
              label="Full Name"
              required
              disabled={formSubmitting}
              placeholder="e.g. Dr. Sneha Deshmukh"
              value={formState.fullName}
              onChange={(e) => setFormState((s) => ({ ...s, fullName: e.target.value }))}
            />
            {fieldErrors.fullName?.[0] && (
              <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.fullName[0]}</p>
            )}
          </div>

          <div>
            <Input
              label="Official Email"
              type="email"
              required
              disabled={formSubmitting}
              placeholder="tpo@campus.edu"
              value={formState.email}
              onChange={(e) => setFormState((s) => ({ ...s, email: e.target.value }))}
            />
            {fieldErrors.email?.[0] && (
              <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.email[0]}</p>
            )}
          </div>

          <div>
            <Select
              label="Assigned Institute"
              disabled={formSubmitting || availableActiveInstitutes.length === 0}
              value={formState.instituteId}
              onChange={(e) => setFormState((s) => ({ ...s, instituteId: e.target.value }))}
              options={[
                { value: '', label: 'Select an active institute...' },
                ...availableActiveInstitutes.map((i) => ({
                  value: i.id,
                  label: `${i.code} — ${i.name}`,
                })),
              ]}
            />
            {fieldErrors.instituteId?.[0] && (
              <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.instituteId[0]}</p>
            )}
          </div>

          {!editingId && !previewMode && (
            <div>
              <Input
                label="Initial Password"
                type="password"
                required
                disabled={formSubmitting}
                autoComplete="new-password"
                placeholder="Min 12 chars: upper, lower, number, special"
                value={formState.initialPassword}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, initialPassword: e.target.value }))
                }
              />
              {fieldErrors.initialPassword?.[0] && (
                <p className="text-[11px] text-rose-600 mt-1">
                  {fieldErrors.initialPassword[0]}
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Input
                label="Designation (Optional)"
                disabled={formSubmitting}
                value={formState.designation}
                onChange={(e) => setFormState((s) => ({ ...s, designation: e.target.value }))}
              />
              {fieldErrors.designation?.[0] && (
                <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.designation[0]}</p>
              )}
            </div>
            <div>
              <Input
                label="Phone (Optional)"
                disabled={formSubmitting}
                placeholder="+91 98220 11002"
                value={formState.phone}
                onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))}
              />
              {fieldErrors.phone?.[0] && (
                <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.phone[0]}</p>
              )}
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={formSubmitting}
              onClick={closeFormModal}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={
                formSubmitting || (!previewMode && availableActiveInstitutes.length === 0)
              }
            >
              {formSubmitting
                ? 'Saving...'
                : previewMode
                  ? 'Save Preview'
                  : editingId
                    ? 'Save Changes'
                    : 'Create TPO'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Activate / Deactivate Confirmation Modal */}
      <Modal
        isOpen={Boolean(statusConfirmTarget)}
        onClose={() => {
          if (!statusSubmitting) setStatusConfirmTarget(null);
        }}
        title={
          statusConfirmTarget?.nextStatus === 'inactive'
            ? 'Confirm TPO Deactivation'
            : 'Confirm TPO Activation'
        }
        description={statusConfirmTarget ? statusConfirmTarget.email : undefined}
      >
        {statusConfirmTarget && (
          <div className="space-y-4 text-xs">
            {statusModalError && (
              <Alert type="error" title="Status Update Failed">
                {statusModalError}
              </Alert>
            )}

            <p className="text-slate-600 leading-relaxed">
              {statusConfirmTarget.nextStatus === 'inactive'
                ? `Deactivate TPO account "${statusConfirmTarget.fullName}" (${statusConfirmTarget.email})? Their accountStatus will become inactive and active regular sessions will be revoked immediately.`
                : `Reactivate TPO account "${statusConfirmTarget.fullName}" (${statusConfirmTarget.email}) so they can sign in via the regular login portal?`}
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={statusSubmitting}
                onClick={() => setStatusConfirmTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant={statusConfirmTarget.nextStatus === 'inactive' ? 'danger' : 'primary'}
                size="sm"
                disabled={statusSubmitting}
                onClick={() => void handleConfirmStatusChange()}
              >
                {statusSubmitting
                  ? 'Updating...'
                  : statusConfirmTarget.nextStatus === 'inactive'
                    ? 'Confirm Deactivate'
                    : 'Confirm Activate'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
