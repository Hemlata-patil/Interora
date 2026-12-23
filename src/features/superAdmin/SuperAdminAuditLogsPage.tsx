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
import { Search, Eye } from 'lucide-react';
import { fetchSuperAdminAuditLogsPreview } from '@/services/api/superAdminService';
import type { PreviewAuditLogEntry } from '@/features/superAdmin/previewData';
import { PreviewModeBanner } from './components/PreviewModeBanner';

export const SuperAdminAuditLogsPage: React.FC = () => {
  const [logs, setLogs] = useState<PreviewAuditLogEntry[]>([]);
  const [search, setSearch] = useState('');
  const [actorRoleFilter, setActorRoleFilter] = useState('all');
  const [entityTypeFilter, setEntityTypeFilter] = useState('all');
  const [selectedLog, setSelectedLog] = useState<PreviewAuditLogEntry | null>(null);

  useEffect(() => {
    void fetchSuperAdminAuditLogsPreview().then((res) => setLogs(res.data));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      const roleVal = log.actorRole || 'anonymous';
      const matchesRole = actorRoleFilter === 'all' || roleVal === actorRoleFilter;
      const matchesEntity = entityTypeFilter === 'all' || log.entityType === entityTypeFilter;
      const matchesQuery =
        !q ||
        log.action.toLowerCase().includes(q) ||
        (log.actorName || '').toLowerCase().includes(q) ||
        JSON.stringify(log.details).toLowerCase().includes(q);
      return matchesRole && matchesEntity && matchesQuery;
    });
  }, [logs, search, actorRoleFilter, entityTypeFilter]);

  const columns: Column<PreviewAuditLogEntry>[] = [
    {
      header: 'Action',
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.action}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">{row.createdAt}</p>
        </div>
      ),
    },
    {
      header: 'Actor Role',
      cell: (row) => (
        <Badge
          variant={
            row.actorRole === 'super_admin'
              ? 'indigo'
              : row.actorRole === 'system_cli'
              ? 'sky'
              : 'neutral'
          }
          className="font-mono"
        >
          {row.actorRole || 'anonymous'}
        </Badge>
      ),
    },
    {
      header: 'Entity Target',
      cell: (row) => (
        <div className="text-xs">
          <span className="font-semibold text-slate-800">{row.entityType}</span>
          <span className="block font-mono text-[11px] text-slate-500">
            {row.entityId ?? 'null (auth/global)'}
          </span>
        </div>
      ),
    },
    {
      header: 'IP Address',
      cell: (row) => <span className="font-mono text-xs text-slate-600">{row.ipAddress || '—'}</span>,
    },
    {
      header: 'Details',
      className: 'text-right',
      cell: (row) => (
        <Button variant="ghost" size="sm" onClick={() => setSelectedLog(row)}>
          <Eye className="w-3.5 h-3.5 mr-1" /> Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Platform Audit Logs"
        description="Sanitized immutable security, CLI provisioning, and governance event trail."
      />

      <PreviewModeBanner
        futureEndpoint="GET /api/super-admin/audit-logs"
        note="Passwords, hashes, cookies, and JWTs are never stored in audit records."
      />

      <Card>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              placeholder="Search action or metadata..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={actorRoleFilter}
            onChange={(e) => setActorRoleFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Actor Roles' },
              { value: 'super_admin', label: 'super_admin' },
              { value: 'system_cli', label: 'system_cli' },
              { value: 'anonymous', label: 'anonymous (failed auth)' },
            ]}
          />
          <Select
            value={entityTypeFilter}
            onChange={(e) => setEntityTypeFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Entity Types' },
              { value: 'profile', label: 'profile' },
              { value: 'auth', label: 'auth' },
            ]}
          />
        </div>

        <Table columns={columns} data={filtered} keyExtractor={(row) => row.id} />
      </Card>

      <Modal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog?.action || 'Audit Event'}
        description="Sanitized JSON payload"
      >
        {selectedLog && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div>
                <span className="text-slate-500 block">Actor Role</span>
                <span className="font-mono font-semibold">{selectedLog.actorRole || 'null'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Entity ID</span>
                <span className="font-mono font-semibold">{selectedLog.entityId || 'null'}</span>
              </div>
            </div>
            <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg overflow-x-auto text-[11px] font-mono">
              {JSON.stringify(selectedLog.details, null, 2)}
            </pre>
          </div>
        )}
      </Modal>
    </div>
  );
};
