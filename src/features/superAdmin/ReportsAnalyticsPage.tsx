import React, { useEffect, useState } from 'react';
import {
  PageHeader,
  Card,
  Table,
  Badge,
  ProgressBar,
  StatCard,
  type Column,
} from '@/components';
import { BarChart3, Building2, Users, Award } from 'lucide-react';
import { fetchPlatformReportsPreview } from '@/services/api/superAdminService';
import type { PreviewInstituteReportRow } from '@/features/superAdmin/previewData';
import { PreviewModeBanner } from './components/PreviewModeBanner';

export const ReportsAnalyticsPage: React.FC = () => {
  const [rows, setRows] = useState<PreviewInstituteReportRow[]>([]);

  useEffect(() => {
    void fetchPlatformReportsPreview().then((res) => setRows(res.data));
  }, []);

  const totals = rows.reduce(
    (acc, r) => ({
      students: acc.students + r.students,
      activeAssignments: acc.activeAssignments + r.activeAssignments,
      pposOffered: acc.pposOffered + r.pposOffered,
    }),
    { students: 0, activeAssignments: 0, pposOffered: 0 }
  );

  const columns: Column<PreviewInstituteReportRow>[] = [
    {
      header: 'Institute / Bucket',
      cell: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.instituteName}</p>
          <span className="font-mono text-[11px] text-slate-500">{row.instituteCode}</span>
        </div>
      ),
    },
    {
      header: 'Cohort Counts',
      cell: (row) => (
        <span className="text-xs text-slate-700">
          {row.students} Students • {row.faculty} Faculty • {row.hods} HOD • {row.tpos} TPO
        </span>
      ),
    },
    {
      header: 'Active Internships',
      cell: (row) => <span className="text-xs font-semibold text-slate-800">{row.activeAssignments}</span>,
    },
    {
      header: 'PPOs Offered',
      cell: (row) => <Badge variant="emerald">{row.pposOffered}</Badge>,
    },
    {
      header: 'Placement Rate',
      cell: (row) => (
        <div className="w-36 space-y-1">
          <div className="flex justify-between text-[11px] font-semibold text-slate-700">
            <span>{row.placementRatePct}%</span>
          </div>
          <ProgressBar progress={row.placementRatePct} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Group Reports & Analytics"
        description="Cross-institute placement metrics, cohort totals, and pre-backfill legacy record visibility."
      />

      <PreviewModeBanner
        futureEndpoint="GET /api/super-admin/reports/summary"
        note="Includes an explicit Unassigned / Legacy bucket until multi-institute data backfill."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Institutes & Buckets"
          value={rows.length}
          description="Including legacy bucket"
          icon={Building2}
        />
        <StatCard
          title="Total Students (Preview)"
          value={totals.students}
          description="Across all campuses"
          icon={Users}
        />
        <StatCard
          title="Active Internships"
          value={totals.activeAssignments}
          description="Ongoing placements"
          icon={BarChart3}
        />
        <StatCard
          title="PPO Offers"
          value={totals.pposOffered}
          description="Pre-placement conversions"
          icon={Award}
        />
      </div>

      <Card title="Institute-Wise Breakdown (Preview)">
        <Table columns={columns} data={rows} keyExtractor={(row) => row.instituteId} />
      </Card>
    </div>
  );
};
