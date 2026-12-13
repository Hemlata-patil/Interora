import React, { useEffect, useState } from 'react';
import {
  fetchHodFaculty,
  createHodFaculty,
  updateHodFacultyStatus,
  getCachedHodResource,
} from '@/services/api/hodService';

export const HodFaculty: React.FC = () => {
  const initialCached = getCachedHodResource<any[]>('faculty');
  const [faculty, setFaculty] = useState<any[]>(initialCached || []);
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    designation: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [formLoading, setFormLoading] = useState(false);

  const fetchFaculty = async (forceRefresh = false) => {
    try {
      const data = await fetchHodFaculty<any[]>(forceRefresh);
      setFaculty(data || []);
      setError(null);
    } catch (err: any) {
      if (faculty.length === 0) {
        setError(err.message || 'Failed to fetch faculty.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFaculty();
  }, []);

  const handleCreateFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!formData.password || formData.password.length < 8) {
      setFormError('Initial password must be at least 8 characters long.');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setFormError('Passwords do not match. Please re-enter the confirmation password.');
      return;
    }

    setFormLoading(true);
    try {
      await createHodFaculty({
        name: formData.name.trim(),
        email: formData.email.trim(),
        designation: formData.designation.trim() || undefined,
        phone: formData.phone.trim() || undefined,
        password: formData.password,
      });

      setFormSuccess(`Faculty account created successfully for ${formData.name}.`);
      setShowForm(false);
      setFormData({
        name: '',
        email: '',
        designation: '',
        phone: '',
        password: '',
        confirmPassword: '',
      });
      await fetchFaculty(true);
      setTimeout(() => setFormSuccess(null), 5000);
    } catch (err: any) {
      setFormError(err.message || 'Failed to create faculty member.');
    } finally {
      setFormLoading(false);
    }
  };

  const handleStatusToggle = async (facultyId: string, currentStatus: string) => {
    const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
    try {
      await updateHodFacultyStatus(facultyId, newStatus);
      await fetchFaculty(true);
    } catch (err: any) {
      alert(err.message || 'Failed to update status');
    }
  };

  return (
    <div className="p-8 space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-900">Department Faculty</h1>
        <button 
          onClick={() => setShowForm(!showForm)}
          className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700"
        >
          {showForm ? 'Cancel' : 'Add Faculty Member'}
        </button>
      </div>

      {formSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-sm font-semibold">
          {formSuccess}
        </div>
      )}

      {showForm && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs mb-6">
          <h2 className="text-lg font-bold text-slate-900 mb-1">Add New Faculty Member</h2>
          <p className="text-xs text-slate-500 mb-4">
            Create a department faculty account. You can provide the faculty member with these login credentials.
          </p>
          {formError && <div className="text-rose-600 mb-4 text-sm font-medium">{formError}</div>}
          <form onSubmit={handleCreateFaculty} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Full Name *</label>
                <input 
                  type="text" 
                  required 
                  className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                  placeholder="e.g. Dr. John Doe"
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email Address *</label>
                <input 
                  type="email" 
                  required 
                  className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                  placeholder="faculty@university.edu"
                  value={formData.email}
                  onChange={(e) => setFormData({...formData, email: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Designation</label>
                <input 
                  type="text" 
                  className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                  placeholder="e.g. Associate Professor"
                  value={formData.designation}
                  onChange={(e) => setFormData({...formData, designation: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Phone Number (Optional)</label>
                <input 
                  type="tel" 
                  className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                  placeholder="+1 (555) 000-0000"
                  value={formData.phone}
                  onChange={(e) => setFormData({...formData, phone: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Initial Password *</label>
                <input 
                  type="password" 
                  required 
                  minLength={8}
                  className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                  placeholder="Min. 8 characters"
                  value={formData.password}
                  onChange={(e) => setFormData({...formData, password: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Confirm Password *</label>
                <input 
                  type="password" 
                  required 
                  minLength={8}
                  className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                  placeholder="Re-enter password"
                  value={formData.confirmPassword}
                  onChange={(e) => setFormData({...formData, confirmPassword: e.target.value})}
                />
              </div>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button 
                type="submit" 
                disabled={formLoading}
                className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 transition"
              >
                {formLoading ? 'Creating Account...' : 'Create Faculty Account'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setFormError(null);
                }}
                className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-sm font-semibold hover:bg-slate-50 transition"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
      
      {loading && faculty.length === 0 ? (
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 space-y-3 animate-pulse">
          <div className="h-4 bg-slate-200 rounded w-1/3"></div>
          <div className="h-10 bg-slate-100 rounded w-full"></div>
          <div className="h-10 bg-slate-100 rounded w-full"></div>
          <div className="h-10 bg-slate-100 rounded w-full"></div>
        </div>
      ) : error && faculty.length === 0 ? (
        <div className="text-rose-600">{error}</div>
      ) : faculty.length === 0 ? (
        <div className="text-slate-500">No faculty members found in your department.</div>
      ) : (
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="p-4">Name</th>
                <th className="p-4">Email</th>
                <th className="p-4">Designation</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {faculty.map((f: any) => (
                <tr key={f.id} className="border-b border-slate-100">
                  <td className="p-4">{f.profile.fullName}</td>
                  <td className="p-4">{f.profile.email}</td>
                  <td className="p-4">{f.designation}</td>
                  <td className="p-4 capitalize">{f.profile.accountStatus}</td>
                  <td className="p-4 text-right">
                    <button
                      onClick={() => handleStatusToggle(f.id, f.profile.accountStatus)}
                      className={`px-3 py-1 rounded text-xs font-semibold ${
                        f.profile.accountStatus === 'active'
                          ? 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                          : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                      }`}
                    >
                      {f.profile.accountStatus === 'active' ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
