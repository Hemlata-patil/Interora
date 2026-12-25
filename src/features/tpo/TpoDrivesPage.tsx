import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
import {
  Briefcase,
  Calendar,
  Edit2,
  MapPin,
  Plus,
  Power,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import {
  createTpoDrive,
  fetchTpoCompanies,
  fetchTpoDrives,
  updateTpoDrive,
  updateTpoDriveStatus,
  type TpoCompanyOption,
  type TpoDriveRecord,
} from '@/services/api/tpoService';

function formatDate(value: string | null): string {
  if (!value) return 'No deadline specified';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString();
}

function getStatusVariant(status: string): 'emerald' | 'amber' | 'neutral' | 'rose' {
  switch (status) {
    case 'open':
      return 'emerald';
    case 'draft':
      return 'amber';
    case 'closed':
      return 'rose';
    default:
      return 'neutral';
  }
}

const EMPTY_FORM = {
  companyId: '',
  title: '',
  description: '',
  industryDomain: 'Software & Cloud Services',
  location: 'Remote / On-site',
  workMode: 'hybrid' as 'on_site' | 'remote' | 'hybrid',
  internshipType: 'full_time' as 'full_time' | 'part_time',
  duration: 'Full-Time / Drive',
  stipend: '',
  eligibility: '',
  vacancies: '1',
  skills: '',
  applicationDeadline: '',
  status: 'draft' as 'draft' | 'open',
};

export const TpoDrivesPage: React.FC = () => {
  const [drives, setDrives] = useState<TpoDriveRecord[]>([]);
  const [companies, setCompanies] = useState<TpoCompanyOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingDrive, setEditingDrive] = useState<TpoDriveRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [driveList, companyList] = await Promise.all([
        fetchTpoDrives(),
        fetchTpoCompanies(),
      ]);
      setDrives(driveList);
      setCompanies(companyList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load placement drives.');
      setDrives([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drives.filter((d) => {
      const matchesStatus = statusFilter === 'all' || d.status === statusFilter;
      const matchesQuery =
        !q ||
        d.title.toLowerCase().includes(q) ||
        d.companyName.toLowerCase().includes(q) ||
        d.industryDomain.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [drives, search, statusFilter]);

  const openCreateModal = () => {
    setEditingDrive(null);
    setForm({ ...EMPTY_FORM, companyId: companies[0]?.id || '' });
    setFeedback(null);
    setFormOpen(true);
  };

  const openEditModal = (drive: TpoDriveRecord) => {
    setEditingDrive(drive);
    setForm({
      companyId: drive.companyId,
      title: drive.title,
      description: drive.description,
      industryDomain: drive.industryDomain,
      location: drive.location,
      workMode: drive.workMode,
      internshipType: drive.internshipType,
      duration: drive.duration,
      stipend: drive.stipend,
      eligibility: drive.eligibility,
      vacancies: String(drive.vacancies),
      skills: drive.skills.join(', '),
      applicationDeadline: drive.applicationDeadline
        ? drive.applicationDeadline.slice(0, 10)
        : '',
      status: drive.status === 'open' ? 'open' : 'draft',
    });
    setFeedback(null);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const parsedSkills = form.skills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const deadlineIso = form.applicationDeadline
      ? new Date(`${form.applicationDeadline}T23:59:59.000Z`).toISOString()
      : null;

    try {
      if (editingDrive) {
        await updateTpoDrive(editingDrive.id, {
          title: form.title.trim(),
          description: form.description.trim(),
          industryDomain: form.industryDomain.trim(),
          location: form.location.trim(),
          workMode: form.workMode,
          internshipType: form.internshipType,
          duration: form.duration.trim(),
          stipend: form.stipend.trim(),
          eligibility: form.eligibility.trim() || 'All Eligible',
          vacancies: Math.max(1, Number(form.vacancies) || 1),
          skills: parsedSkills,
          applicationDeadline: deadlineIso,
        });
        setFeedback({ type: 'success', message: `Updated placement drive "${form.title.trim()}".` });
      } else {
        await createTpoDrive({
          companyId: form.companyId,
          title: form.title.trim(),
          description: form.description.trim(),
          industryDomain: form.industryDomain.trim(),
          location: form.location.trim(),
          workMode: form.workMode,
          internshipType: form.internshipType,
          duration: form.duration.trim(),
          stipend: form.stipend.trim(),
          eligibility: form.eligibility.trim() || 'All Eligible',
          vacancies: Math.max(1, Number(form.vacancies) || 1),
          skills: parsedSkills,
          applicationDeadline: deadlineIso,
          status: form.status,
        });
        setFeedback({ type: 'success', message: `Created placement drive "${form.title.trim()}".` });
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save placement drive.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (
    drive: TpoDriveRecord,
    nextStatus: 'open' | 'closed' | 'archived'
  ) => {
    setFeedback(null);
    try {
      await updateTpoDriveStatus(drive.id, nextStatus);
      setFeedback({
        type: 'success',
        message: `Drive "${drive.title}" status updated to ${nextStatus}.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update drive status.',
      });
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Placement Drives"
        description="Create, edit, publish, and close placement drives with real institute application counts."
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={openCreateModal}
              disabled={companies.length === 0}
            >
              <Plus className="w-4 h-4 mr-1.5" /> New Drive
            </Button>
          </div>
        }
      />

      {feedback && (
        <Alert type={feedback.type} title={feedback.type === 'success' ? 'Success' : 'Error'}>
          {feedback.message}
        </Alert>
      )}

      {!loading && companies.length === 0 && (
        <Alert type="warning" title="No Approved Companies">
          At least one approved company is required before creating a new placement drive.
        </Alert>
      )}

      <Card>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              placeholder="Search drive title, company, or domain..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Statuses' },
              { value: 'open', label: 'Open / Published' },
              { value: 'draft', label: 'Draft' },
              { value: 'closed', label: 'Closed' },
              { value: 'archived', label: 'Archived' },
            ]}
          />
        </div>

        {loading ? (
          <LoadingState message="Loading placement drives..." />
        ) : error ? (
          <Alert type="error" title="Unable to Load Placement Drives">
            <div className="space-y-3">
              <p>{error}</p>
              <Button variant="outline" size="sm" onClick={() => void loadData()}>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
              </Button>
            </div>
          </Alert>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Briefcase className="w-6 h-6" />}
            title="No Placement Drives Found"
            description="Create a new placement drive or adjust your current filter."
          />
        ) : (
          <div className="space-y-4">
            {filtered.map((drive) => (
              <div
                key={drive.id}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{drive.title}</h3>
                    <p className="text-xs text-indigo-700 font-semibold">{drive.companyName}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={getStatusVariant(drive.status)} className="capitalize">
                      {drive.status}
                    </Badge>
                    <Link to={`/tpo/applications?driveId=${drive.id}`}>
                      <Badge variant="neutral" className="cursor-pointer hover:bg-slate-200">
                        <Users className="w-3 h-3 mr-1 inline" />
                        {drive.instituteApplicationCount} institute apps
                      </Badge>
                    </Link>
                  </div>
                </div>

                <p className="text-xs text-slate-600 line-clamp-2">{drive.description}</p>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {drive.location} ({drive.workMode.replace('_', '-')})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    Deadline: {formatDate(drive.applicationDeadline)}
                  </span>
                  <span>Package/Stipend: {drive.stipend}</span>
                  <span>Eligibility: {drive.eligibility}</span>
                  <span>Vacancies: {drive.vacancies}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                  <Button variant="outline" size="sm" onClick={() => openEditModal(drive)}>
                    <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit
                  </Button>
                  {drive.status === 'draft' || drive.status === 'closed' ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void handleStatusChange(drive, 'open')}
                    >
                      <Power className="w-3.5 h-3.5 mr-1" /> Publish Drive
                    </Button>
                  ) : null}
                  {drive.status === 'open' ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleStatusChange(drive, 'closed')}
                    >
                      <Power className="w-3.5 h-3.5 mr-1" /> Close Drive
                    </Button>
                  ) : null}
                  <Link to={`/tpo/applications?driveId=${drive.id}`}>
                    <Button variant="ghost" size="sm">
                      View Applications
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        isOpen={formOpen}
        onClose={() => !submitting && setFormOpen(false)}
        title={editingDrive ? 'Edit Placement Drive' : 'Create Placement Drive'}
        description="Structured eligibility (CGPA, departments, batches, backlogs) can be specified in the Eligibility field."
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
          {!editingDrive && (
            <Select
              label="Company"
              value={form.companyId}
              onChange={(e) => setForm((s) => ({ ...s, companyId: e.target.value }))}
              options={companies.map((c) => ({
                value: c.id,
                label: `${c.companyName} (${c.industryDomain})`,
              }))}
            />
          )}
          <Input
            label="Job Title / Role"
            required
            value={form.title}
            onChange={(e) => setForm((s) => ({ ...s, title: e.target.value }))}
          />
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Job Description
            </label>
            <textarea
              required
              rows={3}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              value={form.description}
              onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Industry Domain"
              required
              value={form.industryDomain}
              onChange={(e) => setForm((s) => ({ ...s, industryDomain: e.target.value }))}
            />
            <Input
              label="Package / Stipend"
              required
              placeholder="e.g. 8 LPA or ₹25,000/month"
              value={form.stipend}
              onChange={(e) => setForm((s) => ({ ...s, stipend: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Location"
              required
              value={form.location}
              onChange={(e) => setForm((s) => ({ ...s, location: e.target.value }))}
            />
            <Input
              label="Vacancies"
              type="number"
              min={1}
              required
              value={form.vacancies}
              onChange={(e) => setForm((s) => ({ ...s, vacancies: e.target.value }))}
            />
            <Input
              label="Deadline"
              type="date"
              value={form.applicationDeadline}
              onChange={(e) => setForm((s) => ({ ...s, applicationDeadline: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Work Mode"
              value={form.workMode}
              onChange={(e) =>
                setForm((s) => ({ ...s, workMode: e.target.value as 'on_site' | 'remote' | 'hybrid' }))
              }
              options={[
                { value: 'hybrid', label: 'Hybrid' },
                { value: 'remote', label: 'Remote' },
                { value: 'on_site', label: 'On-site' },
              ]}
            />
            <Input
              label="Duration"
              value={form.duration}
              onChange={(e) => setForm((s) => ({ ...s, duration: e.target.value }))}
            />
          </div>
          <Input
            label="Eligibility Criteria (CGPA, Depts, Batches, Backlogs)"
            placeholder="e.g. Min 7.0 CGPA, CSE/IT/ECE, 2026 batch, 0 active backlogs"
            value={form.eligibility}
            onChange={(e) => setForm((s) => ({ ...s, eligibility: e.target.value }))}
          />
          <Input
            label="Required Skills (comma-separated)"
            placeholder="React, Node.js, SQL"
            value={form.skills}
            onChange={(e) => setForm((s) => ({ ...s, skills: e.target.value }))}
          />
          {!editingDrive && (
            <Select
              label="Initial Status"
              value={form.status}
              onChange={(e) => setForm((s) => ({ ...s, status: e.target.value as 'draft' | 'open' }))}
              options={[
                { value: 'draft', label: 'Save as Draft' },
                { value: 'open', label: 'Publish Immediately' },
              ]}
            />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={() => setFormOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              {submitting ? 'Saving...' : editingDrive ? 'Save Changes' : 'Create Drive'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
