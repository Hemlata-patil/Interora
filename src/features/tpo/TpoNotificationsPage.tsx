import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
} from '@/components';
import { Bell, RefreshCw } from 'lucide-react';
import { fetchTpoNotifications, type TpoNotificationRecord } from '@/services/api/tpoService';

export const TpoNotificationsPage: React.FC = () => {
  const [items, setItems] = useState<TpoNotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchTpoNotifications();
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications.');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-8">
      <PageHeader
        title="Announcements & Notifications"
        description="Notifications associated with your authenticated TPO account."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadNotifications()}
            disabled={loading}
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      <Alert type="info">
        Dedicated institute-wide announcement broadcasting is not yet implemented in the backend.
        Your personal account notifications from <code className="font-mono">/api/notifications</code>{' '}
        are displayed below.
      </Alert>

      <Card>
        {loading ? (
          <LoadingState message="Loading notifications..." />
        ) : error ? (
          <Alert type="error" title="Unable to Load Notifications">
            <div className="space-y-3">
              <p>{error}</p>
              <Button variant="outline" size="sm" onClick={() => void loadNotifications()}>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
              </Button>
            </div>
          </Alert>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Bell className="w-6 h-6" />}
            title="No Notifications Yet"
            description="There are no placement notifications for your account."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((n) => (
              <div key={n.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{n.title}</p>
                  <p className="text-slate-600 mt-0.5">{n.message}</p>
                  {n.createdAt && (
                    <p className="text-[11px] text-slate-400 mt-1">
                      {new Date(n.createdAt).toLocaleString()}
                    </p>
                  )}
                </div>
                {n.priority && <Badge variant="neutral">{n.priority}</Badge>}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
