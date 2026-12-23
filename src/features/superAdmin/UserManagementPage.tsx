import React, { useEffect, useMemo, useState } from 'react';
import {
  PageHeader,
  Card,
  Table,
  Badge,
  Button,
  Input,
  Select,
  Modal,
  type Column,
} from '@/components';
import { Search, Eye, ShieldAlert } from 'lucide-react';
import { fetchPlatformUsersPreview } from '@/services/api/superAdminService';
import type { PreviewPlatformUser } from '@/features/superAdmin/previewData';
import { PreviewModeBanner } from './components/PreviewModeBanner';

export const UserManagementPage: React.FC = () => {
  const [users, setUsers] = useState<PreviewPlatformUser[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedUser, setSelectedUser] = useState<PreviewPlatformUser | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void fetchPlatformUsersPreview().then((res) => setUsers(res.data));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const matchesRole = roleFilter === 'all' || u.role === roleFilter;
      const matchesStatus = statusFilter === 'all' || u.accountStatus === statusFilter;
      const matchesQuery =
        !q ||
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.instituteName.toLowerCase().includes(q);
      return matchesRole && matchesStatus && matchesQuery;
    });
  }, [users, search, roleFilter, statusFilter]);

  const handleToggleUserStatus = (user: PreviewPlatformUser) => {
    if (user.role === 'super_admin') {
      setNotice('Protected guard: Super Admin status cannot be changed from HTTP user tables.');
      return;
    }
    const nextStatus = user.accountStatus === 'active' ? 'suspended' : 'active';
    setUsers((prev) =>
      prev.map((u) => (u.id === user.id ? { ...u, accountStatus: nextStatus } : u))
    );
    setNotice(
      `Preview status updated to "${nextStatus}" for ${user.email} (Stage 7 bumps tokenVersion).`
    );
  };

  const columns: Column<PreviewPlatformUser>[] = [
    {
      header: 'User',
      cell: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.fullName}</p>
          <p className="text-xs text-slate-500">{row.email}</p>
        </div>
      ),
    },
    {
      header: 'Role',
      cell: (row) => (
        <Badge
          variant={
            row.role === 'super_admin'
              ? 'rose'
              : row.role === 'tpo' || row.role === 'admin'
              ? 'indigo'
              : 'neutral'
          }
          className="font-mono"
        >
          {row.role}
        </Badge>
      ),
    },
    {
      header: 'Scope / Institute',
      cell: (row) => <span className="text-xs text-slate-600">{row.instituteName}</span>,
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge
          variant={
            row.accountStatus === 'active'
              ? 'emerald'
              : row.accountStatus === 'pending'
              ? 'amber'
              : 'rose'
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
          <Button variant="ghost" size="sm" onClick={() => setSelectedUser(row)}>
            <Eye className="w-3.5 h-3.5 mr-1" /> Inspect
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={row.role === 'super_admin'}
            onClick={() => handleToggleUserStatus(row)}
          >
            {row.role === 'super_admin' ? (
              <>
                <ShieldAlert className="w-3.5 h-3.5 mr-1" /> Protected
              </>
            ) : row.accountStatus === 'active' ? (
              'Suspend'
            ) : (
              'Activate'
            )}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Platform User Management"
        description="Cross-institute user visibility and account status governance."
      />

      <PreviewModeBanner futureEndpoint="GET / PATCH /api/super-admin/users" />

      {notice && (
        <div className="px-4 py-2.5 bg-indigo-50 border border-indigo-200 text-indigo-800 rounded-xl text-xs font-medium flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" className="underline ml-4 cursor-pointer" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      <Card>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              placeholder="Search name, email, or institute..."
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
              { value: 'super_admin', label: 'super_admin' },
              { value: 'tpo', label: 'tpo' },
              { value: 'admin', label: 'admin (legacy)' },
              { value: 'hod', label: 'hod' },
              { value: 'faculty', label: 'faculty' },
              { value: 'company', label: 'company' },
              { value: 'mentor', label: 'mentor' },
              { value: 'student', label: 'student' },
            ]}
          />
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Statuses' },
              { value: 'active', label: 'Active' },
              { value: 'pending', label: 'Pending' },
              { value: 'suspended', label: 'Suspended' },
              { value: 'inactive', label: 'Inactive' },
            ]}
          />
        </div>

        <Table columns={columns} data={filtered} keyExtractor={(row) => row.id} />
      </Card>

      <Modal
        isOpen={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        title={selectedUser?.fullName || 'User Profile'}
        description="Credential fields are never returned or displayed."
      >
        {selectedUser && (
          <div className="space-y-3 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-slate-500 block">Email</span>
                <span className="font-semibold text-slate-900">{selectedUser.email}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Role</span>
                <span className="font-mono font-semibold text-slate-900">{selectedUser.role}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Scope</span>
                <span className="font-medium text-slate-800">{selectedUser.instituteName}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Account Status</span>
                <span className="font-medium capitalize text-slate-800">
                  {selectedUser.accountStatus}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
