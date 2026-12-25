import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Select,
} from '@/components';
import { Bell, Megaphone, Plus, RefreshCw } from 'lucide-react';
import {
  createTpoAnnouncement,
  fetchTpoAnnouncements,
  fetchTpoNotifications,
  type TpoAnnouncementRecord,
  type TpoNotificationRecord,
} from '@/services/api/tpoService';

export const TpoNotificationsPage: React.FC = () => {
  const [announcements, setAnnouncements] = useState<TpoAnnouncementRecord[]>([]);
  const [items, setItems] = useState<TpoNotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const [composeOpen, setComposeOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    title: '',
    message: '',
    priority: 'medium' as 'low' | 'medium' | 'high' | 'urgent',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [annList, notifList] = await Promise.all([
        fetchTpoAnnouncements(),
        fetchTpoNotifications(),
      ]);
      setAnnouncements(annList);
      setItems(notifList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load announcements.');
      setAnnouncements([]);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await createTpoAnnouncement({
        title: form.title.trim(),
        message: form.message.trim(),
        priority: form.priority,
      });
      setComposeOpen(false);
      setForm({ title: '', message: '', priority: 'medium' });
      setFeedback({
        type: 'success',
        message: `Announcement broadcast to ${res.recipientCount} active student(s) in your institute.`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to send announcement.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-8">
      <PageHeader
        title="Announcements & Notifications"
        description="Broadcast institute-wide placement announcements to active students and view notifications."
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={() => setComposeOpen(true)}>
              <Plus className="w-4 h-4 mr-1.5" /> New Announcement
            </Button>
          </div>
        }
      />

      {feedback && (
        <Alert type={feedback.type} title={feedback.type === 'success' ? 'Sent' : 'Error'}>
          {feedback.message}
        </Alert>
      )}

      {loading ? (
        <Card>
          <LoadingState message="Loading announcements and notifications..." />
        </Card>
      ) : error ? (
        <Alert type="error" title="Unable to Load">
          <div className="space-y-3">
            <p>{error}</p>
            <Button variant="outline" size="sm" onClick={() => void loadAll()}>
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
            </Button>
          </div>
        </Alert>
      ) : (
        <>
          <Card title="Institute Announcements Sent">
            {announcements.length === 0 ? (
              <EmptyState
                icon={<Megaphone className="w-6 h-6" />}
                title="No Announcements Broadcast Yet"
                description="Send an announcement to notify active students across your assigned institute."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {announcements.map((a) => (
                  <div key={a.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">{a.title}</p>
                      <p className="text-slate-600 mt-0.5">{a.message}</p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        {new Date(a.createdAt).toLocaleString()} • {a.recipientCount} recipient(s)
                      </p>
                    </div>
                    <Badge variant="indigo" className="capitalize">
                      {a.priority}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Personal Notifications">
            {items.length === 0 ? (
              <EmptyState
                icon={<Bell className="w-6 h-6" />}
                title="No Notifications Yet"
                description="There are no personal notifications for your account."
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
        </>
      )}

      <Modal
        isOpen={composeOpen}
        onClose={() => !submitting && setComposeOpen(false)}
        title="Broadcast Placement Announcement"
        description="Notifications are dispatched strictly to active students in your assigned institute."
      >
        <form onSubmit={(e) => void handleBroadcast(e)} className="space-y-3 text-xs">
          <Input
            label="Announcement Title"
            required
            value={form.title}
            onChange={(e) => setForm((s) => ({ ...s, title: e.target.value }))}
          />
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Message</label>
            <textarea
              required
              minLength={5}
              rows={4}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              value={form.message}
              onChange={(e) => setForm((s) => ({ ...s, message: e.target.value }))}
            />
          </div>
          <Select
            label="Priority"
            value={form.priority}
            onChange={(e) =>
              setForm((s) => ({
                ...s,
                priority: e.target.value as 'low' | 'medium' | 'high' | 'urgent',
              }))
            }
            options={[
              { value: 'low', label: 'Low' },
              { value: 'medium', label: 'Medium' },
              { value: 'high', label: 'High' },
              { value: 'urgent', label: 'Urgent' },
            ]}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={() => setComposeOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              {submitting ? 'Sending...' : 'Send Announcement'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
