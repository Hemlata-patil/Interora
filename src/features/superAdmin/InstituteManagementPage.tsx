import React, { useCallback, useEffect, useState } from 'react';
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
  getInstituteByIdLive,
  listInstitutesLive,
  replaceInstituteDeanLive,
  updateInstituteDeanStatusLive,
  updateInstituteLive,
  updateInstituteStatusLive,
  type InstituteMutationPayload,
  type LiveInstitute,
  type LivePaginationMeta,
} from '@/services/api/superAdminService';

type LiveLoadStatus = 'loading' | 'ready' | 'error' | 'auth_expired';

interface InstituteFormState {
  code: string;
  name: string;
  domain: string;
  city: string;
  state: string;
  contactEmail: string;
  contactPhone: string;
  deanFullName: string;
  deanEmail: string;
  deanPassword: string;
  deanPhone: string;
}

const EMPTY_FORM: InstituteFormState = {
  code: '',
  name: '',
  domain: '',
  city: '',
  state: '',
  contactEmail: '',
  contactPhone: '',
  deanFullName: '',
  deanEmail: '',
  deanPassword: '',
  deanPhone: '',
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

  // Live state (Stage 3A / Stage 5)
  const [liveStatus, setLiveStatus] = useState<LiveLoadStatus>('loading');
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

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<InstituteFormState>(EMPTY_FORM);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  // Replace / Toggle Dean modal state
  const [replaceDeanOpen, setReplaceDeanOpen] = useState(false);
  const [deanSubmitting, setDeanSubmitting] = useState(false);
  const [deanActionError, setDeanActionError] = useState<string | null>(null);
  const [replaceDeanForm, setReplaceDeanForm] = useState({
    fullName: '',
    email: '',
    password: '',
    phone: '',
  });

  const handleToggleDeanStatus = async (inst: LiveInstitute) => {
    if (!inst.dean) return;
    const nextStatus = inst.dean.accountStatus === 'active' ? 'inactive' : 'active';
    const confirmed = window.confirm(
      nextStatus === 'inactive'
        ? `Deactivate Dean ${inst.dean.fullName}? Their active sessions will be revoked immediately. Existing TPO accounts will be preserved.`
        : `Reactivate Dean ${inst.dean.fullName}?`
    );
    if (!confirmed) return;

    setDeanSubmitting(true);
    setDeanActionError(null);
    try {
      const updated = await updateInstituteDeanStatusLive(inst.id, nextStatus);
      setSelectedLiveInstitute(updated);
      setFeedback({
        type: 'success',
        message: `Dean account is now ${nextStatus}.`,
      });
      handleRefresh();
    } catch (err) {
      setDeanActionError(err instanceof Error ? err.message : 'Unable to update Dean status.');
    } finally {
      setDeanSubmitting(false);
    }
  };

  const handleReplaceDeanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLiveInstitute) return;
    const confirmed = window.confirm(
      `Replace the current Dean for ${selectedLiveInstitute.name}? Previous active Dean sessions will be revoked immediately. Existing TPO accounts will be preserved.`
    );
    if (!confirmed) return;

    setDeanSubmitting(true);
    setDeanActionError(null);
    try {
      const updated = await replaceInstituteDeanLive(selectedLiveInstitute.id, {
        fullName: replaceDeanForm.fullName.trim(),
        email: replaceDeanForm.email.trim().toLowerCase(),
        password: replaceDeanForm.password,
        phone: replaceDeanForm.phone.trim() || null,
      });
      setSelectedLiveInstitute(updated);
      setReplaceDeanOpen(false);
      setReplaceDeanForm({ fullName: '', email: '', password: '', phone: '' });
      setFeedback({
        type: 'success',
        message: `Replaced Dean for ${updated.name}. Previous Dean sessions revoked.`,
      });
      handleRefresh();
    } catch (err) {
      setDeanActionError(err instanceof Error ? err.message : 'Unable to replace Dean.');
    } finally {
      setDeanSubmitting(false);
    }
  };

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

  // Live API loader (Stage 3A)
  useEffect(() => {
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
  }, [appliedSearch, statusFilter, page, reloadNonce]);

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

  const openCreateModal = () => {
    setEditingId(null);
    setFormState(EMPTY_FORM);
    setFormError(null);
    setFieldErrors({});
    setFormOpen(true);
  };

  const openEditModal = (inst: LiveInstitute) => {
    setEditingId(inst.id);
    setFormState({
      code: inst.code,
      name: inst.name,
      domain: inst.domain || '',
      city: inst.city || '',
      state: inst.state || '',
      contactEmail: inst.contactEmail || '',
      contactPhone: inst.contactPhone || '',
      deanFullName: '',
      deanEmail: '',
      deanPassword: '',
      deanPhone: '',
    });
    setFormError(null);
    setFieldErrors({});
    setFormOpen(true);
  };

  const handleOpenViewLive = async (inst: LiveInstitute) => {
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
      ...(!editingId
        ? {
            dean: {
              fullName: formState.deanFullName.trim(),
              email: formState.deanEmail.trim().toLowerCase(),
              password: formState.deanPassword,
              phone: formState.deanPhone.trim() ? formState.deanPhone.trim() : null,
            },
          }
        : {}),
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

  const hasActiveFilter = Boolean(appliedSearch) || statusFilter !== 'all';

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Institute Management"
        description="Create, inspect, update, and manage lifecycle status for member institutes."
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
            <Button
              variant="primary"
              size="sm"
              onClick={openCreateModal}
              disabled={liveStatus === 'auth_expired'}
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Add Institute
            </Button>
          </div>
        }
      />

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

          {liveStatus === 'loading' ? (
            <LoadingState message="Loading institutes..." />
          ) : liveStatus === 'error' ? (
            <Alert type="error" title="Unable to Load Institutes">
              <div className="space-y-3">
                <p>{liveError || 'An error occurred while loading institutes.'}</p>
                <Button variant="outline" size="sm" onClick={handleRefresh}>
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
                </Button>
              </div>
            </Alert>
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

          {liveStatus === 'ready' && liveMeta.total > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500">
              <span>
                Showing page <strong className="text-slate-800">{page}</strong> of{' '}
                <strong className="text-slate-800">{liveMeta.totalPages}</strong> ({liveMeta.total}{' '}
                {liveMeta.total === 1 ? 'institute' : 'institutes'})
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

      {/* Details Modal */}
      <Modal
        isOpen={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setSelectedLiveInstitute(null);
          setDetailError(null);
        }}
        title={selectedLiveInstitute?.name || 'Institute Details'}
        description="Live institute profile metadata"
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
                <div className="sm:col-span-2 pt-2 mt-1 border-t border-slate-200 space-y-2">
                  <span className="text-slate-500 block">Assigned Dean</span>
                  {selectedLiveInstitute.dean ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-900">
                          {selectedLiveInstitute.dean.fullName}
                        </span>
                        <span className="text-xs text-slate-500 ml-2">
                          {selectedLiveInstitute.dean.email}
                        </span>
                      </div>
                      <Badge
                        variant={
                          selectedLiveInstitute.dean.accountStatus === 'active'
                            ? 'emerald'
                            : 'neutral'
                        }
                      >
                        {selectedLiveInstitute.dean.accountStatus}
                      </Badge>
                    </div>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-600">
                      Assignment Required
                    </span>
                  )}

                  {deanActionError && <Alert type="error">{deanActionError}</Alert>}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={deanSubmitting}
                      onClick={() => {
                        setDeanActionError(null);
                        setReplaceDeanOpen((v) => !v);
                      }}
                    >
                      {selectedLiveInstitute.dean ? 'Replace Dean' : 'Assign Dean'}
                    </Button>
                    {selectedLiveInstitute.dean && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={deanSubmitting}
                        onClick={() => handleToggleDeanStatus(selectedLiveInstitute)}
                      >
                        {selectedLiveInstitute.dean.accountStatus === 'active'
                          ? 'Deactivate Dean'
                          : 'Activate Dean'}
                      </Button>
                    )}
                  </div>

                  {replaceDeanOpen && (
                    <form
                      onSubmit={handleReplaceDeanSubmit}
                      className="mt-2 p-3 rounded-lg bg-white border border-slate-200 space-y-2.5"
                    >
                      <p className="text-xs text-slate-600">
                        Previous active Dean sessions will be revoked immediately. Existing TPO
                        accounts are preserved.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <Input
                          label="New Dean Full Name"
                          required
                          disabled={deanSubmitting}
                          value={replaceDeanForm.fullName}
                          onChange={(e) =>
                            setReplaceDeanForm((s) => ({ ...s, fullName: e.target.value }))
                          }
                        />
                        <Input
                          label="New Dean Email"
                          type="email"
                          required
                          disabled={deanSubmitting}
                          value={replaceDeanForm.email}
                          onChange={(e) =>
                            setReplaceDeanForm((s) => ({ ...s, email: e.target.value }))
                          }
                        />
                        <Input
                          label="Initial Strong Password (12+ chars)"
                          type="password"
                          required
                          disabled={deanSubmitting}
                          value={replaceDeanForm.password}
                          onChange={(e) =>
                            setReplaceDeanForm((s) => ({ ...s, password: e.target.value }))
                          }
                        />
                        <Input
                          label="Phone (Optional)"
                          disabled={deanSubmitting}
                          value={replaceDeanForm.phone}
                          onChange={(e) =>
                            setReplaceDeanForm((s) => ({ ...s, phone: e.target.value }))
                          }
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={deanSubmitting}
                          onClick={() => setReplaceDeanOpen(false)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" variant="primary" size="sm" disabled={deanSubmitting}>
                          {deanSubmitting ? 'Replacing...' : 'Confirm Replace Dean'}
                        </Button>
                      </div>
                    </form>
                  )}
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
        title={editingId ? 'Edit Institute' : 'Create Institute'}
        description="Code is normalized to UPPERCASE and optional domain to lowercase."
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

          {!editingId && (
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                First Institute Dean (Created Atomically)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Dean Full Name"
                  required
                  disabled={formSubmitting}
                  value={formState.deanFullName}
                  onChange={(e) => setFormState((s) => ({ ...s, deanFullName: e.target.value }))}
                />
                <Input
                  label="Dean Email"
                  type="email"
                  required
                  disabled={formSubmitting}
                  value={formState.deanEmail}
                  onChange={(e) => setFormState((s) => ({ ...s, deanEmail: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Dean Initial Password (12+ chars)"
                  type="password"
                  required
                  disabled={formSubmitting}
                  value={formState.deanPassword}
                  onChange={(e) => setFormState((s) => ({ ...s, deanPassword: e.target.value }))}
                />
                <Input
                  label="Dean Phone (Optional)"
                  disabled={formSubmitting}
                  value={formState.deanPhone}
                  onChange={(e) => setFormState((s) => ({ ...s, deanPhone: e.target.value }))}
                />
              </div>
            </div>
          )}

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
