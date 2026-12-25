import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  LoadingState,
  PageHeader,
} from '@/components';
import { Building2, RefreshCw, User } from 'lucide-react';
import { fetchTpoProfile, type TpoProfileData } from '@/services/api/tpoService';

export const TpoProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<TpoProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTpoProfile();
      setProfile(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load TPO profile.');
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-8">
      <PageHeader
        title="TPO Profile"
        description="Your authenticated Training & Placement Officer account and assigned institute."
        action={
          <Button variant="outline" size="sm" onClick={() => void loadProfile()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {loading ? (
        <Card>
          <LoadingState message="Loading TPO profile..." />
        </Card>
      ) : error ? (
        <Alert type="error" title="Unable to Load Profile">
          <div className="space-y-3">
            <p>{error}</p>
            <Button variant="outline" size="sm" onClick={() => void loadProfile()}>
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
            </Button>
          </div>
        </Alert>
      ) : profile ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card title="Account Details">
            <div className="space-y-3 text-xs">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-slate-900 text-sm">{profile.fullName}</p>
                  <p className="text-slate-500">{profile.email}</p>
                </div>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Role</span>
                <Badge variant="indigo">TPO</Badge>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Account Status</span>
                <Badge variant={profile.accountStatus === 'active' ? 'emerald' : 'neutral'}>
                  {profile.accountStatus}
                </Badge>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Designation</span>
                <span className="font-medium text-slate-800">{profile.designation || '—'}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Phone</span>
                <span className="font-medium text-slate-800">{profile.phone || '—'}</span>
              </div>
            </div>
          </Card>

          <Card title="Assigned Institute">
            {profile.institute ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                  <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-900 text-sm">{profile.institute.name}</p>
                    <p className="font-mono text-slate-500">{profile.institute.code}</p>
                  </div>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Status</span>
                  <Badge variant={profile.institute.status === 'active' ? 'emerald' : 'neutral'}>
                    {profile.institute.status}
                  </Badge>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Location</span>
                  <span className="font-medium text-slate-800">
                    {[profile.institute.city, profile.institute.state].filter(Boolean).join(', ') ||
                      '—'}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Domain</span>
                  <span className="font-medium text-slate-800">
                    {profile.institute.domain || '—'}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">No institute assigned.</p>
            )}
          </Card>
        </div>
      ) : null}
    </div>
  );
};
