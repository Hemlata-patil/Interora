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
  Alert,
  type Column,
} from '@/components';
import { Search, Eye, ShieldCheck } from 'lucide-react';
import { fetchGlobalCompaniesPreview } from '@/services/api/superAdminService';
import type { PreviewGlobalCompany } from '@/features/superAdmin/previewData';
import { PreviewModeBanner } from './components/PreviewModeBanner';

export const GlobalCompaniesPage: React.FC = () => {
  const [companies, setCompanies] = useState<PreviewGlobalCompany[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<PreviewGlobalCompany | null>(null);

  useEffect(() => {
    void fetchGlobalCompaniesPreview().then((res) => setCompanies(res.data));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies.filter((c) => {
      const matchesStatus = statusFilter === 'all' || c.approvalStatus === statusFilter;
      const matchesQuery =
        !q ||
        c.companyName.toLowerCase().includes(q) ||
        c.industryDomain.toLowerCase().includes(q) ||
        c.officialEmail.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [companies, search, statusFilter]);

  const columns: Column<PreviewGlobalCompany>[] = [
    {
      header: 'Global Company Record',
      cell: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.companyName}</p>
          <p className="text-xs text-slate-500">{row.industryDomain}</p>
        </div>
      ),
    },
    {
      header: 'Primary Contact',
      cell: (row) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">{row.contactPerson}</p>
          <p className="text-slate-500">{row.officialEmail}</p>
        </div>
      ),
    },
    {
      header: 'Approval / Verification',
      cell: (row) => (
        <div className="flex items-center gap-1.5 flex-wrap">
          <Badge
            variant={
              row.approvalStatus === 'approved'
                ? 'emerald'
                : row.approvalStatus === 'pending'
                ? 'amber'
                : 'rose'
            }
            className="capitalize"
          >
            {row.approvalStatus}
          </Badge>
          {row.verified && (
            <Badge variant="indigo" className="gap-1">
              <ShieldCheck className="w-3 h-3" /> Verified
            </Badge>
          )}
        </div>
      ),
    },
    {
      header: 'Active Postings',
      cell: (row) => <span className="text-xs font-semibold text-slate-700">{row.activePostingsCount}</span>,
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => (
        <Button variant="ghost" size="sm" onClick={() => setSelected(row)}>
          <Eye className="w-3.5 h-3.5 mr-1" /> Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Global Company Registry (Read-Only)"
        description="Inspect platform-wide company records prior to institute sharing and opt-in workflows."
      />

      <PreviewModeBanner futureEndpoint="GET /api/super-admin/companies (Read-Only Stage 6)" />

      <Alert type="warning" title="Deferred Company-Sharing Scope">
        Company verification mutations, <code className="font-mono">InstituteCompanyAccess</code>{' '}
        associations, sharing history, and posting-level institute targeting remain intentionally
        deferred to the Company/TPO integration phase.
      </Alert>

      <Card>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              placeholder="Search company name, industry, or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Approval States' },
              { value: 'approved', label: 'Approved' },
              { value: 'pending', label: 'Pending' },
              { value: 'rejected', label: 'Rejected' },
            ]}
          />
        </div>

        <Table columns={columns} data={filtered} keyExtractor={(row) => row.id} />
      </Card>

      <Modal
        isOpen={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.companyName || 'Company Details'}
        description="Read-only global company inspection"
      >
        {selected && (
          <div className="space-y-3 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-slate-500 block">Industry</span>
                <span className="font-semibold text-slate-900">{selected.industryDomain}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Official Email</span>
                <span className="font-semibold text-slate-900">{selected.officialEmail}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Contact Person</span>
                <span className="font-medium text-slate-800">{selected.contactPerson}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Website</span>
                <span className="font-medium text-indigo-600">{selected.website}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Active Postings</span>
                <span className="font-semibold text-slate-900">{selected.activePostingsCount}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Created</span>
                <span className="font-medium text-slate-800">{selected.createdAt}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
