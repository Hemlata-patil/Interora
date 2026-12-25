import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { APP_INFO } from '@/constants';
import { LogoBrand } from '@/components/navigation/LogoBrand';
import type { UserRole } from '@/types';
import { Button, Input, Card } from '@/components';
import { loginUserBackend } from '@/services/api/backendService';
import { ShieldAlert, ArrowLeft } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    setLoading(true);
    const res = await loginUserBackend(email, password, 'student');
    setLoading(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Authentication failed.');
      return;
    }

    const activeRole = res.role || 'student';
    if (activeRole === 'dean') {
      navigate('/admin');
    } else if (
      activeRole === 'tpo' ||
      activeRole === 'tpo_coordinator' ||
      activeRole === 'tpo_staff' ||
      activeRole === 'tpo_viewer'
    ) {
      navigate('/tpo');
    } else {
      navigate(`/${activeRole}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md space-y-6">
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
        <div className="flex flex-col items-center justify-center text-center space-y-2">
          <LogoBrand enableNormalNavigation={true} />
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <Card title="Sign in to your account">
          <form onSubmit={handleLogin} className="space-y-4 text-xs">
            <Input
              label="Email Address"
              type="email"
              placeholder="user@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            <Button type="submit" variant="primary" className="w-full" disabled={loading}>
              {loading ? 'Authenticating...' : 'Sign In'}
            </Button>
          </form>

          <div className="text-center pt-4 text-xs text-slate-500 border-t mt-4 space-y-2">
            <div>
              New student?{' '}
              <Link to="/register" className="text-indigo-600 font-bold hover:underline">
                Create Student Account
              </Link>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
