import React, { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Edit2, Plus, Power } from 'lucide-react';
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
} from '@/components';
import {
  createDeanTpo,
  fetchDeanTpos,
  updateDeanTpo,
  updateDeanTpoStatus,
  type DeanTpoRecord,
} from '@/services/api/deanService';
import { getCachedCurrentUser, getCurrentUserBackend } from '@/services/api/backendService';

export const AdminTposPage: React.FC = () => {
  const cachedUser = getCachedCurrentUser();
  const [roleChecked, setRoleChecked] = useState<boolean>(() => Boolean(cachedUser));
  const [isDean, setIsDean] = useState<boolean>(() => cachedUser?.role === 'dean');
  const [tpos, setTpos] = useState<DeanTpoRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingTpo, setEditingTpo] = useState<DeanTpoRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    phone: '',
    designation: 'Training & Placement Officer',
  });
  const [editForm, setEditForm] = useState({
    fullName: '',
    phone: '',
    designation: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setTpos(await fetchDeanTpos());
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to load TPO accounts.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const verifyAndLoad = async () => {
      if (cachedUser) {
        if (cachedUser.role !== 'dean') {
          if (active) {
            setIsDean(false);
            setRoleChecked(true);
          }
          return;
        }
        if (active) {
          setIsDean(true);
          setRoleChecked(true);
        }
        await load();
        return;
      }

      const user = await getCurrentUserBackend().catch(() => null);
      if (!active) return;
      if (!user || user.role !== 'dean') {
        setIsDean(false);
        setRoleChecked(true);
        return;
      }
      setIsDean(true);
      setRoleChecked(true);
      await load();
    };
    void verifyAndLoad();
    return () => {
      active = false;
    };
  }, [cachedUser, load]);

  if (roleChecked && !isDean) {
    return <Navigate to="/admin" replace />;
  }

  if (!roleChecked) {
    return <LoadingState message="Verifying access..." />;
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await createDeanTpo({
        fullName: form.fullName,
        email: form.email,
        password: form.password,
        phone: form.phone || null,
        designation: form.designation || null,
      });
      setCreateOpen(false);
      setForm({
        fullName: '',
        email: '',
        password: '',
        phone: '',
        designation: 'Training & Placement Officer',
      });
      setFeedback({ type: 'success', message: 'TPO account created for your institute.' });
      await load();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to create TPO account.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (tpo: DeanTpoRecord) => {
    setEditingTpo(tpo);
    setEditForm({
      fullName: tpo.fullName,
      phone: tpo.phone || '',
      designation: tpo.designation || '',
    });
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTpo) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await updateDeanTpo(editingTpo.id, {
        fullName: editForm.fullName.trim(),
        phone: editForm.phone.trim() || null,
        designation: editForm.designation.trim() || null,
      });
      setEditingTpo(null);
      setFeedback({ type: 'success', message: 'TPO account updated successfully.' });
      await load();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update TPO account.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleStatus = async (tpo: DeanTpoRecord) => {
    const next = tpo.accountStatus === 'active' ? 'inactive' : 'active';
    const confirmed = window.confirm(
      next === 'inactive'
        ? `Deactivate TPO ${tpo.fullName}? Their active sessions will be revoked immediately.`
        : `Activate TPO ${tpo.fullName}?`
    );
    if (!confirmed) return;

    setFeedback(null);
    try {
      await updateDeanTpoStatus(tpo.id, next);
      setFeedback({
        type: 'success',
        message: `TPO ${tpo.fullName} is now ${next}.`,
      });
      await load();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update TPO status.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="TPO Management"
        description="Create, edit, and manage Training & Placement Officers for your institute."
        action={
          <Button onClick={() => setCreateOpen(true)} className="flex items-center gap-2">
            <Plus className="w-4 h-4" />
            Add TPO
          </Button>
        }
      />

      {feedback && <Alert type={feedback.type}>{feedback.message}</Alert>}

      <Card className="p-5">
        {loading ? (
          <LoadingState message="Loading TPO accounts..." />
        ) : tpos.length === 0 ? (
          <EmptyState
            title="No TPO accounts yet"
            description="Create the first TPO account for your institute."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Designation</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tpos.map((tpo) => (
                  <tr key={tpo.id}>
                    <td className="py-2.5 pr-4 font-medium">{tpo.fullName}</td>
                    <td className="py-2.5 pr-4">{tpo.email}</td>
                    <td className="py-2.5 pr-4">{tpo.designation || '—'}</td>
                    <td className="py-2.5 pr-4">
                      <Badge variant={tpo.accountStatus === 'active' ? 'emerald' : 'rose'}>
                        {tpo.accountStatus}
                      </Badge>
                    </td>
                    <td className="py-2.5 text-right space-x-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEdit(tpo)}
                        className="inline-flex items-center gap-1"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleStatus(tpo)}
                        className="inline-flex items-center gap-1"
                      >
                        <Power className="w-3.5 h-3.5" />
                        {tpo.accountStatus === 'active' ? 'Deactivate' : 'Activate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Institute TPO"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Full Name"
            required
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
          />
          <Input
            label="Email"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <Input
            label="Initial Strong Password (12+ chars, upper/lower/number/special)"
            type="password"
            required
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <Input
            label="Phone (optional)"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <Input
            label="Designation"
            value={form.designation}
            onChange={(e) => setForm({ ...form, designation: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create TPO'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(editingTpo)}
        onClose={() => setEditingTpo(null)}
        title="Edit Institute TPO"
      >
        <form onSubmit={handleEdit} className="space-y-4">
          <Input
            label="Full Name"
            required
            value={editForm.fullName}
            onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
          />
          <Input
            label="Phone (optional)"
            value={editForm.phone}
            onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
          />
          <Input
            label="Designation"
            value={editForm.designation}
            onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditingTpo(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
