import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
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
import { Edit2, Plus, Power, RefreshCw, Search, ShieldCheck, Users } from 'lucide-react';
import {
  createTpoTeamMember,
  fetchTpoTeam,
  fetchTpoTeamActivity,
  updateTpoTeamMember,
  updateTpoTeamMemberStatus,
  type TpoTeamActivityRecord,
  type TpoTeamMemberRecord,
  type TpoTeamSubRole,
} from '@/services/api/tpoService';
import { getCachedCurrentUser } from '@/services/api/backendService';

const ROLE_LABELS: Record<string, string> = {
  tpo: 'Head TPO',
  tpo_coordinator: 'Coordinator',
  tpo_staff: 'Staff',
  tpo_viewer: 'Viewer',
};

export const TpoTeamPage: React.FC = () => {
  const currentUser = getCachedCurrentUser();
  const isHeadTpo = currentUser?.role === 'tpo';
  const isDeanReadOnly = currentUser?.role === 'dean';

  const [members, setMembers] = useState<TpoTeamMemberRecord[]>([]);
  const [activity, setActivity] = useState<TpoTeamActivityRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TpoTeamMemberRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [createForm, setCreateForm] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'tpo_coordinator' as TpoTeamSubRole,
    phone: '',
    designation: '',
  });
  const [editForm, setEditForm] = useState({
    fullName: '',
    role: 'tpo_coordinator' as TpoTeamSubRole,
    phone: '',
    designation: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [teamList, activityList] = await Promise.all([
        fetchTpoTeam(),
        fetchTpoTeamActivity(),
      ]);
      setMembers(teamList);
      setActivity(activityList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load TPO team.');
      setMembers([]);
      setActivity([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isHeadTpo && !isDeanReadOnly) return;
    void loadData();
  }, [isHeadTpo, isDeanReadOnly, loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      const matchesRole = roleFilter === 'all' || m.role === roleFilter;
      const matchesStatus = statusFilter === 'all' || m.accountStatus === statusFilter;
      const matchesQuery =
        !q ||
        m.fullName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.designation || '').toLowerCase().includes(q);
      return matchesRole && matchesStatus && matchesQuery;
    });
  }, [members, search, roleFilter, statusFilter]);

  if (!isHeadTpo && !isDeanReadOnly) {
    return <Navigate to="/tpo" replace />;
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await createTpoTeamMember({
        fullName: createForm.fullName.trim(),
        email: createForm.email.trim().toLowerCase(),
        password: createForm.password,
        role: createForm.role,
        phone: createForm.phone.trim() || undefined,
        designation: createForm.designation.trim() || undefined,
      });
      setCreateOpen(false);
      setCreateForm({
        fullName: '',
        email: '',
        password: '',
        role: 'tpo_coordinator',
        phone: '',
        designation: '',
      });
      setFeedback({ type: 'success', message: 'TPO team member account created.' });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to create team member.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await updateTpoTeamMember(editingMember.id, {
        fullName: editForm.fullName.trim(),
        role: editForm.role,
        phone: editForm.phone.trim() || null,
        designation: editForm.designation.trim() || null,
      });
      setEditingMember(null);
      setFeedback({ type: 'success', message: 'Team member updated.' });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update team member.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (member: TpoTeamMemberRecord) => {
    const nextStatus = member.accountStatus === 'active' ? 'inactive' : 'active';
    setFeedback(null);
    try {
      await updateTpoTeamMemberStatus(member.id, nextStatus);
      setFeedback({
        type: 'success',
        message: `${member.fullName} is now ${nextStatus}.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update account status.',
      });
    }
  };

  const columns: Column<TpoTeamMemberRecord>[] = [
    {
      header: 'Member',
      cell: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.fullName}</p>
          <p className="text-xs text-slate-500">{row.email}</p>
          {row.designation && <p className="text-[11px] text-slate-400">{row.designation}</p>}
        </div>
      ),
    },
    {
      header: 'Role',
      cell: (row) => (
        <Badge variant={row.role === 'tpo' ? 'indigo' : 'neutral'}>
          {ROLE_LABELS[row.role] || row.role}
        </Badge>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge variant={row.accountStatus === 'active' ? 'emerald' : 'neutral'}>
          {row.accountStatus}
        </Badge>
      ),
    },
    {
      header: 'Permissions',
      cell: (row) => (
        <span className="text-[11px] text-slate-600">{row.permissions.length} granted</span>
      ),
    },
    ...(isHeadTpo
      ? [
          {
            header: 'Actions',
            className: 'text-right',
            cell: (row: TpoTeamMemberRecord) =>
              row.role === 'tpo' ? (
                <span className="text-[11px] text-slate-400">Head TPO</span>
              ) : (
                <div className="flex items-center justify-end gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingMember(row);
                      setEditForm({
                        fullName: row.fullName,
                        role: row.role as TpoTeamSubRole,
                        phone: row.phone || '',
                        designation: row.designation || '',
                      });
                    }}
                  >
                    <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void handleToggleStatus(row)}>
                    <Power className="w-3.5 h-3.5 mr-1" />
                    {row.accountStatus === 'active' ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="TPO Team Management"
        description={
          isHeadTpo
            ? 'Create independent Coordinator, Staff, and Viewer accounts for your institute.'
            : 'Read-only visibility into your institute placement team.'
        }
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            {isHeadTpo && (
              <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="w-4 h-4 mr-1.5" /> Add Member
              </Button>
            )}
          </div>
        }
      />

      {isDeanReadOnly && (
        <Alert type="info">
          Read-only view: Deans can inspect TPO team membership and activity for their institute but
          cannot create, edit, or deactivate team accounts.
        </Alert>
      )}

      {feedback && (
        <Alert type={feedback.type} title={feedback.type === 'success' ? 'Success' : 'Error'}>
          {feedback.message}
        </Alert>
      )}

      <Card>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              placeholder="Search name, email, or designation..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Roles' },
              { value: 'tpo', label: 'Head TPO' },
              { value: 'tpo_coordinator', label: 'Coordinator' },
              { value: 'tpo_staff', label: 'Staff' },
              { value: 'tpo_viewer', label: 'Viewer' },
            ]}
          />
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Statuses' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
            ]}
          />
        </div>

        {loading ? (
          <LoadingState message="Loading team members..." />
        ) : error ? (
          <Alert type="error" title="Unable to Load Team">
            <div className="space-y-3">
              <p>{error}</p>
              <Button variant="outline" size="sm" onClick={() => void loadData()}>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
              </Button>
            </div>
          </Alert>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No Team Members Found"
            description="No TPO team accounts matched your filter."
          />
        ) : (
          <Table columns={columns} data={filtered} keyExtractor={(row) => row.id} />
        )}
      </Card>

      <Card title="Recent Team Activity" subtitle="Institute-scoped TPO audit trail">
        {activity.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No team activity recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {activity.map((a) => (
              <div key={a.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-indigo-500 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-slate-800 truncate">{a.action}</p>
                    <p className="text-slate-500">
                      Role: {ROLE_LABELS[a.actorRole || ''] || a.actorRole || '—'} • Entity:{' '}
                      {a.entityType}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {new Date(a.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {isHeadTpo && (
        <>
          <Modal
            isOpen={createOpen}
            onClose={() => !submitting && setCreateOpen(false)}
            title="Add TPO Team Member"
            description="Creates an independent login account linked strictly to your institute."
          >
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-3 text-xs">
              <Input
                label="Full Name"
                required
                value={createForm.fullName}
                onChange={(e) => setCreateForm((s) => ({ ...s, fullName: e.target.value }))}
              />
              <Input
                label="Email"
                type="email"
                required
                value={createForm.email}
                onChange={(e) => setCreateForm((s) => ({ ...s, email: e.target.value }))}
              />
              <Input
                label="Initial Password (min 12 chars)"
                type="password"
                required
                minLength={12}
                value={createForm.password}
                onChange={(e) => setCreateForm((s) => ({ ...s, password: e.target.value }))}
              />
              <Select
                label="Team Role"
                value={createForm.role}
                onChange={(e) =>
                  setCreateForm((s) => ({ ...s, role: e.target.value as TpoTeamSubRole }))
                }
                options={[
                  { value: 'tpo_coordinator', label: 'Placement Coordinator' },
                  { value: 'tpo_staff', label: 'Placement Staff' },
                  { value: 'tpo_viewer', label: 'Viewer (Read-Only)' },
                ]}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Designation (Optional)"
                  value={createForm.designation}
                  onChange={(e) => setCreateForm((s) => ({ ...s, designation: e.target.value }))}
                />
                <Input
                  label="Phone (Optional)"
                  value={createForm.phone}
                  onChange={(e) => setCreateForm((s) => ({ ...s, phone: e.target.value }))}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                  {submitting ? 'Creating...' : 'Create Member'}
                </Button>
              </div>
            </form>
          </Modal>

          <Modal
            isOpen={Boolean(editingMember)}
            onClose={() => !submitting && setEditingMember(null)}
            title="Edit Team Member"
          >
            <form onSubmit={(e) => void handleEdit(e)} className="space-y-3 text-xs">
              <Input
                label="Full Name"
                required
                value={editForm.fullName}
                onChange={(e) => setEditForm((s) => ({ ...s, fullName: e.target.value }))}
              />
              <Select
                label="Team Role"
                value={editForm.role}
                onChange={(e) =>
                  setEditForm((s) => ({ ...s, role: e.target.value as TpoTeamSubRole }))
                }
                options={[
                  { value: 'tpo_coordinator', label: 'Placement Coordinator' },
                  { value: 'tpo_staff', label: 'Placement Staff' },
                  { value: 'tpo_viewer', label: 'Viewer (Read-Only)' },
                ]}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Designation"
                  value={editForm.designation}
                  onChange={(e) => setEditForm((s) => ({ ...s, designation: e.target.value }))}
                />
                <Input
                  label="Phone"
                  value={editForm.phone}
                  onChange={(e) => setEditForm((s) => ({ ...s, phone: e.target.value }))}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingMember(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                  {submitting ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </Modal>
        </>
      )}
    </div>
  );
};
