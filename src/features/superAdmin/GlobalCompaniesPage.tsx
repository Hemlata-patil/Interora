import React, { useCallback, useEffect, useState } from 'react';
import { Building2, RefreshCw } from 'lucide-react';
import { Alert, Button, Card, EmptyState, LoadingState, PageHeader } from '@/components';
import {
  fetchSuperAdminOverviewLive,
  type LiveSuperAdminOverviewData,
} from '@/services/api/superAdminService';

export const GlobalCompaniesPage: React.FC = () => {
  const [data, setData] = useState<LiveSuperAdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchSuperAdminOverviewLive());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load company statistics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const byStatus = data?.companies.byApprovalStatus ?? {};

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Global Companies"
        description="Persisted global company counts from the platform database."
        action={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {error && <Alert type="error">{error}</Alert>}

      {loading ? (
        <LoadingState message="Loading company data..." />
      ) : error ? (
        <Card className="p-6">
          <EmptyState
            icon={<Building2 className="w-6 h-6" />}
            title="Unable to Load Companies"
            description="Check backend connectivity and try again."
            action={
              <Button variant="outline" size="sm" onClick={() => void load()}>
                Retry
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 uppercase">Total Companies</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{data?.companies.total ?? 0}</p>
            </Card>
            {Object.entries(byStatus).map(([status, count]) => (
              <Card key={status} className="p-4">
                <p className="text-xs font-medium text-slate-500 uppercase">{status}</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{String(count)}</p>
              </Card>
            ))}
          </div>

          <Card className="p-6">
            <EmptyState
              icon={<Building2 className="w-6 h-6" />}
              title="Detailed Company Directory Pending Backend API"
              description="Preview mock companies have been removed. Company-sharing and full Super Admin company listing APIs will be wired in the dedicated company-sharing phase."
            />
          </Card>
        </>
      )}
    </div>
  );
};
