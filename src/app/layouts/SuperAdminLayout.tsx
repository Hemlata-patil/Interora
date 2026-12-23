import React, { useEffect, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { Sidebar } from '@/components/navigation/Sidebar';
import { Header } from '@/components/navigation/Header';
import {
  getSuperAdminMeBackend,
  isSuperAdminPreviewEnabled,
  type SuperAdminProfile,
} from '@/services/api/superAdminService';
import { AlertCircle, AlertTriangle, Home, RotateCw } from 'lucide-react';
import { Badge, Button } from '@/components';
import { getFriendlyErrorMessage } from '@/utils/friendlyError';

export interface SuperAdminLayoutProps {
  children?: React.ReactNode;
}

const DEV_PREVIEW_DISPLAY_PROFILE: SuperAdminProfile = {
  id: 'dev-preview-only',
  email: 'dev-preview@interora.local',
  fullName: 'Super Admin (Dev Preview)',
  role: 'super_admin',
  accountStatus: 'preview',
};

/**
 * Isolated protected layout for /super-admin/*.
 * Verifies session strictly against GET /api/super-admin/auth/me without
 * reading or modifying regular portal sessionStorage ('interora_auth_user_cache').
 *
 * Development-only preview access is permitted ONLY when:
 *   import.meta.env.DEV === true && import.meta.env.VITE_SUPER_ADMIN_PREVIEW === 'true'
 */
export const SuperAdminLayout: React.FC<SuperAdminLayoutProps> = ({ children }) => {
  const navigate = useNavigate();
  const previewMode = import.meta.env.DEV === true && isSuperAdminPreviewEnabled();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profile, setProfile] = useState<SuperAdminProfile | null>(
    previewMode ? DEV_PREVIEW_DISPLAY_PROFILE : null
  );
  const [loading, setLoading] = useState(!previewMode);
  const [sessionError, setSessionError] = useState<string | null>(null);

  useEffect(() => {
    if (previewMode) {
      return;
    }

    let isMounted = true;

    const verifySuperAdminSession = async () => {
      setSessionError(null);
      try {
        const user = await getSuperAdminMeBackend();
        if (!isMounted) return;

        if (!user || user.role !== 'super_admin') {
          navigate('/', { replace: true });
          return;
        }

        setProfile(user);
        setLoading(false);
      } catch (err: any) {
        if (!isMounted) return;
        setSessionError(getFriendlyErrorMessage(err, { context: 'auth' }));
        setLoading(false);
      }
    };

    verifySuperAdminSession();

    return () => {
      isMounted = false;
    };
  }, [navigate, previewMode]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-slate-500 font-medium tracking-wide">
            Verifying Super Admin session...
          </span>
        </div>
      </div>
    );
  }

  if (sessionError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl p-6 border border-slate-200 shadow-sm text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Super Admin Session Verification Failed
            </h3>
            <p className="text-xs text-slate-500 mt-1">{sessionError}</p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
              <RotateCw className="w-3.5 h-3.5 mr-1.5" /> Retry
            </Button>
            <Button variant="primary" size="sm" onClick={() => navigate('/', { replace: true })}>
              <Home className="w-3.5 h-3.5 mr-1.5" /> Return Home
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      <Sidebar
        role="super_admin"
        userName={profile?.fullName || 'Super Admin'}
        userEmail={profile?.email || 'superadmin@interora.local'}
        avatarUrl={profile?.avatarUrl || null}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        <Header
          role="super_admin"
          avatarUrl={profile?.avatarUrl || null}
          userName={profile?.fullName || 'Super Admin'}
          onMenuToggle={() => setSidebarOpen(!sidebarOpen)}
        />
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-5">
          {previewMode && (
            <div className="p-3.5 sm:p-4 bg-amber-50 border border-amber-300 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-900 shadow-2xs">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold uppercase tracking-wider text-amber-800">
                    DEVELOPMENT PREVIEW
                  </span>
                  <p className="text-amber-800/90 mt-0.5">
                    Local UI preview mode (<code className="font-mono">VITE_SUPER_ADMIN_PREVIEW=true</code>).
                    No authentication token is stored, and all create/edit/status actions update local
                    browser state only without persisting to any database.
                  </p>
                </div>
              </div>
              <Badge variant="amber" className="shrink-0 font-semibold">
                Dev Only — Not Persisted
              </Badge>
            </div>
          )}
          {children || <Outlet />}
        </main>
      </div>
    </div>
  );
};
