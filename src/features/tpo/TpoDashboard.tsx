import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  LoadingState,
  PageHeader,
  StatCard,
} from '@/components';
import {
  ArrowRight,
  Award,
  Briefcase,
  Building2,
  FileText,
  RefreshCw,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { fetchTpoOverview, type TpoOverviewData } from '@/services/api/tpoService';

export const TpoDashboard: React.FC = () => {
  const [data, setData] = useState<TpoOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const overview = await fetchTpoOverview();
      setData(overview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load placement overview.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const instituteLabel = data?.institute
    ? `${data.institute.name} (${data.institute.code})`
    : 'Assigned Institute';

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="TPO Placement Dashboard"
        description={`Institute-scoped placement operations for ${instituteLabel}.`}
        action={
          <Button variant="outline" size="sm" onClick={() => void loadOverview()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {loading ? (
        <Card>
          <LoadingState message="Loading institute placement overview..." />
        </Card>
      ) : error ? (
        <Alert type="error" title="Unable to Load Overview">
          <div className="space-y-3">
            <p>{error}</p>
            <Button variant="outline" size="sm" onClick={() => void loadOverview()}>
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
            </Button>
          </div>
        </Alert>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
            <StatCard
              title="Total Students"
              value={data.metrics.totalStudents}
              description="In your institute"
              icon={Users}
            />
            <StatCard
              title="Eligible Students"
              value={data.metrics.eligibleStudents}
              description="Active accounts"
              icon={UserCheck}
            />
            <StatCard
              title="Active Drives"
              value={data.metrics.activeDrives}
              description="Open postings"
              icon={Briefcase}
            />
            <StatCard
              title="Applications"
              value={data.metrics.totalApplications}
              description="Institute submissions"
              icon={FileText}
            />
            <StatCard
              title="Students Placed"
              value={data.metrics.studentsPlaced}
              description="Selected/accepted"
              icon={Award}
            />
            <StatCard
              title="Placement Rate"
              value={`${data.metrics.placementPercentage}%`}
              description="Placed / total"
              icon={TrendingUp}
            />
          </div>

          <Card
            title="Institute Scope"
            action={
              <Badge variant={data.institute?.status === 'active' ? 'emerald' : 'neutral'}>
                {data.institute?.status || 'active'}
              </Badge>
            }
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-600">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-semibold text-slate-900">{data.institute?.name || '—'}</p>
                  <p className="text-slate-500 mt-0.5">
                    Code: <span className="font-mono font-semibold">{data.institute?.code || '—'}</span>
                    {data.institute?.city || data.institute?.state
                      ? ` • ${[data.institute?.city, data.institute?.state].filter(Boolean).join(', ')}`
                      : ''}
                  </p>
                </div>
              </div>
              <span className="text-[11px] text-slate-500">
                All student and application metrics are restricted strictly to your assigned institute.
              </span>
            </div>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                title: 'Student Management',
                description: 'Search, filter, and inspect institute students and placement eligibility.',
                to: '/tpo/students',
              },
              {
                title: 'Placement Drives',
                description: 'Review open placement drives, eligibility criteria, and deadlines.',
                to: '/tpo/drives',
              },
              {
                title: 'Applications',
                description: 'Track student applications and current review statuses.',
                to: '/tpo/applications',
              },
            ].map((item) => (
              <Card key={item.to} title={item.title}>
                <p className="text-xs text-slate-500 mb-4 leading-relaxed">{item.description}</p>
                <Link to={item.to}>
                  <Button variant="outline" size="sm" className="w-full justify-between text-xs">
                    <span>Open Section</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </Card>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
};
