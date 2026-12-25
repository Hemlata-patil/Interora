import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
} from '@/components';
import { Briefcase, Calendar, MapPin, RefreshCw, Search } from 'lucide-react';
import { fetchTpoDrives, type TpoDriveRecord } from '@/services/api/tpoService';

function formatDate(value: string | null): string {
  if (!value) return 'No deadline specified';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString();
}

export const TpoDrivesPage: React.FC = () => {
  const [drives, setDrives] = useState<TpoDriveRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const loadDrives = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchTpoDrives();
      setDrives(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load placement drives.');
      setDrives([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDrives();
  }, [loadDrives]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return drives;
    return drives.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.companyName.toLowerCase().includes(q) ||
        d.industryDomain.toLowerCase().includes(q)
    );
  }, [drives, search]);

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Placement Drives"
        description="Active open internship and placement drives available to students."
        action={
          <Button variant="outline" size="sm" onClick={() => void loadDrives()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      <Alert type="info">
        Drive creation and company approval remain managed by companies and Institute Admin/Dean.
        This view provides read-only visibility and application counts for your institute.
      </Alert>

      <Card>
        <div className="relative mb-4">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <Input
            placeholder="Search drive title, company, or domain..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {loading ? (
          <LoadingState message="Loading active placement drives..." />
        ) : error ? (
          <Alert type="error" title="Unable to Load Placement Drives">
            <div className="space-y-3">
              <p>{error}</p>
              <Button variant="outline" size="sm" onClick={() => void loadDrives()}>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
              </Button>
            </div>
          </Alert>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Briefcase className="w-6 h-6" />}
            title="No Active Placement Drives"
            description="No open placement drives matched your filter."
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
                  <div className="flex items-center gap-2">
                    <Badge variant="emerald" className="capitalize">
                      {drive.status}
                    </Badge>
                    <Badge variant="neutral">
                      {drive.instituteApplicationCount} institute apps
                    </Badge>
                  </div>
                </div>

                <p className="text-xs text-slate-600 line-clamp-2">{drive.description}</p>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {drive.location} ({drive.workMode})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    Deadline: {formatDate(drive.applicationDeadline)}
                  </span>
                  <span>Stipend: {drive.stipend}</span>
                  <span>Eligibility: {drive.eligibility}</span>
                  <span>Vacancies: {drive.vacancies}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
