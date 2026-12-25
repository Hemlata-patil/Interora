import React, { useEffect, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { Sidebar } from '@/components/navigation/Sidebar';
import { Header } from '@/components/navigation/Header';
import {
  getSuperAdminMeBackend,
  type SuperAdminProfile,
} from '@/services/api/superAdminService';
import { AlertCircle, Home, RotateCw } from 'lucide-react';
import { Button } from '@/components';
import { getFriendlyErrorMessage } from '@/utils/friendlyError';

export interface SuperAdminLayoutProps {
  children?: React.ReactNode;
}

/**
 * Isolated protected layout for /super-admin/*.
 * Verifies session strictly against GET /api/super-admin/auth/me without
 * reading or modifying regular portal sessionStorage ('interora_auth_user_cache').
 */
export const SuperAdminLayout: React.FC<SuperAdminLayoutProps> = ({ children }) => {
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profile, setProfile] = useState<SuperAdminProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);

  useEffect(() => {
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
  }, [navigate]);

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
        userEmail={profile?.email || ''}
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
          {children || <Outlet />}
        </main>
      </div>
    </div>
  );
};
