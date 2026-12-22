import React, { useState, useEffect, useCallback } from 'react';
import { PageHeader, StatCard, Card, Badge, ProgressBar, Button, EmptyState } from '@/components';
import { Sparkles, Compass, CheckSquare, Award, Clock, ArrowRight, UserCheck, CheckCircle2, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  type ActiveInternshipData,
  type ApplicationSummaryData,
} from './data/mockStudentData';
import {
  fetchActiveStudentInternshipBackend,
  fetchStudentActiveInternshipMetricsBackend,
  fetchStudentApplicationsBackend,
  fetchStudentPlacementReadinessBackend,
  getCurrentUserBackend,
  getCachedCurrentUser,
  type AuthUser,
} from '@/services/api/backendService';
import {
  calculateProfileCompletion,
  buildStudentProfileLikeFromUser,
  type ProfileCompletionSummary,
} from '@/utils/profileCompletion';

const EMPTY_APPLICATION_SUMMARY: ApplicationSummaryData = {
  total: 0,
  underReview: 0,
  facultyApproved: 0,
  selected: 0,
  rejected: 0,
  recentApplications: [],
};

export const StudentDashboard: React.FC = () => {
  const cachedUser = getCachedCurrentUser();
  const [activeInternship, setActiveInternship] = useState<ActiveInternshipData | null>(null);
  const [appSummary, setAppSummary] = useState<ApplicationSummaryData>(EMPTY_APPLICATION_SUMMARY);
  const [readinessScore, setReadinessScore] = useState<number | null>(null);
  const [dashboardLoaded, setDashboardLoaded] = useState<boolean>(false);
  const [studentName, setStudentName] = useState<string>(() => {
    if (cachedUser?.fullName) return cachedUser.fullName.split(' ')[0] || cachedUser.fullName;
    return 'Student';
  });
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(cachedUser);
  const [completionSummary, setCompletionSummary] = useState<ProfileCompletionSummary>(() => {
    if (cachedUser) {
      return calculateProfileCompletion(buildStudentProfileLikeFromUser(cachedUser));
    }
    return calculateProfileCompletion(null);
  });

  const loadData = useCallback(async () => {
    try {
      const [user, active, apps, readiness] = await Promise.all([
        getCurrentUserBackend().catch(() => null),
        fetchActiveStudentInternshipBackend().catch(() => null),
        fetchStudentApplicationsBackend().catch(() => []),
        fetchStudentPlacementReadinessBackend().catch(() => null),
      ]);

      if (user) {
        setCurrentUser(user);
        if (user.fullName) {
          setStudentName(user.fullName.split(' ')[0] || user.fullName);
        }

        const calc = calculateProfileCompletion(buildStudentProfileLikeFromUser(user));
        setCompletionSummary(calc);
      }

      if (active) {
        let metrics = {
          attendancePercentage: 0,
          totalTasks: 0,
          completedTasks: 0,
          healthScore: 0,
        };
        if (active.assignmentId) {
          try {
            const m = await fetchStudentActiveInternshipMetricsBackend(active.assignmentId);
            metrics = {
              attendancePercentage: m.attendancePercentage ?? 0,
              totalTasks: m.totalTasks ?? 0,
              completedTasks: m.completedTasks ?? 0,
              healthScore: (m as any).healthScore ?? (m.attendancePercentage >= 75 ? 85 : 0),
            };
          } catch {
            // Retain zero metrics if metrics fetch fails
          }
        }

        const progress = metrics.totalTasks > 0 ? Math.round((metrics.completedTasks / metrics.totalTasks) * 100) : 0;

        setActiveInternship({
          id: active.assignmentId || 'assigned_active',
          title: active.title || 'Active Internship',
          companyName: active.companyName || 'Host Company',
          mentorName: active.mentorName || 'Assigned Mentor',
          mentorEmail: active.mentorEmail || 'mentor@interora.app',
          startDate: active.startDate || 'TBD',
          endDate: active.endDate || 'TBD',
          status: 'active',
          progressPercentage: progress,
          attendancePercentage: metrics.attendancePercentage,
          completedTasks: metrics.completedTasks,
          totalTasks: metrics.totalTasks,
          healthScore: metrics.healthScore,
          currentMilestone: 'Sprint Execution & Task Delivery',
        });
      } else {
        setActiveInternship(null);
      }

      if (Array.isArray(apps)) {
        const total = apps.length;
        let underReview = 0;
        let facultyApproved = 0;
        let selected = 0;
        let rejected = 0;

        const recent = apps.slice(0, 3).map((a) => {
          const s = (a.status || '').toLowerCase();
          let mappedStatus: ApplicationSummaryData['recentApplications'][0]['status'] = 'under_review';
          if (s.includes('select')) {
            selected++;
            mappedStatus = 'selected';
          } else if (s.includes('approved') || s.includes('shortlist')) {
            facultyApproved++;
            mappedStatus = 'faculty_approved';
          } else if (s.includes('reject')) {
            rejected++;
            mappedStatus = 'rejected';
          } else {
            underReview++;
            mappedStatus = 'under_review';
          }

          return {
            id: a.id,
            title: a.internshipTitle || 'Internship Opportunity',
            company: a.companyName || 'Host Company',
            appliedDate: a.appliedAt ? new Date(a.appliedAt).toISOString().slice(0, 10) : 'Recent',
            status: mappedStatus,
          };
        });

        apps.slice(3).forEach((a) => {
          const s = (a.status || '').toLowerCase();
          if (s.includes('select')) selected++;
          else if (s.includes('approved') || s.includes('shortlist')) facultyApproved++;
          else if (s.includes('reject')) rejected++;
          else underReview++;
        });

        setAppSummary({
          total,
          underReview,
          facultyApproved,
          selected,
          rejected,
          recentApplications: recent,
        });
      } else {
        setAppSummary(EMPTY_APPLICATION_SUMMARY);
      }

      if (typeof readiness?.readinessScore === 'number' || typeof readiness?.overallScore === 'number') {
        setReadinessScore(readiness.readinessScore ?? readiness.overallScore);
      } else {
        setReadinessScore(null);
      }
    } catch (err) {
      console.error('[StudentDashboard] Error loading dashboard data:', err);
    } finally {
      setDashboardLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadData();
    const handleFocus = () => loadData();
    window.addEventListener('focus', handleFocus);
    window.addEventListener('interora:user-updated', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('interora:user-updated', handleFocus);
    };
  }, [loadData]);

  const getStatusBadge = (status: ApplicationSummaryData['recentApplications'][0]['status']) => {
    switch (status) {
      case 'selected':
        return <Badge variant="emerald">Selected</Badge>;
      case 'faculty_approved':
        return <Badge variant="sky">Faculty Approved</Badge>;
      case 'under_review':
        return <Badge variant="amber">Under Review</Badge>;
      case 'rejected':
        return <Badge variant="rose">Rejected</Badge>;
      default:
        return <Badge variant="neutral">Applied</Badge>;
    }
  };

  const actions = [
    ...(activeInternship
      ? [
          {
            id: 'act_01',
            title: 'Submit Daily Work Log',
            description: `Log daily work progress and hours for ${activeInternship.companyName}`,
            dueDate: 'Today',
            type: 'log',
            linkPath: '/student/work-logs',
          },
          {
            id: 'act_02',
            title: 'Review Assigned Daily Tasks',
            description: `${activeInternship.completedTasks} of ${activeInternship.totalTasks} internship tasks completed`,
            dueDate: 'Active',
            type: 'task',
            linkPath: '/student/tasks',
          },
        ]
      : appSummary.total === 0
      ? [
          {
            id: 'act_discover',
            title: 'Discover & Apply to Internships',
            description: 'Browse verified company openings and submit your first internship application',
            dueDate: 'Recommended',
            type: 'application',
            linkPath: '/student/internships',
          },
        ]
      : []),
    {
      id: 'act_03',
      title: 'Complete Profile Details',
      description: completionSummary.isComplete
        ? 'Your profile is 100% complete and ready for employers'
        : `Complete ${completionSummary.missingList.length} missing required sections to reach 100% readiness`,
      dueDate: completionSummary.isComplete ? 'Completed' : 'Pending',
      type: 'profile',
      linkPath: '/student/profile?edit=true',
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6 pb-24 sm:pb-6">
      {/* 1. Context Header */}
      <PageHeader
        title={`Welcome back, ${studentName}!`}
        description="Track your active internship journey, application pipeline, and upcoming tasks."
        action={
          <Link to="/student/profile" className="w-full sm:w-auto">
            <Button variant="outline" size="sm" className="w-full sm:w-auto flex items-center justify-between sm:justify-center gap-2 shadow-2xs">
              <span>View Profile ({completionSummary.percentage}%)</span>
              <Badge variant={completionSummary.isComplete ? 'emerald' : 'amber'}>
                {completionSummary.statusLabel}
              </Badge>
            </Button>
          </Link>
        }
      />

      {/* Quick Key Metrics Banner */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Link to={activeInternship ? '/student/internship' : '/student/internships'} className="block h-full transition-transform hover:-translate-y-0.5">
          <StatCard
            title="Active Internship"
            value={
              activeInternship
                ? activeInternship.title
                : dashboardLoaded
                ? 'None Yet'
                : '...'
            }
            icon={Compass}
            description={activeInternship ? activeInternship.companyName : 'No active internship enrolled'}
          />
        </Link>
        <Link to="/student/attendance" className="block h-full transition-transform hover:-translate-y-0.5">
          <StatCard
            title="Attendance Rate"
            value={
              activeInternship
                ? `${activeInternship.attendancePercentage}%`
                : dashboardLoaded
                ? '--'
                : '...'
            }
            icon={CheckSquare}
            trend={
              activeInternship
                ? {
                    value:
                      activeInternship.attendancePercentage >= 90
                        ? 'Optimal (Above 90%)'
                        : activeInternship.attendancePercentage >= 75
                        ? 'Good Standing'
                        : activeInternship.attendancePercentage > 0
                        ? 'Needs Attention'
                        : 'No check-ins yet',
                    isPositive: activeInternship.attendancePercentage >= 75 || activeInternship.attendancePercentage === 0,
                  }
                : undefined
            }
            description={!activeInternship ? 'Starts after enrollment' : undefined}
          />
        </Link>
        <Link to="/student/career-prep" className="block h-full transition-transform hover:-translate-y-0.5">
          <StatCard
            title="Placement Readiness"
            value={readinessScore !== null ? `${readinessScore} / 100` : dashboardLoaded ? `${completionSummary.percentage} / 100` : '...'}
            icon={Sparkles}
            description={
              readinessScore !== null
                ? readinessScore >= 75
                  ? 'Strong readiness'
                  : 'Keep building profile'
                : 'Based on profile readiness'
            }
          />
        </Link>
        <Link to="/student/applications" className="block h-full transition-transform hover:-translate-y-0.5">
          <StatCard
            title="Total Applications"
            value={appSummary.total}
            icon={Award}
            description={
              appSummary.total > 0
                ? `${appSummary.selected} Selected • ${appSummary.underReview + appSummary.facultyApproved} Active`
                : 'No applications submitted yet'
            }
          />
        </Link>
      </div>

      {/* ── PROFILE COMPLETION READINESS CARD ── */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 text-slate-900 shadow-xs border border-slate-200 relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-5 relative z-10">
          <div className="space-y-2.5 flex-1 min-w-0">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200 inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-indigo-600" /> Profile Readiness
                </span>
                <Badge variant={completionSummary.isComplete ? 'emerald' : 'amber'}>
                  {completionSummary.statusLabel}
                </Badge>
              </div>
              <div className="text-right md:hidden shrink-0">
                <span className={`text-2xl font-extrabold ${completionSummary.isComplete ? 'text-emerald-600' : 'text-indigo-700'}`}>
                  {completionSummary.percentage}%
                </span>
              </div>
            </div>

            <div>
              <h3 className="text-sm sm:text-lg font-bold text-slate-900 leading-snug">
                {completionSummary.isComplete ? 'Profile Fully Completed' : 'Complete Your Profile for Recruiter Matching'}
              </h3>
              <span className="text-[11px] sm:text-xs text-slate-500 block mt-0.5">
                {completionSummary.completedCount} of {completionSummary.totalCount} required sections verified
              </span>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1.5 pt-0.5">
              <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    completionSummary.isComplete ? 'bg-emerald-600' : 'bg-indigo-600'
                  }`}
                  style={{ width: `${completionSummary.percentage}%` }}
                />
              </div>
            </div>

            {/* Section Breakdown Badges */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] sm:text-[11px]">
              {completionSummary.completedList.map((sec) => (
                <span
                  key={sec.id}
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium"
                >
                  <CheckCircle2 className="w-3 h-3 mr-1 shrink-0 text-emerald-600" />
                  {sec.label}
                </span>
              ))}

              {completionSummary.missingList.map((sec) => (
                <span
                  key={sec.id}
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium"
                  title={sec.missingHint}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mr-1.5 shrink-0"></span>
                  {sec.label} (Required)
                </span>
              ))}
            </div>
          </div>

          {/* Percentage & Continue Profile Button */}
          <div className="flex flex-col items-stretch md:items-end justify-center shrink-0 gap-2.5 border-t md:border-t-0 md:border-l border-slate-200 pt-3 md:pt-0 md:pl-6">
            <div className="hidden md:block text-right">
              <span className={`text-3xl sm:text-4xl font-extrabold ${completionSummary.isComplete ? 'text-emerald-600' : 'text-indigo-700'}`}>
                {completionSummary.percentage}%
              </span>
              <span className="block text-[11px] text-slate-500 font-medium">Verified Readiness</span>
            </div>

            <Link to="/student/profile?edit=true" className="w-full md:w-auto">
              <Button
                variant="primary"
                size="sm"
                className="w-full md:w-auto justify-center bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs font-semibold text-xs py-2"
              >
                <span>{completionSummary.isComplete ? 'Edit Profile' : 'Continue Profile'}</span>
                <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* 2. Primary Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Left 2 Columns */}
        <div className="lg:col-span-2 space-y-4 sm:space-y-6 min-w-0">
          {/* Current Internship Status Card */}
          <Card title="Active Internship Journey">
            {activeInternship ? (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 hover:text-indigo-600 transition-colors">
                        <Link to="/student/internship">{activeInternship.title}</Link>
                      </h3>
                      <Badge variant="emerald">Active</Badge>
                    </div>
                    <p className="text-xs font-medium text-indigo-600 mt-0.5">{activeInternship.companyName}</p>
                  </div>
                  <div className="text-xs text-slate-500 space-y-1 shrink-0">
                    <div className="flex items-center space-x-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Mentor: {activeInternship.mentorName}</span>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{`${activeInternship.startDate} to ${activeInternship.endDate}`}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-2 text-xs">
                    <span className="font-semibold text-slate-700">Current Milestone:</span>
                    <span className="text-slate-600 sm:text-right">{activeInternship.currentMilestone}</span>
                  </div>
                  <ProgressBar progress={activeInternship.progressPercentage} label="Overall Internship Progress" color="indigo" />
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-2 text-xs">
                  <div className="p-2.5 sm:p-3 bg-slate-50 border border-slate-100 rounded-lg">
                    <span className="text-slate-500 block text-[11px]">Tasks Progress</span>
                    <span className="text-xs sm:text-sm font-bold text-slate-900 block mt-0.5">{`${activeInternship.completedTasks} / ${activeInternship.totalTasks} Tasks`}</span>
                  </div>
                  <div className="p-2.5 sm:p-3 bg-slate-50 border border-slate-100 rounded-lg">
                    <span className="text-slate-500 block text-[11px]">Health Score</span>
                    <span className="text-xs sm:text-sm font-bold text-emerald-600 block mt-0.5">{`${activeInternship.healthScore} / 100`}</span>
                  </div>
                </div>

                <div className="pt-2 grid grid-cols-2 sm:flex sm:flex-wrap sm:justify-end gap-2">
                  <Link to="/student/tasks" className="w-full sm:w-auto">
                    <Button variant="outline" size="sm" className="w-full sm:w-auto justify-center">
                      <CheckSquare className="w-3.5 h-3.5 mr-1" /> View Tasks
                    </Button>
                  </Link>
                  <Link to="/student/work-logs" className="w-full sm:w-auto">
                    <Button variant="outline" size="sm" className="w-full sm:w-auto justify-center">
                      <FileText className="w-3.5 h-3.5 mr-1" /> Work Logs
                    </Button>
                  </Link>
                  <Link to="/student/internship" className="col-span-2 sm:col-span-1 w-full sm:w-auto">
                    <Button variant="primary" size="sm" className="w-full sm:w-auto justify-center">
                      My Internship <ArrowRight className="w-3.5 h-3.5 ml-1" />
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<Compass className="w-6 h-6 text-slate-400" />}
                title="No Active Internship Yet"
                description="You haven't enrolled in an internship yet. Explore verified internship openings and apply to begin tracking attendance, tasks, and work logs."
                action={
                  <Link to="/student/internships">
                    <Button variant="primary" size="sm">
                      Browse Internships <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                    </Button>
                  </Link>
                }
              />
            )}
          </Card>

          {/* Applications Pipeline Summary Card */}
          <Card title="Applications Summary" subtitle="Overview of submitted internship applications">
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                <div className="p-2.5 bg-slate-50 border border-slate-100 rounded-lg">
                  <span className="text-slate-400 block text-[10px]">TOTAL</span>
                  <span className="text-base font-bold text-slate-800">{appSummary.total}</span>
                </div>
                <div className="p-2.5 bg-amber-50/50 border border-amber-100 rounded-lg">
                  <span className="text-amber-600 block text-[10px]">REVIEW</span>
                  <span className="text-base font-bold text-amber-700">{appSummary.underReview}</span>
                </div>
                <div className="p-2.5 bg-sky-50/50 border border-sky-100 rounded-lg">
                  <span className="text-sky-600 block text-[10px]">APPROVED</span>
                  <span className="text-base font-bold text-sky-700">{appSummary.facultyApproved}</span>
                </div>
                <div className="p-2.5 bg-emerald-50/50 border border-emerald-100 rounded-lg">
                  <span className="text-emerald-600 block text-[10px]">SELECTED</span>
                  <span className="text-base font-bold text-emerald-700">{appSummary.selected}</span>
                </div>
              </div>

              {appSummary.recentApplications.length > 0 ? (
                <div className="space-y-2">
                  {appSummary.recentApplications.map((app) => (
                    <div key={app.id} className="p-3 bg-slate-50/80 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs border border-slate-100">
                      <div className="min-w-0">
                        <h4 className="font-semibold text-slate-800 truncate">{app.title}</h4>
                        <p className="text-[11px] text-slate-500">{`${app.company} • Applied ${app.appliedDate}`}</p>
                      </div>
                      <div className="shrink-0 self-start sm:self-center">
                        {getStatusBadge(app.status)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-center space-y-2">
                  <p className="text-xs text-slate-500">You have not applied to any internships yet.</p>
                  <Link to="/student/internships" className="inline-flex items-center text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                    Explore Open Internships <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Link>
                </div>
              )}

              <div className="pt-1 flex justify-end">
                <Link to="/student/applications" className="w-full sm:w-auto">
                  <Button variant="ghost" size="sm" className="w-full sm:w-auto justify-center text-indigo-600 hover:text-indigo-700">
                    View All Applications <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </Link>
              </div>
            </div>
          </Card>
        </div>

        {/* Right 1 Column */}
        <div className="space-y-4 sm:space-y-6 min-w-0">
          {/* Action Required Card */}
          <Card title="Action Required" subtitle="Pending items for your attention">
            <div className="space-y-3">
              {actions.map((act) => (
                <div key={act.id} className="p-3 border border-slate-100 rounded-lg space-y-1 hover:border-slate-300 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <h5 className="text-xs font-semibold text-slate-900">{act.title}</h5>
                    <span className="text-[10px] font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded shrink-0 whitespace-nowrap">{act.dueDate}</span>
                  </div>
                  <p className="text-[11px] text-slate-500">{act.description}</p>
                  <Link to={act.linkPath} className="inline-flex items-center text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 pt-1">
                    Take Action <ArrowRight className="w-3 h-3 ml-1" />
                  </Link>
                </div>
              ))}
            </div>
          </Card>

          {/* AI / Career Preview Card */}
          <Card title="AI Intelligence Preview" subtitle="Career and Skill Gap Insights">
            <div className="space-y-3 text-xs text-slate-600">
              <div className="p-3 bg-indigo-50/60 rounded-lg border border-indigo-100 space-y-1">
                <div className="flex items-center space-x-1.5 text-indigo-900 font-semibold">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  <span>Profile & Skill Readiness</span>
                </div>
                <p className="text-[11px] text-indigo-800 leading-relaxed">
                  {completionSummary.isComplete
                    ? 'Your profile is 100% verified! Run AI Career Analysis to get personalized internship recommendations.'
                    : `Your profile is ${completionSummary.percentage}% verified. Complete your skills and target career roles to unlock accurate AI matching.`}
                </p>
              </div>

              <div className="p-3 bg-emerald-50/60 rounded-lg border border-emerald-100 space-y-1">
                <div className="flex items-center space-x-1.5 text-emerald-900 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Internship Activity</span>
                </div>
                <p className="text-[11px] text-emerald-800 leading-relaxed">
                  {activeInternship
                    ? `Currently active at ${activeInternship.companyName} with ${activeInternship.attendancePercentage}% attendance recorded.`
                    : `You have ${appSummary.total} submitted application${appSummary.total === 1 ? '' : 's'}. Enroll in an internship to track work logs and milestones.`}
                </p>
              </div>

              <Link to="/student/ai-career" className="inline-flex items-center text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 pt-1">
                Open AI Career Studio <ArrowRight className="w-3 h-3 ml-1" />
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};