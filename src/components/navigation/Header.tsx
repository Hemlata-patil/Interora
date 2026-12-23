import React from 'react';
import { Menu, Bell, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { UserRole } from '@/types';
import { useNavigate } from 'react-router-dom';

import { mockCompanyNotifications } from '@/features/faculty/mockData';
import { logoutUserBackend } from '@/services/api/backendService';
import { logoutSuperAdminBackend } from '@/services/api/superAdminService';

import { resolveMediaUrl } from '@/utils/mediaUrl';

export interface HeaderProps {
  role: UserRole;
  avatarUrl?: string | null;
  userName?: string;
  onMenuToggle: () => void;
}

const PROFILE_ROUTES: Partial<Record<UserRole, string>> = {
  student: '/student/profile',
  faculty: '/faculty/profile',
  company: '/company/profile',
  admin: '/admin/profile',
  hod: '/hod/profile',
};

export const Header: React.FC<HeaderProps> = ({ role, avatarUrl, userName, onMenuToggle }) => {
  const navigate = useNavigate();
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const handleLogout = async () => {
    if (role === 'super_admin') {
      await logoutSuperAdminBackend();
      navigate('/');
      return;
    }
    await logoutUserBackend();
    navigate('/login');
  };
  
  const unreadCount = role === 'company' 
    ? mockCompanyNotifications.filter(n => !n.read).length
    : 0;

  const handleNotificationClick = () => {
    if (role === 'company') {
      navigate('/company/notifications');
    }
  };

  const profileRoute = PROFILE_ROUTES[role];

  const handleProfileClick = () => {
    if (profileRoute) {
      navigate(profileRoute);
    }
  };

  const initials = userName
    ? userName.trim().split(/\s+/).map((n) => n[0] || '').join('').substring(0, 2).toUpperCase()
    : role.substring(0, 2).toUpperCase();

  const resolvedUrl = resolveMediaUrl(avatarUrl);

  const avatarContent =
    resolvedUrl && !imgError ? (
      <img
        src={resolvedUrl}
        alt={userName || role}
        className="w-full h-full object-cover"
        onError={() => setImgError(true)}
      />
    ) : (
      initials
    );

  const avatarClasses =
    'w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-semibold text-xs border border-indigo-200 overflow-hidden shadow-2xs';

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center space-x-3">
        <button
          onClick={onMenuToggle}
          className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="hidden sm:block text-xs font-semibold uppercase tracking-wider text-slate-400">
          Interora <span className="text-slate-200 mx-1">|</span>{' '}
          {role === 'super_admin' ? 'Super Admin Governance' : `${role} Workspace`}
        </div>
      </div>

      <div className="flex items-center space-x-3">
        <button
          onClick={handleNotificationClick}
          className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg relative"
          aria-label="Notifications"
        >
          <Bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute top-2 right-2 w-2 h-2 bg-indigo-600 rounded-full border-2 border-white box-content" />
          )}
        </button>

        <div className="h-5 w-px bg-slate-200" />

        <div className="flex items-center space-x-2">
          {profileRoute ? (
            <button
              type="button"
              onClick={handleProfileClick}
              aria-label="Open profile"
              title="Open Profile"
              className={`${avatarClasses} cursor-pointer hover:ring-2 hover:ring-indigo-300 transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500`}
            >
              {avatarContent}
            </button>
          ) : (
            <div className={avatarClasses}>{avatarContent}</div>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={handleLogout}
            className="text-slate-500 hover:text-slate-700 cursor-pointer"
          >
            <LogOut className="w-4 h-4 mr-1.5" />
            <span className="hidden sm:inline">Logout</span>
          </Button>
        </div>
      </div>
    </header>
  );
};
