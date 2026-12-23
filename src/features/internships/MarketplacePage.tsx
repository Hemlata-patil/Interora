import React, { useState, useEffect, useMemo } from 'react';
import { PageHeader, EmptyState, Alert, Button } from '@/components';
import { InternshipCard } from './components/InternshipCard';
import { InternshipSearch } from './components/InternshipSearch';
import { InternshipFilters, type InternshipFilterState } from './components/InternshipFilters';
import { Compass, FileText } from 'lucide-react';
import {
  fetchInternshipPostingsBackend,
  createStudentApplicationBackend,
  fetchStudentApplicationsBackend,
  type InternshipPostingRecord,
  type StudentApplicationRecord,
} from '@/services/api/backendService';

type MarketplaceTab = 'all' | 'applied';

function mapWorkMode(mode?: string): 'Remote' | 'Hybrid' | 'On-site' {
  const m = (mode || '').toLowerCase();
  if (m.includes('hybrid')) return 'Hybrid';
  if (m.includes('on_site') || m.includes('on-site') || m.includes('onsite')) return 'On-site';
  return 'Remote';
}

export const MarketplacePage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MarketplaceTab>('all');
  const [internships, setInternships] = useState<InternshipPostingRecord[]>([]);
  const [applications, setApplications] = useState<StudentApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [alertMsg, setAlertMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [filters, setFilters] = useState<InternshipFilterState>({
    location: 'all',
    workMode: 'all',
    internshipType: 'all',
    duration: 'all',
    stipendOnly: 'all',
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [remoteListings, studentApps] = await Promise.all([
        fetchInternshipPostingsBackend(),
        fetchStudentApplicationsBackend(),
      ]);
      setInternships(remoteListings);
      setApplications(studentApps);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const applicationsByInternshipId = useMemo(() => {
    const map = new Map<string, StudentApplicationRecord>();
    for (const app of applications) {
      if (app.internshipId && !map.has(app.internshipId)) {
        map.set(app.internshipId, app);
      }
    }
    return map;
  }, [applications]);

  const handleApply = async (internshipId: string, coverLetter?: string) => {
    setAlertMsg(null);
    const res = await createStudentApplicationBackend(internshipId, coverLetter);
    if (!res.success) {
      setAlertMsg({ type: 'error', text: res.error || 'Failed to submit application.' });
      return;
    }
    setAlertMsg({ type: 'success', text: 'Application submitted successfully!' });
    try {
      const studentApps = await fetchStudentApplicationsBackend(true);
      setApplications(studentApps);
    } catch {
      await loadData();
    }
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setFilters({
      location: 'all',
      workMode: 'all',
      internshipType: 'all',
      duration: 'all',
      stipendOnly: 'all',
    });
  };

  // Combine open listings with any applied internships that may no longer be in open listings
  const displayPool = useMemo(() => {
    if (activeTab === 'all') {
      return internships;
    }

    const byId = new Map(internships.map((item) => [item.id, item]));
    const appliedList: InternshipPostingRecord[] = [];
    const seen = new Set<string>();

    for (const app of applications) {
      if (!app.internshipId || seen.has(app.internshipId)) continue;
      seen.add(app.internshipId);

      const posting = byId.get(app.internshipId);
      if (posting) {
        appliedList.push(posting);
      } else {
        appliedList.push({
          id: app.internshipId,
          companyId: '',
          companyName: app.companyName || 'Company Partner',
          title: app.internshipTitle || 'Internship Position',
          description: '',
          industryDomain: '',
          location: 'Remote',
          internshipType: 'Full-time',
          duration: '3 Months',
          stipend: 'Stipend Listed',
          eligibility: 'Standard Eligibility',
          skills: [],
          status: app.status,
          createdAt: app.appliedAt,
        });
      }
    }

    return appliedList;
  }, [activeTab, internships, applications]);

  const filteredInternships = useMemo(() => {
    return displayPool.filter((item) => {
      const q = searchQuery.toLowerCase().trim();
      if (q) {
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesCompany = (item.companyName || '').toLowerCase().includes(q);
        const matchesSkills = (item.skills || []).some((s) => s.toLowerCase().includes(q));
        if (!matchesTitle && !matchesCompany && !matchesSkills) return false;
      }

      if (filters.location !== 'all') {
        const loc = (item.location || '').toLowerCase();
        if (!loc.includes(filters.location.toLowerCase())) return false;
      }

      if (filters.workMode !== 'all') {
        const wm = mapWorkMode((item as any).workMode);
        if (wm.toLowerCase() !== filters.workMode.toLowerCase()) return false;
      }

      if (filters.internshipType !== 'all') {
        const t = (item.internshipType || '').toLowerCase();
        if (!t.includes(filters.internshipType.toLowerCase().replace('-', ''))) {
          if (t !== filters.internshipType.toLowerCase()) return false;
        }
      }

      if (filters.duration !== 'all') {
        const dur = (item.duration || '').toLowerCase();
        if (!dur.includes(filters.duration.toLowerCase())) return false;
      }

      if (filters.stipendOnly === 'paid') {
        const st = (item.stipend || '').toLowerCase();
        if (!st || st.includes('unpaid') || st.includes('no stipend') || st.includes('no stipened')) return false;
      }

      return true;
    });
  }, [searchQuery, filters, displayPool]);

  return (
    <div className="space-y-6 pb-24 sm:pb-10">
      <PageHeader
        title="Find Your Internship"
        description="Discover verified internship opportunities, track your applied internships, and apply directly."
        action={
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'all'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>All Internships ({internships.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('applied')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'applied'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>My Applications ({applicationsByInternshipId.size})</span>
            </button>
          </div>
        }
      />

      {alertMsg && (
        <Alert type={alertMsg.type} title={alertMsg.type === 'success' ? 'Success' : 'Notice'}>
          {alertMsg.text}
        </Alert>
      )}

      {/* Controls Bar */}
      <div className="space-y-4">
        <InternshipSearch searchQuery={searchQuery} onSearchChange={setSearchQuery} />
        <InternshipFilters
          filters={filters}
          onFilterChange={setFilters}
          onReset={handleResetFilters}
        />
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
        <span>
          Showing <strong className="text-slate-800 font-semibold">{filteredInternships.length}</strong>{' '}
          {activeTab === 'applied' ? 'applied internships' : 'available opportunities'}
        </span>
      </div>

      {/* Internship Grid */}
      {loading ? (
        <div className="p-12 text-center flex flex-col items-center justify-center space-y-3">
          <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-slate-500 font-medium">
            {activeTab === 'applied' ? 'Loading your applied internships...' : 'Loading available internships...'}
          </span>
        </div>
      ) : filteredInternships.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredInternships.map((internship) => {
            const appRecord = applicationsByInternshipId.get(internship.id);
            return (
              <InternshipCard
                key={internship.id}
                internship={{
                  id: internship.id,
                  title: internship.title,
                  companyName: internship.companyName || 'Company Partner',
                  location: internship.location,
                  workMode: mapWorkMode((internship as any).workMode),
                  internshipType: internship.internshipType === 'Part-time' ? 'Part-time' : 'Full-time',
                  duration: internship.duration,
                  stipend: internship.stipend,
                  postedDate: new Date(internship.createdAt).toISOString().slice(0, 10),
                  deadline: internship.applicationDeadline ? internship.applicationDeadline.slice(0, 10) : 'Open',
                  skills: internship.skills || [],
                  description: internship.description,
                  responsibilities: [internship.description],
                  requirements: [internship.eligibility || 'Standard Eligibility'],
                  learningOutcomes: ['Practical Industry Knowledge'],
                  status: 'Open',
                }}
                hasApplied={Boolean(appRecord)}
                applicationStatus={appRecord?.status}
                appliedDate={appRecord?.appliedAt ? new Date(appRecord.appliedAt).toISOString().slice(0, 10) : undefined}
                onApply={() => handleApply(internship.id, 'Interested in this role')}
              />
            );
          })}
        </div>
      ) : activeTab === 'applied' && applicationsByInternshipId.size === 0 ? (
        <EmptyState
          icon={<FileText className="w-6 h-6 text-slate-400" />}
          title="No Applications Yet"
          description="You haven't applied to any internships yet. Switch to All Internships to explore open roles and apply."
          action={
            <Button variant="primary" size="sm" onClick={() => setActiveTab('all')}>
              Browse All Internships
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={<Compass className="w-6 h-6 text-slate-400" />}
          title="No Internships Found"
          description="No internships match your search or filter criteria."
          action={
            <button
              onClick={handleResetFilters}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer"
            >
              Reset Search & Filters
            </button>
          }
        />
      )}
    </div>
  );
};
