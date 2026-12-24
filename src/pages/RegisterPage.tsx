import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { APP_INFO } from '@/constants';
import { Button, Input, Select, Card } from '@/components';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import {
  registerStudentBackend,
  fetchPublicInstitutesBackend,
  fetchDepartmentsBackend,
  type PublicInstituteSummary,
  type DepartmentRecord,
} from '@/services/api/backendService';

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [institutes, setInstitutes] = useState<PublicInstituteSummary[]>([]);
  const [loadingInstitutes, setLoadingInstitutes] = useState(true);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [loadingDepartments, setLoadingDepartments] = useState(false);

  // Student Form State
  const [studentForm, setStudentForm] = useState({
    fullName: '',
    studentId: 'CS1',
    email: '',
    phone: '',
    instituteId: '',
    departmentId: '',
    course: '',
    yearSemester: '3rd Year / 6th Sem',
    password: '',
    confirmPassword: '',
  });

  useEffect(() => {
    let isMounted = true;
    const loadInstitutes = async () => {
      setLoadingInstitutes(true);
      try {
        const data = await fetchPublicInstitutesBackend();
        if (isMounted) {
          setInstitutes(data);
        }
      } catch (err) {
        console.error('Failed to load institutes:', err);
      } finally {
        if (isMounted) {
          setLoadingInstitutes(false);
        }
      }
    };

    loadInstitutes();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    if (!studentForm.instituteId) {
      setDepartments([]);
      setStudentForm((prev) => (prev.departmentId ? { ...prev, departmentId: '' } : prev));
      setLoadingDepartments(false);
      return;
    }

    const loadDepartments = async () => {
      setLoadingDepartments(true);
      try {
        const data = await fetchDepartmentsBackend(studentForm.instituteId);
        if (isMounted) {
          setDepartments(data);
          setStudentForm((prev) => {
            const currentValid = data.some((d) => d.id === prev.departmentId);
            return currentValid ? prev : { ...prev, departmentId: '' };
          });
        }
      } catch (err) {
        console.error('Failed to load departments:', err);
        if (isMounted) setDepartments([]);
      } finally {
        if (isMounted) {
          setLoadingDepartments(false);
        }
      }
    };

    loadDepartments();
    return () => {
      isMounted = false;
    };
  }, [studentForm.instituteId]);


  const handleStudentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (studentForm.password !== studentForm.confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    if (studentForm.password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    if (!studentForm.phone || studentForm.phone.replace(/\D/g, '').length < 7) {
      setErrorMsg('Please enter a valid mobile phone number (minimum 7 digits).');
      return;
    }

    if (!studentForm.instituteId) {
      setErrorMsg('Please select your institute.');
      return;
    }

    if (!studentForm.departmentId) {
      setErrorMsg('Please select a department.');
      return;
    }

    setLoading(true);
    const res = await registerStudentBackend(studentForm);
    setLoading(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Student registration failed.');
      return;
    }

    // Direct new students to multi-step onboarding
    navigate('/student/onboarding');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-xl space-y-6">
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))}
            aria-label="Go back"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-600 px-2.5 py-1.5 rounded-lg hover:bg-white border border-transparent hover:border-slate-200 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>

        {/* Brand header */}
        <div className="text-center space-y-2">
          <Link to="/" className="inline-flex items-center space-x-3">
            <img src={APP_INFO.logo} alt={APP_INFO.name} className="h-10 w-auto object-contain" />
            <span className="text-2xl font-bold text-slate-900">{APP_INFO.name}</span>
          </Link>
          <p className="text-xs text-slate-500">{APP_INFO.tagline}</p>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <Card
          title="Create Student Account"
          subtitle="Essential account credentials. Complete your profile anytime during onboarding or from your dashboard."
        >
          <form onSubmit={handleStudentRegister} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Full Legal Name *"
                required
                placeholder="e.g. Rohan Mehta"
                value={studentForm.fullName}
                onChange={(e) => setStudentForm({ ...studentForm, fullName: e.target.value })}
              />
              <Select
                label="Choose Batch"
                value={studentForm.studentId}
                onChange={(e) => setStudentForm({ ...studentForm, studentId: e.target.value })}
                options={[
                  { value: 'CS1', label: 'CS1' },
                  { value: 'CS2', label: 'CS2' },
                  { value: 'CS3', label: 'CS3' },
                  { value: 'CS4', label: 'CS4' },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Email Address *"
                type="email"
                required
                placeholder="sarah@student.edu"
                value={studentForm.email}
                onChange={(e) => setStudentForm({ ...studentForm, email: e.target.value })}
              />
              <Input
                label="Mobile Contact Number *"
                type="tel"
                required
                placeholder="+91 98765 43210"
                value={studentForm.phone}
                onChange={(e) => setStudentForm({ ...studentForm, phone: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Institute *"
                required
                value={studentForm.instituteId}
                disabled={loadingInstitutes || institutes.length === 0}
                onChange={(e) =>
                  setStudentForm({ ...studentForm, instituteId: e.target.value, departmentId: '' })
                }
                options={
                  loadingInstitutes
                    ? [{ value: '', label: 'Loading institutes...' }]
                    : institutes.length === 0
                    ? [{ value: '', label: 'No active institutes available' }]
                    : [
                        { value: '', label: 'Select your institute...' },
                        ...institutes.map((inst) => ({
                          value: inst.id,
                          label: `${inst.name} (${inst.code})`,
                        })),
                      ]
                }
              />
              <Select
                label="Department *"
                required
                value={studentForm.departmentId}
                disabled={!studentForm.instituteId || loadingDepartments || departments.length === 0}
                onChange={(e) => setStudentForm({ ...studentForm, departmentId: e.target.value })}
                options={
                  !studentForm.instituteId
                    ? [{ value: '', label: 'Select an institute first...' }]
                    : loadingDepartments
                    ? [{ value: '', label: 'Loading departments...' }]
                    : departments.length === 0
                    ? [{ value: '', label: 'No departments available' }]
                    : [
                        { value: '', label: 'Select department...' },
                        ...departments.map((d) => ({
                          value: d.id,
                          label: d.name ? `${d.name} (${d.code})` : d.code,
                        })),
                      ]
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-4">
              <Input
                label="Course / Degree Program"
                placeholder="e.g. B.Tech Computer Science"
                value={studentForm.course}
                onChange={(e) => setStudentForm({ ...studentForm, course: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Password (min 8 chars) *"
                type="password"
                required
                placeholder="••••••••"
                value={studentForm.password}
                onChange={(e) => setStudentForm({ ...studentForm, password: e.target.value })}
              />
              <Input
                label="Confirm Password *"
                type="password"
                required
                placeholder="••••••••"
                value={studentForm.confirmPassword}
                onChange={(e) => setStudentForm({ ...studentForm, confirmPassword: e.target.value })}
              />
            </div>

            <Button type="submit" variant="primary" className="w-full bg-indigo-600 hover:bg-indigo-700" disabled={loading}>
              {loading ? 'Creating Account...' : 'Register & Continue to Profile Onboarding →'}
            </Button>
          </form>

          <div className="text-center pt-4 text-xs text-slate-500 border-t mt-4">
            Already have a student account?{' '}
            <Link to="/login" className="text-indigo-600 font-bold hover:underline">
              Sign In
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
};
