import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  PageHeader,
  StatCard,
  Card,
  Badge,
  Button,
  Alert,
  LoadingState,
  EmptyState,
} from '@/components';
import {
  Building2,
  GraduationCap,
  Briefcase,
  Users,
  ShieldCheck,
  FileText,
  Settings,
  BarChart3,
  ArrowRight,
  Lock,
  RefreshCw,
  LogOut,
  ClipboardList,
} from 'lucide-react';
import { ApiClientError } from '@/services/api/apiClient';
import {
  fetchSuperAdminAuditLogsPreview,
  fetchSuperAdminOverviewLive,
  fetchSuperAdminOverviewPreview,
  isSuperAdminPreviewEnabled,
  type LiveSuperAdminOverviewData,
} from '@/services/api/superAdminService';
import type {
  PreviewAuditLogEntry,
  SuperAdminOverviewMetrics,
} from '@/features/superAdmin/previewData';
import { PreviewModeBanner } from './components/PreviewModeBanner';

type LiveLoadStatus = 'idle' | 'loading' | 'ready' | 'error' | 'auth_expired';

export const SuperAdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  const previewMode = import.meta.env.DEV === true && isSuperAdminPreviewEnabled();

  // Strictly separated preview state (used ONLY when dev preview mode is enabled)
  const [previewMetrics, setPreviewMetrics] = useState<SuperAdminOverviewMetrics | null>(null);
  const [previewLogs, setPreviewLogs] = useState<PreviewAuditLogEntry[]>([]);

  // Live overview state (Stage 2B) — zero fallback to preview data
  const [liveStatus, setLiveStatus] = useState<LiveLoadStatus>(previewMode ? 'idle' : 'loading');
  const [liveOverview, setLiveOverview] = useState<LiveSuperAdminOverviewData | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const handleRetryLive = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;

    if (previewMode) {
      const loadPreview = async () => {
        const [overviewRes, logsRes] = await Promise.all([
          fetchSuperAdminOverviewPreview(),
          fetchSuperAdminAuditLogsPreview(),
        ]);
        if (!active) return;
        setPreviewMetrics(overviewRes.data);
        setPreviewLogs(logsRes.data.slice(0, 4));
      };
      void loadPreview();
      return () => {
        active = false;
      };
    }

    const loadLive = async () => {
      setLiveStatus('loading');
      setLiveError(null);
      setLiveOverview(null);

      try {
        const data = await fetchSuperAdminOverviewLive();
        if (!active) return;
        setLiveOverview(data);
        setLiveStatus('ready');
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
          setLiveStatus('auth_expired');
          setLiveError(
            err.message || 'Your Super Admin session has expired or is no longer authorized.'
          );
          return;
        }
        setLiveStatus('error');
        setLiveError(
          err instanceof Error
            ? err.message
            : 'Unable to load live platform overview from the backend.'
        );
      }
    };

    void loadLive();
    return () => {
      active = false;
    };
  }, [previewMode, reloadNonce]);

  const quickModules = [
    {
      title: 'Institute Management',
      description: 'Create, edit, activate, and deactivate education group institutes.',
      to: '/super-admin/institutes',
      icon: Building2,
      badge: 'Stage 3',
    },
    {
      title: 'TPO Management',
      description: 'Provision TPO accounts, assign institutes, and track legacy admin aliases.',
      to: '/super-admin/tpos',
      icon: GraduationCap,
      badge: 'Stage 4',
    },
    {
      title: 'Global Companies',
      description: 'View platform-wide company records and verification readiness.',
      to: '/super-admin/companies',
      icon: Briefcase,
      badge: 'Stage 6',
    },
    {
      title: 'Platform Users',
      description: 'Inspect user accounts across roles without exposing credentials.',
      to: '/super-admin/users',
      icon: Users,
      badge: 'Stage 7',
    },
    {
      title: 'Audit Logs',
      description: 'Review security boundary events, CLI actions, and authentication logs.',
      to: '/super-admin/audit-logs',
      icon: FileText,
      badge: 'Stage 5',
    },
    {
      title: 'Reports & Analytics',
      description: 'Compare institute readiness and placement reporting baselines.',
      to: '/super-admin/reports',
      icon: BarChart3,
      badge: 'Stage 7',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Group Overview Dashboard"
        description={
          previewMode
            ? 'Central Super Admin control plane for multi-institute governance, TPO provisioning, and platform telemetry.'
            : 'Live read-only Super Admin platform metrics backed by GET /api/super-admin/overview.'
        }
        action={
          <div className="flex items-center gap-2">
            {previewMode ? (
              <Badge variant="indigo">Stage 2A Preview Shell</Badge>
            ) : (
              <>
                <Badge variant="emerald">Live Overview API (Stage 2B)</Badge>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRetryLive}
                  disabled={liveStatus === 'loading'}
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 mr-1.5 ${liveStatus === 'loading' ? 'animate-spin' : ''}`}
                  />
                  Refresh
                </Button>
              </>
            )}
          </div>
        }
      />

      {previewMode ? (
        <>
          <PreviewModeBanner
            futureEndpoint="GET /api/super-admin/overview"
            note="Development preview mode is active; live /api/super-admin/overview calls are bypassed."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Institutes (Preview)"
              value={previewMetrics?.totalInstitutes ?? '—'}
              description={`${previewMetrics?.activeInstitutes ?? 0} active`}
              icon={Building2}
            />
            <StatCard
              title="TPO & Admin Accounts"
              value={previewMetrics?.totalTpos ?? '—'}
              description={`${previewMetrics?.legacyAdminAliases ?? 0} legacy admin aliases`}
              icon={GraduationCap}
            />
            <StatCard
              title="Global Companies"
              value={previewMetrics?.totalCompanies ?? '—'}
              description="Preview company registry"
              icon={Briefcase}
            />
            <StatCard
              title="Platform Users"
              value={previewMetrics?.totalUsers ?? '—'}
              description={`${previewMetrics?.recentAuditCount24h ?? 0} audit events (preview)`}
              icon={Users}
            />
          </div>
        </>
      ) : (
        <>
          {liveStatus === 'loading' && (
            <Card>
              <LoadingState message="Loading live Super Admin platform overview..." />
            </Card>
          )}

          {liveStatus === 'auth_expired' && (
            <Alert type="warning" title="Super Admin Session Expired or Unauthorized">
              <div className="space-y-3">
                <p>
                  {liveError ||
                    'Your Super Admin session is invalid or has expired. Please authenticate again via the hidden logo trigger on the home portal.'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={() => navigate('/')}>
                    <LogOut className="w-3.5 h-3.5 mr-1.5" />
                    Return to Home Portal
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleRetryLive}>
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                    Retry Verification
                  </Button>
                </div>
              </div>
            </Alert>
          )}

          {liveStatus === 'error' && (
            <Alert type="error" title="Unable to Load Live Platform Overview">
              <div className="space-y-3">
                <p>{liveError || 'An error occurred while loading live metrics.'}</p>
                <div>
                  <Button variant="outline" size="sm" onClick={handleRetryLive}>
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                    Retry
                  </Button>
                </div>
              </div>
            </Alert>
          )}

          {liveStatus === 'ready' && liveOverview && (
            <>
              {liveOverview.isEmpty && (
                <EmptyState
                  title="No Platform Records Yet"
                  description="The database currently reports 0 institutes, 0 users, 0 companies, 0 internship postings, and 0 student applications."
                />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                  title="Institutes"
                  value={liveOverview.institutes.total}
                  description={`${liveOverview.institutes.activeCount} active • ${liveOverview.institutes.inactiveCount} inactive`}
                  icon={Building2}
                />
                <StatCard
                  title="Registered Users"
                  value={liveOverview.users.total}
                  description={`${liveOverview.users.activeCount} active • ${liveOverview.users.inactiveCount} inactive • ${liveOverview.users.pendingCount} pending`}
                  icon={Users}
                />
                <StatCard
                  title="Global Companies"
                  value={liveOverview.companies.total}
                  description={`${liveOverview.companies.byApprovalStatus.approved} approved • ${liveOverview.companies.byApprovalStatus.pending} pending • ${liveOverview.companies.byApprovalStatus.rejected} rejected`}
                  icon={Briefcase}
                />
                <StatCard
                  title="Postings & Applications"
                  value={liveOverview.postings.total}
                  description={`${liveOverview.postings.byStatus.open} open postings • ${liveOverview.applications.total} applications`}
                  icon={ClipboardList}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card
                  title="Users by Role (Live)"
                  subtitle={`TPO & legacy admin aliases combined: ${liveOverview.users.tpoAndAdminCount}`}
                >
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    {(
                      Object.entries(liveOverview.users.byRole) as Array<[string, number]>
                    ).map(([roleKey, count]) => (
                      <div
                        key={roleKey}
                        className="p-3 bg-slate-50 border border-slate-200 rounded-lg"
                      >
                        <p className="text-[11px] font-mono text-slate-500 uppercase">{roleKey}</p>
                        <p className="text-lg font-bold text-slate-900 mt-0.5">{count}</p>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card
                  title="Account Status & Postings Breakdown (Live)"
                  subtitle={`Audit events in last 24h: ${liveOverview.audit.eventsLast24h}`}
                >
                  <div className="grid grid-cols-2 gap-4 text-xs">
                    <div className="space-y-2">
                      <p className="font-semibold text-slate-700 uppercase tracking-wider text-[11px]">
                        Account Status
                      </p>
                      <div className="space-y-1.5">
                        {(
                          Object.entries(liveOverview.users.byAccountStatus) as Array<
                            [string, number]
                          >
                        ).map(([statusKey, count]) => (
                          <div
                            key={statusKey}
                            className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0"
                          >
                            <span className="capitalize text-slate-600">{statusKey}</span>
                            <span className="font-semibold text-slate-900">{count}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="font-semibold text-slate-700 uppercase tracking-wider text-[11px]">
                        Internship Postings
                      </p>
                      <div className="space-y-1.5">
                        {(
                          Object.entries(liveOverview.postings.byStatus) as Array<[string, number]>
                        ).map(([statusKey, count]) => (
                          <div
                            key={statusKey}
                            className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0"
                          >
                            <span className="capitalize text-slate-600">{statusKey}</span>
                            <span className="font-semibold text-slate-900">{count}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </Card>
              </div>
            </>
          )}
        </>
      )}

      <Alert type="warning" title="Role Separation & Legacy Admin Compatibility">
        Legacy <code className="font-mono font-semibold">admin</code> accounts remain institute-level
        TPO aliases logging in via the regular <code className="font-mono">/login</code> page. They
        never gain <code className="font-mono">super_admin</code> privileges automatically.
      </Alert>

      <Card title="Governance Modules" subtitle="Stage 2 Frontend Console">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
          {quickModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <div
                key={mod.to}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between space-y-3 hover:border-indigo-200 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
                      <Icon className="w-4 h-4" />
                    </div>
                    <Badge variant="neutral">{mod.badge}</Badge>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{mod.title}</h3>
                  <p className="text-xs text-slate-500 leading-relaxed">{mod.description}</p>
                </div>
                <Link to={mod.to}>
                  <Button variant="outline" size="sm" className="w-full justify-between text-xs">
                    <span>Open Module</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {previewMode ? (
          <Card
            title="Recent Auth & Governance Events (Preview)"
            action={
              <Link
                to="/super-admin/audit-logs"
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                View All
              </Link>
            }
          >
            <div className="divide-y divide-slate-100">
              {previewLogs.map((log) => (
                <div key={log.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-slate-800 truncate">{log.action}</p>
                    <p className="text-slate-500 mt-0.5">
                      Actor: {log.actorRole || 'anonymous'} • Entity: {log.entityType}
                      {log.entityId ? '' : ' (nullable entityId)'}
                    </p>
                  </div>
                  <Badge
                    variant={
                      log.action.includes('FAILED') || log.action.includes('BLOCKED')
                        ? 'rose'
                        : 'emerald'
                    }
                  >
                    {log.actorRole || 'auth'}
                  </Badge>
                </div>
              ))}
            </div>
          </Card>
        ) : (
          <Card
            title="Recent Auth & Governance Events (Live)"
            subtitle="Sanitized metadata only — no emails, IPs, tokens, or secrets"
            action={
              <Link
                to="/super-admin/audit-logs"
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                Audit Module
              </Link>
            }
          >
            {liveStatus === 'ready' && liveOverview ? (
              liveOverview.audit.recentEvents.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  No audit events recorded in the database yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {liveOverview.audit.recentEvents.map((log) => (
                    <div
                      key={log.id}
                      className="py-3 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-slate-800 truncate">
                          {log.action}
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          Actor: {log.actorRole || 'anonymous'} • Entity: {log.entityType}
                          {log.hasEntityId ? '' : ' (nullable entityId)'}
                        </p>
                      </div>
                      <Badge
                        variant={
                          log.action.includes('FAILED') ||
                          log.action.includes('BLOCKED') ||
                          log.action.includes('RATE_LIMITED')
                            ? 'rose'
                            : 'emerald'
                        }
                      >
                        {log.actorRole || 'auth'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <p className="text-xs text-slate-500 py-4">
                {liveStatus === 'loading'
                  ? 'Waiting for live audit summary...'
                  : 'Live audit summary unavailable.'}
              </p>
            )}
          </Card>
        )}

        <Card title="Stage 1 Security Boundary Checklist">
          <div className="space-y-3 text-xs text-slate-600">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Dedicated JWT secret, <code className="font-mono">interora-super-admin</code>{' '}
                audience, and <code className="font-mono">interora_sa_session</code> cookie scoped
                to <code className="font-mono">/api/super-admin</code>.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <Settings className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                Regular login (<code className="font-mono">/api/auth/login</code>) rejects{' '}
                <code className="font-mono">super_admin</code> with generic 401 and throttled audit
                logging.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                CLI-only initial Super Admin provisioning; zero public registration or automatic
                admin promotion.
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
