import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogIn, AlertCircle, FileCheck2, Send, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Logo } from '../components/Sidebar';
import { errMsg } from '../lib/format';

// Demo accounts are offered only in development builds; they are never bundled into production.
const DEMO_ACCOUNTS = import.meta.env.DEV
  ? [
      { label: 'Admin', email: 'admin@demo.com', password: 'Admin123!' },
      { label: 'Outlet Maker', email: 'outlet@demo.com', password: 'Outlet123!' },
      { label: 'Corporate Checker', email: 'finance@demo.com', password: 'Checker123!' },
      { label: 'Viewer', email: 'viewer@demo.com', password: 'Viewer123!' },
    ]
  : [];

const STEPS = [
  { icon: Send, title: 'Submit', text: 'Outlets enter and submit the daily sales report.' },
  { icon: FileCheck2, title: 'Verify', text: 'The corporate checker verifies it or sends it back with a reason.' },
  { icon: Lock, title: 'Post', text: 'Posted reports are locked and feed the revenue reports.' },
];

const Login = () => {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(loginId, password);
      navigate('/dashboard');
    } catch (err) {
      setError(errMsg(err, 'Sign in failed. Please check your credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-shell p-3 sm:p-6">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-shell bg-white shadow-shell lg:grid-cols-[1.05fr_1fr]">
        {/* Brand panel */}
        <div
          className="relative hidden flex-col justify-between p-10 text-white lg:flex"
          style={{ backgroundColor: '#0d3b27', backgroundImage: 'radial-gradient(circle at 90% 5%, rgba(77,174,123,0.45) 0, transparent 50%), radial-gradient(circle at 5% 100%, rgba(42,148,96,0.4) 0, transparent 55%)' }}
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-primary-800">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h6a8 8 0 0 1 0 16H5z" /><path d="M9 9h2.5a3 3 0 0 1 0 6H9" /></svg>
            </span>
            <span className="text-card font-bold">DSR Portal</span>
          </div>
          <div>
            <h2 className="text-[2rem] font-semibold leading-tight tracking-tight">Daily sales reports,<br />controlled end to end.</h2>
            <ul className="mt-8 space-y-5">
              {STEPS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex gap-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/12 ring-1 ring-white/20"><Icon className="h-4 w-4" /></span>
                  <div>
                    <div className="text-body font-semibold">{title}</div>
                    <div className="text-helper text-primary-100">{text}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-caption text-primary-200">Local MongoDB · access is limited to your assigned outlets and role.</p>
        </div>

        {/* Form */}
        <div className="flex flex-col justify-center p-7 sm:p-12">
          <Logo className="lg:hidden" />
          <h1 className="mt-6 text-page text-slate-900 lg:mt-0">Welcome back</h1>
          <p className="mt-1 text-body text-slate-500">Sign in to continue to your workspace.</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            {error && (
              <div role="alert" className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-helper text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" /> <span>{error}</span>
              </div>
            )}
            <div>
              <label className="label" htmlFor="loginId">Email or User ID</label>
              <input id="loginId" className="input" required autoComplete="username" autoFocus value={loginId} onChange={(e) => setLoginId(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input id="password" type="password" className="input" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <button type="submit" disabled={submitting} className="btn-primary w-full py-3.5">
              <LogIn className="h-4 w-4" /> {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          {DEMO_ACCOUNTS.length > 0 && (
            <div className="mt-8 rounded-2xl bg-slate-50 p-4">
              <div className="section-title mb-2.5">Development accounts</div>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((a) => (
                  <button
                    key={a.email}
                    type="button"
                    className="btn-secondary justify-start px-3.5 py-2 text-left"
                    onClick={() => { setLoginId(a.email); setPassword(a.password); setError(''); }}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Login;
