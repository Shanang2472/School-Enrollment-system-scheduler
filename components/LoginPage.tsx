
import React, { useState, useEffect } from 'react';

interface LoginPageProps {
  onLogin: (username: string) => void;
  systemName?: string;
  systemTagline?: string;
  systemLogo?: string;
}

const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  systemName = 'SchoolSync',
  systemTagline = 'Management Portal',
  systemLogo
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success'>('idle');
  const [mounted, setMounted] = useState(false);

  const logoInitial = systemName.charAt(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatus('loading');

    setTimeout(() => {
      if (username === 'admin' && password === 'password') {
        setStatus('success');
        setTimeout(() => {
          onLogin(username);
        }, 800);
      } else {
        setError('Invalid credentials. Hint: admin / password');
        setStatus('idle');
      }
    }, 1500);
  };

  return (
    <div className="min-h-screen bg-[#020617] flex items-center justify-center p-6 relative overflow-hidden font-['Inter']">
      {/* Animated Mesh Background */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-blue-600/30 blur-[120px] rounded-full animate-[pulse_8s_infinite_alternate]"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-indigo-600/20 blur-[120px] rounded-full animate-[pulse_10s_infinite_alternate_reverse]"></div>
        <div className="absolute top-[20%] right-[10%] w-[30%] h-[30%] bg-sky-500/10 blur-[100px] rounded-full animate-[pulse_12s_infinite]"></div>
      </div>

      <div
        className={`max-w-[440px] w-full transition-all duration-1000 transform ${mounted ? 'translate-y-0 opacity-100' : 'translate-y-12 opacity-0'
          }`}
      >
        {/* Main Card */}
        <div className="bg-white/5 backdrop-blur-2xl rounded-[2.5rem] shadow-[0_32px_64px_-16px_rgba(0,0,0,0.5)] border border-white/10 overflow-hidden relative">

          {/* Header Section */}
          <div className="p-10 pb-4 text-center">
            <div className="inline-flex relative group">
              <div className="absolute inset-0 bg-blue-500 blur-2xl opacity-20 group-hover:opacity-40 transition-opacity duration-500"></div>
              <div className="bg-gradient-to-br from-blue-500 to-indigo-600 w-20 h-20 rounded-3xl flex items-center justify-center text-white shadow-2xl relative z-10 transform group-hover:scale-110 group-hover:rotate-3 transition-all duration-500 overflow-hidden">
                {systemLogo ? (
                  <img src={systemLogo.startsWith('../') ? systemLogo.replace('../', '') : systemLogo} alt="Logo" className="w-full h-full object-cover" />
                ) : (
                  <span className="font-black text-4xl tracking-tighter italic">{logoInitial}</span>
                )}
              </div>
            </div>

            <div className={`mt-8 transition-all duration-700 delay-300 ${mounted ? 'opacity-100' : 'opacity-0'}`}>
              <h1 className="text-3xl font-black text-white tracking-tight uppercase tracking-[0.1em]">
                {systemName}
              </h1>
              <p className="text-slate-400 text-sm font-medium mt-2">{systemTagline}</p>
            </div>
          </div>

          {/* Form Section */}
          <form onSubmit={handleSubmit} className="p-10 pt-6 space-y-6">
            {error && (
              <div className="bg-red-500/10 text-red-400 text-xs p-4 rounded-2xl border border-red-500/20 font-bold flex items-center space-x-3 animate-[shake_0.5s_ease-in-out]">
                <svg className="w-5 h-5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
                <span>{error}</span>
              </div>
            )}

            <div className={`space-y-2 transition-all duration-700 delay-500 ${mounted ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'}`}>
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.25em] ml-1">Username</label>
              <div className="relative group">
                <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-blue-400 transition-colors">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-14 pr-6 py-4.5 bg-white/5 border border-white/10 rounded-2xl outline-none focus:border-blue-500/50 focus:bg-white/10 focus:ring-4 focus:ring-blue-500/10 transition-all text-white text-sm font-medium placeholder-slate-600"
                  placeholder="admin"
                  disabled={status !== 'idle'}
                  required
                />
              </div>
            </div>

            <div className={`space-y-2 transition-all duration-700 delay-700 ${mounted ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'}`}>
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.25em] ml-1">Password</label>
              <div className="relative group">
                <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-blue-400 transition-colors">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                </span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-14 pr-6 py-4.5 bg-white/5 border border-white/10 rounded-2xl outline-none focus:border-blue-500/50 focus:bg-white/10 focus:ring-4 focus:ring-blue-500/10 transition-all text-white text-sm font-medium placeholder-slate-600"
                  placeholder="••••••••"
                  disabled={status !== 'idle'}
                  required
                />
              </div>
            </div>

            <div className={`pt-4 transition-all duration-700 delay-1000 ${mounted ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'}`}>
              <button
                type="submit"
                disabled={status !== 'idle'}
                className={`w-full py-5 rounded-2xl font-black text-sm uppercase tracking-widest shadow-2xl transition-all duration-500 transform active:scale-[0.97] flex items-center justify-center space-x-3 overflow-hidden group relative ${status === 'success'
                    ? 'bg-emerald-500 text-white shadow-emerald-500/40'
                    : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-600/40'
                  } ${status === 'loading' ? 'cursor-wait' : ''}`}
              >
                {/* Shine Effect */}
                <div className="absolute inset-0 w-1/2 h-full bg-white/10 skew-x-[-25deg] -translate-x-full group-hover:translate-x-[250%] transition-transform duration-1000 ease-in-out"></div>

                {status === 'loading' && (
                  <div className="w-5 h-5 border-3 border-white/30 border-t-white rounded-full animate-spin"></div>
                )}
                {status === 'success' && (
                  <svg className="w-6 h-6 animate-[bounce_0.5s_infinite]" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                )}
                <span className="relative z-10">
                  {status === 'loading' ? 'Verifying...' : status === 'success' ? 'Welcome Back' : 'Access Dashboard'}
                </span>
              </button>
            </div>
          </form>

          {/* Footer Info */}
          <div className="p-8 bg-black/20 border-t border-white/5 text-center">
            <p className="text-[9px] text-slate-500 font-bold uppercase tracking-[0.4em] leading-loose">
              Security Protocol: Active<br />
              Cloud Verification Enabled
            </p>
          </div>
        </div>

        {/* External Links */}
        <div className={`mt-8 flex justify-center space-x-8 transition-all duration-1000 delay-[1200ms] ${mounted ? 'opacity-100' : 'opacity-0'}`}>
          <a href="#" className="text-xs font-bold text-slate-500 hover:text-blue-400 transition-colors uppercase tracking-widest">Help Center</a>
          <a href="#" className="text-xs font-bold text-slate-500 hover:text-blue-400 transition-colors uppercase tracking-widest">Privacy Policy</a>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{
        __html: `
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-8px); }
          75% { transform: translateX(8px); }
        }
        input:-webkit-autofill,
        input:-webkit-autofill:hover, 
        input:-webkit-autofill:focus {
          -webkit-text-fill-color: white;
          -webkit-box-shadow: 0 0 0px 1000px #1e293b inset;
          transition: background-color 5000s ease-in-out 0s;
        }
        .py-4.5 { padding-top: 1.125rem; padding-bottom: 1.125rem; }
      `}} />
    </div>
  );
};

export default LoginPage;
