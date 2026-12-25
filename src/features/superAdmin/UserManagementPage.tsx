import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Users } from 'lucide-react';
import { Alert, Button, Card, EmptyState, LoadingState, PageHeader } from '@/components';
import {
  fetchSuperAdminOverviewLive,
  type LiveSuperAdminOverviewData,
} from '@/services/api/superAdminService';

export const UserManagementPage: React.FC = () => {
  const [data, setData] = useState<LiveSuperAdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchSuperAdminOverviewLive());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform user statistics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const byRole = data?.users.byRole ?? {};

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Platform Users"
        description="Actual database-backed user counts across roles and statuses."
        action={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {error && <Alert type="error">{error}</Alert>}

      {loading ? (
        <LoadingState message="Loading platform user counts..." />
      ) : error ? (
        <Card className="p-6">
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="Unable to Load User Statistics"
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
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 uppercase">Total Users</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{data?.users.total ?? 0}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 uppercase">Active Accounts</p>
              <p className="text-2xl font-bold text-emerald-700 mt-1">{data?.users.activeCount ?? 0}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 uppercase">Inactive Accounts</p>
              <p className="text-2xl font-bold text-slate-700 mt-1">{data?.users.inactiveCount ?? 0}</p>
            </Card>
          </div>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Users by Role</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {Object.entries(byRole).map(([role, count]) => (
                <div key={role} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-xs text-slate-500 font-mono">{role}</p>
                  <p className="text-lg font-bold text-slate-900 mt-0.5">{String(count)}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-6">
            <EmptyState
              icon={<Users className="w-6 h-6" />}
              title="Individual User Directory API Pending"
              description="Mock preview users have been removed. Only real aggregate counts from the database are displayed."
            />
          </Card>
        </>
      )}
    </div>
  );
};
