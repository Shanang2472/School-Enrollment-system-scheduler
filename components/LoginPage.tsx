import React, { useState } from 'react';
import { db } from '../db';

interface LoginPageProps {
  onLogin: (user: { id: string; username: string; role: string }) => void;
  systemName?: string;
  systemTagline?: string;
  systemLogo?: string;
}

const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  systemName = 'SchoolSync',
  systemTagline = 'Enterprise Management Suite',
  systemLogo,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success'>('idle');

  const logoInitial = systemName.charAt(0);
  const resolvedLogo = systemLogo
    ? systemLogo.startsWith('../')
      ? systemLogo.replace('../', '')
      : systemLogo
    : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatus('loading');

    try {
      const response = await db.login(username, password);
      setStatus('success');
      setTimeout(() => {
        onLogin(response.user);
      }, 300);
    } catch (loginError: any) {
      setError(loginError.message.replace(/^API error:\s*/, '') || 'Unable to sign in');
      setStatus('idle');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden">
      {/* Subtle architectural grid */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
          backgroundSize: '32px 32px',
        }}
      />

      <div className="w-full max-w-sm relative z-10 animate-in fade-in">
        <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="px-6 pt-6 pb-5 border-b border-slate-800 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-base flex-shrink-0 overflow-hidden">
              {resolvedLogo ? (
                <img src={resolvedLogo} alt="Logo" className="w-full h-full object-cover" />
              ) : (
                logoInitial
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-white tracking-tight truncate">{systemName}</h1>
              <p className="text-xs text-slate-400 truncate">{systemTagline}</p>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="bg-rose-950/60 text-rose-300 text-xs px-3 py-2.5 rounded-md border border-rose-500/30 font-medium flex items-center gap-2">
                <svg className="w-4 h-4 flex-shrink-0 text-rose-400" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-md outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 text-white text-sm font-medium placeholder-slate-600 transition-colors"
                placeholder="Enter username"
                disabled={status !== 'idle'}
                required
                autoFocus
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-md outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 text-white text-sm font-medium placeholder-slate-600 transition-colors"
                placeholder="••••••••"
                disabled={status !== 'idle'}
                required
              />
            </div>

            <button
              type="submit"
              disabled={status !== 'idle'}
              className={`w-full py-2.5 rounded-md font-semibold text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-2 ${
                status === 'success'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-blue-600 hover:bg-blue-500 text-white'
              } disabled:opacity-70`}
            >
              {status === 'loading' && (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              )}
              <span>
                {status === 'loading' ? 'Authenticating...' : status === 'success' ? 'Session Verified' : 'Sign In'}
              </span>
            </button>
          </form>

          {/* Footer */}
          <div className="px-6 py-3 bg-slate-950/60 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
            <span>DepEd SF5 &amp; SF7 Console</span>
            <span className="flex items-center gap-1.5 text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Secure Auth
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
