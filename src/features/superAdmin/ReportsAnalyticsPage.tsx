import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import { Alert, Button, Card, EmptyState, LoadingState, PageHeader } from '@/components';
import {
  fetchSuperAdminOverviewLive,
  type LiveSuperAdminOverviewData,
} from '@/services/api/superAdminService';

export const ReportsAnalyticsPage: React.FC = () => {
  const [data, setData] = useState<LiveSuperAdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchSuperAdminOverviewLive());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Reports & Analytics"
        description="Real database-backed platform summary metrics."
        action={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {error && <Alert type="error">{error}</Alert>}

      {loading ? (
        <LoadingState message="Loading analytics..." />
      ) : error ? (
        <Card className="p-6">
          <EmptyState
            icon={<BarChart3 className="w-6 h-6" />}
            title="Unable to Load Reports"
            description="Check backend connectivity and try again."
            action={
              <Button variant="outline" size="sm" onClick={() => void load()}>
                Retry
              </Button>
            }
          />
        </Card>
      ) : data?.isEmpty ? (
        <Card className="p-6">
          <EmptyState
            icon={<BarChart3 className="w-6 h-6" />}
            title="No report data available."
            description="Metrics will appear once institutes, users, postings, and applications exist."
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 uppercase">Institutes</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{data?.institutes.total ?? 0}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 uppercase">Companies</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{data?.companies.total ?? 0}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 uppercase">Internship Postings</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{data?.postings.total ?? 0}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 uppercase">Applications</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{data?.applications.total ?? 0}</p>
            </Card>
          </div>

          <Card className="p-6">
            <EmptyState
              icon={<BarChart3 className="w-6 h-6" />}
              title="Per-Institute Comparative Reports Pending Backend API"
              description="Fabricated institute comparison rows and placeholder charts have been removed."
            />
          </Card>
        </>
      )}
    </div>
  );
};
