import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, LoadingState, PageHeader } from '@/components';
import {
  fetchSuperAdminOverviewLive,
  type LiveSuperAdminOverviewData,
} from '@/services/api/superAdminService';

export const SuperAdminAuditLogsPage: React.FC = () => {
  const [data, setData] = useState<LiveSuperAdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchSuperAdminOverviewLive());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load persisted audit logs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const events = data?.audit.recentEvents ?? [];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Audit Logs"
        description="Persisted platform security and administrative audit events."
        action={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {error && <Alert type="error">{error}</Alert>}

      <Card className="p-5">
        {loading ? (
          <LoadingState message="Loading audit activity..." />
        ) : error ? (
          <EmptyState
            icon={<ShieldCheck className="w-6 h-6" />}
            title="Unable to Load Audit Logs"
            description="Check backend connectivity and try again."
            action={
              <Button variant="outline" size="sm" onClick={() => void load()}>
                Retry
              </Button>
            }
          />
        ) : events.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="w-6 h-6" />}
            title="No audit activity recorded yet."
            description="Security and administrative events will appear here once recorded."
          />
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 pb-2 border-b border-slate-100">
              <span>Showing latest {events.length} persisted event(s)</span>
              <span>Events in last 24h: {data?.audit.eventsLast24h ?? 0}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2 pr-4">Actor Role</th>
                    <th className="py-2 pr-4">Target</th>
                    <th className="py-2">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {events.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs font-medium text-slate-900">
                        {ev.action}
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge variant="neutral">{ev.actorRole || 'system'}</Badge>
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-700">{ev.entityType}</td>
                      <td className="py-2.5 text-xs text-slate-500">
                        {new Date(ev.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};
