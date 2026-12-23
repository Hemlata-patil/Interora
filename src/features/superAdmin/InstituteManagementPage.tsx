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
  Eye,
  Power,
  Edit2,
  RefreshCw,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Building2,
} from 'lucide-react';
import { ApiClientError } from '@/services/api/apiClient';
import {
  createInstituteLive,
  fetchInstitutesPreview,
  getInstituteByIdLive,
  isSuperAdminPreviewEnabled,
  listInstitutesLive,
  updateInstituteLive,
  updateInstituteStatusLive,
  type InstituteMutationPayload,
  type LiveInstitute,
  type LivePaginationMeta,
} from '@/services/api/superAdminService';
import type { PreviewInstitute } from '@/features/superAdmin/previewData';
import { PreviewModeBanner } from './components/PreviewModeBanner';

type LiveLoadStatus = 'idle' | 'loading' | 'ready' | 'error' | 'auth_expired';

interface InstituteFormState {
  code: string;
  name: string;
  domain: string;
  city: string;
  state: string;
  contactEmail: string;
  contactPhone: string;
}

const EMPTY_FORM: InstituteFormState = {
  code: '',
  name: '',
  domain: '',
  city: '',
  state: '',
  contactEmail: '',
  contactPhone: '',
};

const PAGE_LIMIT = 10;

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

export const InstituteManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const previewMode = import.meta.env.DEV === true && isSuperAdminPreviewEnabled();

  // Strictly isolated preview state (used ONLY when dev preview mode is enabled)
  const [previewInstitutes, setPreviewInstitutes] = useState<PreviewInstitute[]>([]);

  // Live state (Stage 3A) — zero fallback to preview data
  const [liveStatus, setLiveStatus] = useState<LiveLoadStatus>(previewMode ? 'idle' : 'loading');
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
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);

  // Feedback banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Details modal state
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedLiveInstitute, setSelectedLiveInstitute] = useState<LiveInstitute | null>(null);
  const [selectedPreviewInstitute, setSelectedPreviewInstitute] =
    useState<PreviewInstitute | null>(null);

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<InstituteFormState>(EMPTY_FORM);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  // Status confirmation modal state
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{
    id: string;
    name: string;
    code: string;
    currentStatus: 'active' | 'inactive';
    nextStatus: 'active' | 'inactive';
  } | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusModalError, setStatusModalError] = useState<string | null>(null);

  // Debounce live search cleanly without excessive API calls
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setAppliedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Preview loader (strictly dev preview mode only)
  useEffect(() => {
    if (!previewMode) return;
    let active = true;
    void fetchInstitutesPreview().then((res) => {
      if (active) setPreviewInstitutes(res.data);
    });
    return () => {
      active = false;
    };
  }, [previewMode]);

  // Live API loader (Stage 3A)
  useEffect(() => {
    if (previewMode) return;
    let active = true;

    const loadLive = async () => {
      setLiveStatus('loading');
      setLiveError(null);

      try {
        const result = await listInstitutesLive({
          search: appliedSearch || undefined,
          status: statusFilter,
          page,
          limit: PAGE_LIMIT,
        });
        if (!active) return;
        setLiveInstitutes(result.items);
        setLiveMeta(result.meta);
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
          err instanceof Error ? err.message : 'Unable to load institutes from the backend.'
        );
      }
    };

    void loadLive();
    return () => {
      active = false;
    };
  }, [previewMode, appliedSearch, statusFilter, page, reloadNonce]);

  const handleRefresh = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  const handleClearFilters = useCallback(() => {
    setSearchInput('');
    setAppliedSearch('');
    setStatusFilter('all');
    setPage(1);
  }, []);

  const handleStatusFilterChange = (nextStatus: 'all' | 'active' | 'inactive') => {
    setStatusFilter(nextStatus);
    setPage(1);
  };

  // Preview filtered + paginated items
  const previewFiltered = useMemo(() => {
    const q = appliedSearch.toLowerCase();
    return previewInstitutes.filter((inst) => {
      const matchesStatus = statusFilter === 'all' || inst.status === statusFilter;
      const matchesQuery =
        !q ||
        inst.name.toLowerCase().includes(q) ||
        inst.code.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [previewInstitutes, appliedSearch, statusFilter]);

  const previewTotalPages = Math.max(1, Math.ceil(previewFiltered.length / PAGE_LIMIT));
  const previewPaged = useMemo(() => {
    const safePage = Math.min(page, previewTotalPages);
    const start = (safePage - 1) * PAGE_LIMIT;
    return previewFiltered.slice(start, start + PAGE_LIMIT);
  }, [previewFiltered, page, previewTotalPages]);

  const openCreateModal = () => {
    setEditingId(null);
    setFormState(EMPTY_FORM);
    setFormError(null);
    setFieldErrors({});
    setFormOpen(true);
  };

  const openEditModal = (inst: LiveInstitute | PreviewInstitute) => {
    setEditingId(inst.id);
    setFormState({
      code: inst.code,
      name: inst.name,
      domain: inst.domain || '',
      city: inst.city || '',
      state: inst.state || '',
      contactEmail: inst.contactEmail || '',
      contactPhone: inst.contactPhone || '',
    });
    setFormError(null);
    setFieldErrors({});
    setFormOpen(true);
  };

  const handleOpenViewLive = async (inst: LiveInstitute) => {
    setSelectedPreviewInstitute(null);
    setSelectedLiveInstitute(inst);
    setDetailError(null);
    setDetailLoading(true);
    setDetailOpen(true);

    try {
      const fresh = await getInstituteByIdLive(inst.id);
      setSelectedLiveInstitute(fresh);
    } catch (err) {
      if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
        setDetailOpen(false);
        setLiveStatus('auth_expired');
        setLiveError(err.message || 'Your Super Admin session has expired.');
        return;
      }
      setDetailError(err instanceof Error ? err.message : 'Unable to refresh institute details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleOpenViewPreview = (inst: PreviewInstitute) => {
    setSelectedLiveInstitute(null);
    setSelectedPreviewInstitute(inst);
    setDetailError(null);
    setDetailLoading(false);
    setDetailOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formSubmitting) return;

    const normalizedCode = formState.code.trim().toUpperCase();
    const trimmedName = formState.name.trim();
    const normalizedDomain = formState.domain.trim().toLowerCase();

    const localErrors: Record<string, string[]> = {};
    if (!normalizedCode || normalizedCode.length < 2) {
      localErrors.code = ['Institute code must be at least 2 characters.'];
    } else if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(normalizedCode)) {
      localErrors.code = [
        'Institute code must start with a letter or digit and use only letters, digits, hyphens, or underscores.',
      ];
    }

    if (!trimmedName || trimmedName.length < 2) {
      localErrors.name = ['Institute name must be at least 2 characters.'];
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      setFormError('Please fix the highlighted validation errors.');
      return;
    }

    if (previewMode) {
      const duplicateCode = previewInstitutes.some(
        (item) => item.code.toUpperCase() === normalizedCode && item.id !== editingId
      );
      if (duplicateCode) {
        setFieldErrors({ code: [`An institute with code '${normalizedCode}' already exists.`] });
        setFormError(`An institute with code '${normalizedCode}' already exists.`);
        return;
      }

      if (normalizedDomain) {
        const duplicateDomain = previewInstitutes.some(
          (item) => (item.domain || '').toLowerCase() === normalizedDomain && item.id !== editingId
        );
        if (duplicateDomain) {
          setFieldErrors({
            domain: [`An institute with domain '${normalizedDomain}' already exists.`],
          });
          setFormError(`An institute with domain '${normalizedDomain}' already exists.`);
          return;
        }
      }

      if (editingId) {
        setPreviewInstitutes((prev) =>
          prev.map((item) =>
            item.id === editingId
              ? {
                  ...item,
                  code: normalizedCode,
                  name: trimmedName,
                  domain: normalizedDomain,
                  city: formState.city.trim(),
                  state: formState.state.trim(),
                  contactEmail: formState.contactEmail.trim().toLowerCase(),
                  contactPhone: formState.contactPhone.trim(),
                }
              : item
          )
        );
        setFeedback({
          type: 'success',
          message: `Preview updated for institute "${trimmedName}" (local state only).`,
        });
      } else {
        const newItem: PreviewInstitute = {
          id: `inst-preview-${Date.now()}`,
          code: normalizedCode,
          name: trimmedName,
          domain: normalizedDomain,
          city: formState.city.trim(),
          state: formState.state.trim(),
          contactEmail: formState.contactEmail.trim().toLowerCase(),
          contactPhone: formState.contactPhone.trim(),
          status: 'active',
          tpoCount: 0,
          studentCount: 0,
          facultyCount: 0,
          createdAt: new Date().toISOString().slice(0, 10),
        };
        setPreviewInstitutes((prev) => [newItem, ...prev]);
        setFeedback({
          type: 'success',
          message: `Preview created institute "${newItem.name}" (local state only).`,
        });
      }
      setFormOpen(false);
      return;
    }

    const payload: InstituteMutationPayload = {
      code: normalizedCode,
      name: trimmedName,
      domain: normalizedDomain ? normalizedDomain : null,
      city: formState.city.trim() ? formState.city.trim() : null,
      state: formState.state.trim() ? formState.state.trim() : null,
      contactEmail: formState.contactEmail.trim()
        ? formState.contactEmail.trim().toLowerCase()
        : null,
      contactPhone: formState.contactPhone.trim() ? formState.contactPhone.trim() : null,
    };

    setFormSubmitting(true);
    setFormError(null);
    setFieldErrors({});

    try {
      if (editingId) {
        const updated = await updateInstituteLive(editingId, payload);
        setFeedback({
          type: 'success',
          message: `Updated institute "${updated.name}" (${updated.code}).`,
        });
      } else {
        const created = await createInstituteLive(payload);
        setPage(1);
        setFeedback({
          type: 'success',
          message: `Created institute "${created.name}" (${created.code}).`,
        });
      }
      setFormOpen(false);
      handleRefresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.statusCode === 401 || err.statusCode === 403) {
          setFormOpen(false);
          setLiveStatus('auth_expired');
          setLiveError(err.message || 'Your Super Admin session has expired.');
          return;
        }
        if (err.errors) {
          setFieldErrors(err.errors);
        }
        if (err.statusCode === 409) {
          const msgLower = err.message.toLowerCase();
          if (msgLower.includes('code')) {
            setFieldErrors((prev) => ({ ...prev, code: [err.message] }));
          } else if (msgLower.includes('domain')) {
            setFieldErrors((prev) => ({ ...prev, domain: [err.message] }));
          }
        }
        setFormError(err.message || 'Failed to save institute.');
      } else {
        setFormError(err instanceof Error ? err.message : 'Failed to save institute.');
      }
    } finally {
      setFormSubmitting(false);
    }
  };

  const requestStatusToggle = (inst: {
    id: string;
    name: string;
    code: string;
    status: 'active' | 'inactive';
  }) => {
    setStatusModalError(null);
    setStatusConfirmTarget({
      id: inst.id,
      name: inst.name,
      code: inst.code,
      currentStatus: inst.status,
      nextStatus: inst.status === 'active' ? 'inactive' : 'active',
    });
  };

  const handleConfirmStatusChange = async () => {
    if (!statusConfirmTarget || statusSubmitting) return;

    if (previewMode) {
      setPreviewInstitutes((prev) =>
        prev.map((item) =>
          item.id === statusConfirmTarget.id
            ? { ...item, status: statusConfirmTarget.nextStatus }
            : item
        )
      );
      setFeedback({
        type: 'success',
        message: `Preview status changed to "${statusConfirmTarget.nextStatus}" for ${statusConfirmTarget.code} (local state only).`,
      });
      setStatusConfirmTarget(null);
      return;
    }

    setStatusSubmitting(true);
    setStatusModalError(null);
    try {
      const updated = await updateInstituteStatusLive(
        statusConfirmTarget.id,
        statusConfirmTarget.nextStatus
      );
      setFeedback({
        type: 'success',
        message:
          updated.status === 'inactive'
            ? `Institute "${updated.name}" (${updated.code}) has been deactivated.`
            : `Institute "${updated.name}" (${updated.code}) has been activated.`,
      });
      if (selectedLiveInstitute?.id === updated.id) {
        setSelectedLiveInstitute(updated);
      }
      setStatusConfirmTarget(null);
      handleRefresh();
    } catch (err) {
      if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
        setStatusConfirmTarget(null);
        setLiveStatus('auth_expired');
        setLiveError(err.message || 'Your Super Admin session has expired.');
        return;
      }
      setStatusModalError(
        err instanceof Error ? err.message : 'Unable to update institute status.'
      );
    } finally {
      setStatusSubmitting(false);
    }
  };

  const liveColumns: Column<LiveInstitute>[] = [
    {
      header: 'Institute',
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-semibold text-slate-900 truncate">{row.name}</p>
          <p className="text-xs text-slate-500">
            Code: <span className="font-mono font-semibold text-slate-700">{row.code}</span>
            {row.domain ? ` • ${row.domain}` : ' • No domain set'}
          </p>
        </div>
      ),
    },
    {
      header: 'Location',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {[row.city, row.state].filter(Boolean).join(', ') || '—'}
        </span>
      ),
    },
    {
      header: 'Contact',
      cell: (row) => (
        <div className="text-xs text-slate-600">
          <p className="truncate">{row.contactEmail || '—'}</p>
          {row.contactPhone && <p className="text-slate-400">{row.contactPhone}</p>}
        </div>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge variant={row.status === 'active' ? 'emerald' : 'neutral'} className="capitalize">
          {row.status}
        </Badge>
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => void handleOpenViewLive(row)}>
            <Eye className="w-3.5 h-3.5 mr-1" /> View
          </Button>
          <Button variant="outline" size="sm" onClick={() => openEditModal(row)}>
            <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit
          </Button>
          <Button variant="outline" size="sm" onClick={() => requestStatusToggle(row)}>
            <Power className="w-3.5 h-3.5 mr-1" />
            {row.status === 'active' ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      ),
    },
  ];

  const previewColumns: Column<PreviewInstitute>[] = [
    {
      header: 'Institute',
      cell: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-500">
            Code: <span className="font-mono font-semibold">{row.code}</span>
            {row.domain ? ` • ${row.domain}` : ''}
          </p>
        </div>
      ),
    },
    {
      header: 'Location',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {[row.city, row.state].filter(Boolean).join(', ') || '—'}
        </span>
      ),
    },
    {
      header: 'TPOs / Students',
      cell: (row) => (
        <span className="text-xs text-slate-700">
          {row.tpoCount} TPO • {row.studentCount} Students
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge variant={row.status === 'active' ? 'emerald' : 'neutral'} className="capitalize">
          {row.status}
        </Badge>
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => handleOpenViewPreview(row)}>
            <Eye className="w-3.5 h-3.5 mr-1" /> View
          </Button>
          <Button variant="outline" size="sm" onClick={() => openEditModal(row)}>
            <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit
          </Button>
          <Button variant="outline" size="sm" onClick={() => requestStatusToggle(row)}>
            <Power className="w-3.5 h-3.5 mr-1" />
            {row.status === 'active' ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      ),
    },
  ];

  const hasActiveFilter = Boolean(appliedSearch) || statusFilter !== 'all';
  const currentTotalPages = previewMode ? previewTotalPages : liveMeta.totalPages;
  const currentTotalCount = previewMode ? previewFiltered.length : liveMeta.total;

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Institute Management"
        description={
          previewMode
            ? 'Manage member institutes across the Interora education group (development preview).'
            : 'Create, inspect, update, and manage lifecycle status for member institutes.'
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
              disabled={!previewMode && liveStatus === 'auth_expired'}
            >
              <Plus className="w-4 h-4 mr-1.5" />
              {previewMode ? 'Add Institute (Preview)' : 'Add Institute'}
            </Button>
          </div>
        }
      />

      {previewMode && (
        <PreviewModeBanner
          futureEndpoint="GET / POST / PATCH /api/super-admin/institutes"
          note="Development preview mode is active; changes remain in local browser memory only."
        />
      )}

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
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
            <div className="md:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <Input
                placeholder="Search institute name or code..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select
              value={statusFilter}
              onChange={(e) =>
                handleStatusFilterChange(e.target.value as 'all' | 'active' | 'inactive')
              }
              options={[
                { value: 'all', label: 'All Statuses' },
                { value: 'active', label: 'Active Only' },
                { value: 'inactive', label: 'Inactive Only' },
              ]}
            />
          </div>

          {!previewMode && liveStatus === 'loading' ? (
            <LoadingState message="Loading institutes..." />
          ) : !previewMode && liveStatus === 'error' ? (
            <Alert type="error" title="Unable to Load Institutes">
              <div className="space-y-3">
                <p>{liveError || 'An error occurred while loading institutes.'}</p>
                <Button variant="outline" size="sm" onClick={handleRefresh}>
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
                </Button>
              </div>
            </Alert>
          ) : previewMode ? (
            previewPaged.length === 0 ? (
              <EmptyState
                icon={<Building2 className="w-6 h-6" />}
                title={hasActiveFilter ? 'No Matching Institutes' : 'No Preview Institutes'}
                description={
                  hasActiveFilter
                    ? 'No preview institutes matched your search or status filter.'
                    : 'Create an institute in preview mode to inspect the workflow.'
                }
                action={
                  hasActiveFilter ? (
                    <Button variant="outline" size="sm" onClick={handleClearFilters}>
                      Clear Filters
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" onClick={openCreateModal}>
                      <Plus className="w-4 h-4 mr-1.5" /> Add Institute
                    </Button>
                  )
                }
              />
            ) : (
              <Table columns={previewColumns} data={previewPaged} keyExtractor={(row) => row.id} />
            )
          ) : liveInstitutes.length === 0 ? (
            <EmptyState
              icon={<Building2 className="w-6 h-6" />}
              title={hasActiveFilter ? 'No Matching Institutes' : 'No Institutes Created Yet'}
              description={
                hasActiveFilter
                  ? 'No institutes matched your search or status filter.'
                  : 'Create your first institute to begin building the education group directory.'
              }
              action={
                hasActiveFilter ? (
                  <Button variant="outline" size="sm" onClick={handleClearFilters}>
                    Clear Filters
                  </Button>
                ) : (
                  <Button variant="primary" size="sm" onClick={openCreateModal}>
                    <Plus className="w-4 h-4 mr-1.5" /> Create Institute
                  </Button>
                )
              }
            />
          ) : (
            <Table columns={liveColumns} data={liveInstitutes} keyExtractor={(row) => row.id} />
          )}

          {(previewMode || liveStatus === 'ready') && currentTotalCount > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500">
              <span>
                Showing page <strong className="text-slate-800">{page}</strong> of{' '}
                <strong className="text-slate-800">{currentTotalPages}</strong> ({currentTotalCount}{' '}
                {currentTotalCount === 1 ? 'institute' : 'institutes'})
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

      {/* Details Modal */}
      <Modal
        isOpen={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setSelectedLiveInstitute(null);
          setSelectedPreviewInstitute(null);
          setDetailError(null);
        }}
        title={
          selectedLiveInstitute?.name || selectedPreviewInstitute?.name || 'Institute Details'
        }
        description={previewMode ? 'Preview institute profile' : 'Live institute profile metadata'}
      >
        {detailLoading && !selectedLiveInstitute ? (
          <LoadingState message="Loading institute details..." />
        ) : (
          <div className="space-y-3 text-xs">
            {detailError && (
              <Alert type="error" title="Refresh Warning">
                {detailError}
              </Alert>
            )}

            {selectedLiveInstitute && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-500 block">Institute Code</span>
                  <span className="font-mono font-bold text-slate-900">
                    {selectedLiveInstitute.code}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Status</span>
                  <Badge
                    variant={selectedLiveInstitute.status === 'active' ? 'emerald' : 'neutral'}
                    className="capitalize mt-0.5"
                  >
                    {selectedLiveInstitute.status}
                  </Badge>
                </div>
                <div>
                  <span className="text-slate-500 block">Domain</span>
                  <span className="font-medium text-slate-800">
                    {selectedLiveInstitute.domain || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Location</span>
                  <span className="font-medium text-slate-800">
                    {[selectedLiveInstitute.city, selectedLiveInstitute.state]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Contact Email</span>
                  <span className="font-medium text-slate-800 break-all">
                    {selectedLiveInstitute.contactEmail || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Contact Phone</span>
                  <span className="font-medium text-slate-800">
                    {selectedLiveInstitute.contactPhone || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Created At</span>
                  <span className="font-medium text-slate-800">
                    {formatDateTime(selectedLiveInstitute.createdAt)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Updated At</span>
                  <span className="font-medium text-slate-800">
                    {formatDateTime(selectedLiveInstitute.updatedAt)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Deactivated At</span>
                  <span className="font-medium text-slate-800">
                    {formatDateTime(selectedLiveInstitute.deactivatedAt)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Institute ID</span>
                  <span className="font-mono text-[11px] text-slate-700 break-all">
                    {selectedLiveInstitute.id}
                  </span>
                </div>
              </div>
            )}

            {selectedPreviewInstitute && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-500 block">Institute Code</span>
                  <span className="font-mono font-bold text-slate-900">
                    {selectedPreviewInstitute.code}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Status</span>
                  <Badge
                    variant={selectedPreviewInstitute.status === 'active' ? 'emerald' : 'neutral'}
                    className="capitalize mt-0.5"
                  >
                    {selectedPreviewInstitute.status}
                  </Badge>
                </div>
                <div>
                  <span className="text-slate-500 block">Domain</span>
                  <span className="font-medium text-slate-800">
                    {selectedPreviewInstitute.domain || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Location</span>
                  <span className="font-medium text-slate-800">
                    {[selectedPreviewInstitute.city, selectedPreviewInstitute.state]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Contact Email</span>
                  <span className="font-medium text-slate-800">
                    {selectedPreviewInstitute.contactEmail || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Contact Phone</span>
                  <span className="font-medium text-slate-800">
                    {selectedPreviewInstitute.contactPhone || '—'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={formOpen}
        onClose={() => {
          if (!formSubmitting) setFormOpen(false);
        }}
        title={
          editingId
            ? previewMode
              ? 'Edit Institute (Preview)'
              : 'Edit Institute'
            : previewMode
              ? 'Create Institute (Preview)'
              : 'Create Institute'
        }
        description={
          previewMode
            ? 'Updates local preview state only.'
            : 'Code is normalized to UPPERCASE and optional domain to lowercase.'
        }
      >
        <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-3">
          {formError && (
            <Alert type="error" title="Validation or Conflict Error">
              {formError}
            </Alert>
          )}

          <div>
            <Input
              label="Institute Name"
              required
              disabled={formSubmitting}
              placeholder="e.g. Interora Institute of Technology"
              value={formState.name}
              onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
            />
            {fieldErrors.name?.[0] && (
              <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.name[0]}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Input
                label="Unique Code"
                required
                disabled={formSubmitting}
                placeholder="e.g. IIT-MAIN"
                value={formState.code}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, code: e.target.value.toUpperCase() }))
                }
              />
              {fieldErrors.code?.[0] && (
                <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.code[0]}</p>
              )}
            </div>
            <div>
              <Input
                label="Domain (Optional)"
                disabled={formSubmitting}
                placeholder="e.g. campus.interora.edu"
                value={formState.domain}
                onChange={(e) => setFormState((s) => ({ ...s, domain: e.target.value }))}
              />
              {fieldErrors.domain?.[0] && (
                <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.domain[0]}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Input
                label="City (Optional)"
                disabled={formSubmitting}
                value={formState.city}
                onChange={(e) => setFormState((s) => ({ ...s, city: e.target.value }))}
              />
              {fieldErrors.city?.[0] && (
                <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.city[0]}</p>
              )}
            </div>
            <div>
              <Input
                label="State (Optional)"
                disabled={formSubmitting}
                value={formState.state}
                onChange={(e) => setFormState((s) => ({ ...s, state: e.target.value }))}
              />
              {fieldErrors.state?.[0] && (
                <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.state[0]}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Input
                label="Contact Email (Optional)"
                type="email"
                disabled={formSubmitting}
                placeholder="tpo@campus.edu"
                value={formState.contactEmail}
                onChange={(e) => setFormState((s) => ({ ...s, contactEmail: e.target.value }))}
              />
              {fieldErrors.contactEmail?.[0] && (
                <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.contactEmail[0]}</p>
              )}
            </div>
            <div>
              <Input
                label="Contact Phone (Optional)"
                disabled={formSubmitting}
                placeholder="+91 20 4100 2200"
                value={formState.contactPhone}
                onChange={(e) => setFormState((s) => ({ ...s, contactPhone: e.target.value }))}
              />
              {fieldErrors.contactPhone?.[0] && (
                <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.contactPhone[0]}</p>
              )}
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={formSubmitting}
              onClick={() => setFormOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={formSubmitting}>
              {formSubmitting
                ? 'Saving...'
                : previewMode
                  ? 'Save Preview'
                  : editingId
                    ? 'Save Changes'
                    : 'Create Institute'}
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
            ? 'Confirm Institute Deactivation'
            : 'Confirm Institute Activation'
        }
        description={
          statusConfirmTarget
            ? `${statusConfirmTarget.name} (${statusConfirmTarget.code})`
            : undefined
        }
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
                ? `Are you sure you want to deactivate institute "${statusConfirmTarget.name}" (${statusConfirmTarget.code})? Its status will become inactive and deactivatedAt will be recorded. Hard deletion is disabled so historical governance remains intact.`
                : `Activate institute "${statusConfirmTarget.name}" (${statusConfirmTarget.code})? Its status will become active and deactivatedAt will be cleared.`}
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
