import React, { useEffect, useState, useRef } from 'react';
import { getCachedCurrentUser, getCurrentUserBackend, setCachedCurrentUser } from '@/services/api/backendService';
import { apiClient } from '@/services/api/apiClient';
import { resolveMediaUrl } from '@/utils/mediaUrl';
import {
  User,
  Mail,
  Phone,
  Building,
  GraduationCap,
  Shield,
  Key,
  Camera,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lock,
  Edit3,
  Check,
  X,
  RefreshCw,
} from 'lucide-react';

export const HodProfile: React.FC = () => {
  const cachedUser = getCachedCurrentUser();
  const [user, setUser] = useState<any>(cachedUser);
  const [loading, setLoading] = useState(!cachedUser);
  const [sessionError, setSessionError] = useState<string | null>(null);

  // Profile Edit state
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(cachedUser?.fullName || '');
  const [editPhone, setEditPhone] = useState(cachedUser?.phone || '');
  const [saveLoading, setSaveLoading] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Professional Information Edit state
  const [isEditingProfessional, setIsEditingProfessional] = useState(false);
  const [editDesignation, setEditDesignation] = useState(
    cachedUser?.designation || cachedUser?.facultyProfile?.designation || 'Head of Department (HOD)'
  );
  const [editQualification, setEditQualification] = useState(cachedUser?.qualification || '');
  const [profSaveLoading, setProfSaveLoading] = useState(false);
  const [profSuccess, setProfSuccess] = useState<string | null>(null);
  const [profError, setProfError] = useState<string | null>(null);

  // Avatar Upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarSuccess, setAvatarSuccess] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  // Security / Password Change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const fetchUser = async (silent = false, forceRefresh = false) => {
    if (!silent) setLoading(true);
    setSessionError(null);
    try {
      const freshUser = await getCurrentUserBackend(forceRefresh);
      if (freshUser) {
        setUser(freshUser);
        if (!isEditing) {
          setEditName(freshUser.fullName || '');
          setEditPhone(freshUser.phone || '');
        }
        if (!isEditingProfessional) {
          setEditDesignation(
            freshUser.designation ||
              freshUser.facultyProfile?.designation ||
              'Head of Department (HOD)'
          );
          setEditQualification(freshUser.qualification || '');
        }
      } else if (!user && !cachedUser) {
        setSessionError('Failed to retrieve user profile.');
      }
    } catch (err: any) {
      // Do not wipe out an existing valid session in memory on a transient fetch error
      if (!user && !cachedUser) {
        setSessionError(err.message || 'Failed to retrieve user profile.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUser(Boolean(cachedUser), false);
  }, []);

  const startEditing = () => {
    setProfileError(null);
    setProfileSuccess(null);
    setEditName(user?.fullName || '');
    setEditPhone(user?.phone || '');
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setProfileError(null);
    setEditName(user?.fullName || '');
    setEditPhone(user?.phone || '');
    setIsEditing(false);
  };

  const startEditingProfessional = () => {
    setProfError(null);
    setProfSuccess(null);
    setEditDesignation(
      user?.designation || user?.facultyProfile?.designation || 'Head of Department (HOD)'
    );
    setEditQualification(user?.qualification || '');
    setIsEditingProfessional(true);
  };

  const cancelEditingProfessional = () => {
    setProfError(null);
    setEditDesignation(
      user?.designation || user?.facultyProfile?.designation || 'Head of Department (HOD)'
    );
    setEditQualification(user?.qualification || '');
    setIsEditingProfessional(false);
  };

  const handleSaveProfessional = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfError(null);
    setProfSuccess(null);

    const trimmedDesignation = editDesignation.trim();
    const trimmedQualification = editQualification.trim();

    if (trimmedDesignation.length > 100) {
      setProfError('Designation must not exceed 100 characters.');
      return;
    }

    if (trimmedQualification.length > 150) {
      setProfError('Qualification must not exceed 150 characters.');
      return;
    }

    setProfSaveLoading(true);

    try {
      const payload: { designation: string | null; qualification: string | null } = {
        designation: trimmedDesignation || null,
        qualification: trimmedQualification || null,
      };

      const res = await apiClient.patch<any>('/auth/me', payload);
      const savedUser = res.data;

      if (savedUser) {
        setUser(savedUser);
        setCachedCurrentUser(savedUser);
        setEditDesignation(
          savedUser.designation ||
            savedUser.facultyProfile?.designation ||
            'Head of Department (HOD)'
        );
        setEditQualification(savedUser.qualification || '');
      }

      window.dispatchEvent(
        new CustomEvent('interora:user-updated', {
          detail: {
            designation: payload.designation,
            qualification: payload.qualification,
          },
        })
      );

      setIsEditingProfessional(false);
      setProfSuccess('Professional information updated successfully.');
      setTimeout(() => setProfSuccess(null), 4000);
    } catch (err: any) {
      setProfError(err.message || 'Failed to update professional information.');
    } finally {
      setProfSaveLoading(false);
    }
  };

  // ── Profile Details Save Handler ──────────────────────────────────────────

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);

    const trimmedName = editName.trim();
    if (!trimmedName) {
      setProfileError('Full Name is required.');
      return;
    }

    setSaveLoading(true);

    try {
      const payload: { fullName: string; phone?: string | null } = {
        fullName: trimmedName,
      };

      const trimmedPhone = editPhone.trim();
      payload.phone = trimmedPhone ? trimmedPhone : null;

      const res = await apiClient.patch<any>('/auth/me', payload);
      const savedUser = res.data;

      if (savedUser) {
        setUser(savedUser);
        setCachedCurrentUser(savedUser);
        setEditName(savedUser.fullName || '');
        setEditPhone(savedUser.phone || '');
      }

      // Dispatch event to synchronize Sidebar and AppLayout
      window.dispatchEvent(
        new CustomEvent('interora:user-updated', {
          detail: { fullName: trimmedName, phone: payload.phone },
        })
      );

      setIsEditing(false);
      setProfileSuccess('Profile details updated successfully.');
      setTimeout(() => setProfileSuccess(null), 4000);
    } catch (err: any) {
      setProfileError(err.message || 'Failed to update profile.');
    } finally {
      setSaveLoading(false);
    }
  };

  // ── Avatar Upload Handler ─────────────────────────────────────────────────

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError('Avatar image must not exceed 5MB.');
      return;
    }

    setAvatarUploading(true);
    setAvatarError(null);
    setAvatarSuccess(null);

    const formData = new FormData();
    formData.append('avatar', file);

    try {
      const response = await apiClient.post<any>('/uploads/avatar', formData);
      const newAvatarUrl = response.data?.avatarUrl || (response as any).avatarUrl;

      if (!newAvatarUrl) {
        throw new Error('Avatar upload failed to return a valid URL.');
      }

      // Synchronize in memory and window event for real-time sidebar update
      window.dispatchEvent(
        new CustomEvent('interora:user-updated', {
          detail: { avatarUrl: newAvatarUrl },
        })
      );

      await fetchUser(true, true);
      setAvatarSuccess('Profile photo updated successfully.');
      setTimeout(() => setAvatarSuccess(null), 4000);
    } catch (err: any) {
      setAvatarError(err.message || 'Failed to upload profile photo.');
    } finally {
      setAvatarUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // ── Change Password Handler ───────────────────────────────────────────────

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }

    if (!newPassword || newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirm password do not match.');
      return;
    }

    setPasswordLoading(true);

    try {
      await apiClient.post('/auth/change-password', {
        currentPassword,
        newPassword,
      });

      setPasswordSuccess('Password changed successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => setPasswordSuccess(null), 5000);
    } catch (err: any) {
      setPasswordError(err.message || 'Failed to change password. Please verify your current password.');
    } finally {
      setPasswordLoading(false);
    }
  };

  if (loading && !user) {
    return (
      <div className="p-8 max-w-4xl mx-auto space-y-4">
        <div className="h-8 bg-slate-200 rounded w-1/4 animate-pulse"></div>
        <div className="h-64 bg-slate-100 rounded-xl animate-pulse"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="p-8 max-w-4xl mx-auto space-y-4">
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{sessionError || 'Session verification failed. Please check connection or log in again.'}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchUser(false, true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      </div>
    );
  }

  const resolvedAvatar = resolveMediaUrl(user.avatarUrl);

  const initials = (user.fullName || 'HOD')
    .split(' ')
    .map((n: string) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-5xl mx-auto">
      {/* ── HEADER ────────────────────────────────────────────────────────── */}
      <header className="border-b border-slate-200 pb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">HOD Profile</h1>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
              Head of Department
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Manage your personal details, professional credentials, profile photo, and account security.
          </p>
        </div>

        {!isEditing ? (
          <button
            type="button"
            onClick={startEditing}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 shadow-2xs transition self-start sm:self-auto"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit Profile
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cancelEditing}
              className="inline-flex items-center gap-1 px-3 py-2 border border-slate-300 text-slate-600 rounded-lg text-xs font-semibold hover:bg-slate-50 transition"
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveProfile}
              disabled={saveLoading || !editName.trim()}
              className="inline-flex items-center gap-1 px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 transition shadow-2xs"
            >
              <Check className="w-3.5 h-3.5" />
              {saveLoading ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        )}
      </header>

      {/* ── PROFILE PHOTO & IDENTITY HERO ─────────────────────────────────── */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="flex flex-col sm:flex-row items-center gap-6">
          {/* Avatar with Upload Badge */}
          <div className="relative group shrink-0">
            <div className="w-24 h-24 rounded-full bg-purple-600 text-white font-bold text-2xl flex items-center justify-center shadow-md overflow-hidden border-2 border-white ring-2 ring-purple-100">
              {resolvedAvatar ? (
                <img
                  src={resolvedAvatar}
                  alt={user.fullName}
                  className="w-full h-full object-cover"
                />
              ) : (
                initials
              )}
            </div>
            <button
              type="button"
              disabled={avatarUploading}
              onClick={() => fileInputRef.current?.click()}
              className="absolute bottom-0 right-0 p-2 rounded-full bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm transition disabled:opacity-50"
              title="Upload Profile Photo"
            >
              {avatarUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleAvatarChange}
            />
          </div>

          {/* Identity Details */}
          <div className="text-center sm:text-left space-y-1">
            <h2 className="text-xl font-bold text-slate-900">{user.fullName}</h2>
            <p className="text-xs font-semibold text-purple-700 uppercase tracking-wider">
              Head of Department • Department of {user.departmentName || 'Engineering'}
            </p>
            <p className="text-xs text-slate-500">{user.email}</p>
            {avatarSuccess && (
              <p className="text-xs text-emerald-600 font-medium pt-1 flex items-center justify-center sm:justify-start gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {avatarSuccess}
              </p>
            )}
            {avatarError && (
              <p className="text-xs text-rose-600 font-medium pt-1 flex items-center justify-center sm:justify-start gap-1">
                <AlertCircle className="w-3.5 h-3.5" /> {avatarError}
              </p>
            )}
          </div>
        </div>

        {!isEditing && (
          <button
            type="button"
            onClick={startEditing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-purple-200 text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-lg text-xs font-semibold transition shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit Info
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ── LEFT COLUMN (2 Cols): PERSONAL & PROFESSIONAL DETAILS ─────────── */}
        <div className="lg:col-span-2 space-y-6">
          {/* Card 1: Personal Details */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-purple-600" />
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                  Personal Details
                </h3>
              </div>
              {!isEditing && (
                <button
                  type="button"
                  onClick={startEditing}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition"
                >
                  Edit Details
                </button>
              )}
            </div>

            {profileSuccess && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> {profileSuccess}
              </div>
            )}
            {profileError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" /> {profileError}
              </div>
            )}

            {isEditing ? (
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg p-2 text-xs focus:ring-1 focus:ring-purple-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Address (Read-only)
                  </label>
                  <input
                    type="email"
                    disabled
                    value={user.email}
                    className="w-full border border-slate-200 bg-slate-50 text-slate-500 rounded-lg p-2 text-xs cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    placeholder="+1 (555) 000-0000"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg p-2 text-xs focus:ring-1 focus:ring-purple-500 focus:outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={cancelEditing}
                    className="px-3 py-1.5 border border-slate-300 text-slate-600 rounded-lg text-xs font-semibold hover:bg-slate-50 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saveLoading || !editName.trim()}
                    className="px-4 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 transition"
                  >
                    {saveLoading ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3.5 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-500 font-medium">Full Name</span>
                  <span className="font-semibold text-slate-900">{user.fullName}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-500 font-medium">Official Email</span>
                  <span className="font-medium text-slate-700">{user.email}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-500 font-medium">Phone Number</span>
                  <span className="font-medium text-slate-700">{user.phone || 'Not set'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-500 font-medium">Employee ID</span>
                  <span className="font-medium text-slate-700">
                    {user.facultyProfile?.facultyId || 'Not set'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-slate-500 font-medium">Account Status</span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 capitalize">
                    {user.accountStatus}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Card 2: Professional Information */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Building className="w-4 h-4 text-purple-600" />
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                  Professional Information
                </h3>
              </div>
              {!isEditingProfessional && (
                <button
                  type="button"
                  onClick={startEditingProfessional}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition"
                >
                  Edit Details
                </button>
              )}
            </div>

            {profSuccess && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> {profSuccess}
              </div>
            )}
            {profError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" /> {profError}
              </div>
            )}

            {isEditingProfessional ? (
              <form onSubmit={handleSaveProfessional} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    placeholder="Head of Department (HOD)"
                    value={editDesignation}
                    onChange={(e) => setEditDesignation(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg p-2 text-xs focus:ring-1 focus:ring-purple-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assigned Department (Read-only)
                  </label>
                  <input
                    type="text"
                    disabled
                    value={user.departmentName || 'Not Assigned'}
                    className="w-full border border-slate-200 bg-slate-50 text-slate-500 rounded-lg p-2 text-xs cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Qualification
                  </label>
                  <input
                    type="text"
                    maxLength={150}
                    placeholder="e.g. Ph.D. in Computer Science, M.Tech"
                    value={editQualification}
                    onChange={(e) => setEditQualification(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg p-2 text-xs focus:ring-1 focus:ring-purple-500 focus:outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={cancelEditingProfessional}
                    className="px-3 py-1.5 border border-slate-300 text-slate-600 rounded-lg text-xs font-semibold hover:bg-slate-50 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={profSaveLoading}
                    className="px-4 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 transition"
                  >
                    {profSaveLoading ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-500 font-medium">Designation</span>
                  <span className="font-semibold text-slate-900">
                    {user.designation || user.facultyProfile?.designation || 'Head of Department (HOD)'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-500 font-medium">Assigned Department</span>
                  <span className="font-semibold text-purple-700">
                    {user.departmentName || 'Not Assigned'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-slate-500 font-medium">Qualification</span>
                  <span className="font-medium text-slate-700">
                    {user.qualification || 'Not set'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── RIGHT COLUMN (1 Col): SECURITY SETTINGS / PASSWORD CHANGE ───── */}
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <Shield className="w-4 h-4 text-purple-600" />
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                Security Settings
              </h3>
            </div>

            <p className="text-xs text-slate-500">
              Update your account password. You will need to provide your current password to confirm changes.
            </p>

            {passwordSuccess && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> {passwordSuccess}
              </div>
            )}
            {passwordError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" /> {passwordError}
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Current Password *
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    placeholder="Enter current password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-purple-500 focus:bg-white transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  New Password *
                </label>
                <div className="relative">
                  <Key className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    placeholder="Min. 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-purple-500 focus:bg-white transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirm New Password *
                </label>
                <div className="relative">
                  <Key className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    placeholder="Re-enter new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-purple-500 focus:bg-white transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={passwordLoading}
                className="w-full mt-3 py-2 bg-purple-600 text-white rounded-lg text-xs font-bold hover:bg-purple-700 disabled:opacity-50 transition shadow-2xs"
              >
                {passwordLoading ? 'Updating Password...' : 'Update Password'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
