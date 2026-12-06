import React, { useState } from 'react';
import { db } from '../db';

interface LoginPageProps {
  onLogin: (user: { id: string; username: string; role: string }) => void;
  onBack?: () => void;
  systemName?: string;
  systemTagline?: string;
  systemLogo?: string;
}

const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  onBack,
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
    <main className="login-shell">
      <section className="login-story" aria-label={`${systemName} introduction`}>
        <div className="login-story-top">
          <div className="login-brand-mark" aria-hidden="true">
            {resolvedLogo ? (
              <img src={resolvedLogo} alt="" />
            ) : (
              <span>{logoInitial}</span>
            )}
          </div>
          <div className="login-brand-copy">
            <span className="login-brand-name">{systemName}</span>
            <span className="login-brand-tagline">{systemTagline}</span>
          </div>
          <span className="login-edition">INSTITUTIONAL PLATFORM / 01</span>
        </div>

        <div className="login-story-content">
          <p className="login-eyebrow"><span /> ACADEMIC ENTERPRISE, REFINED</p>
          <h1>A better view.<br /><em>Of what matters.</em></h1>
          <p className="login-story-description">
            Bring enrollment, academics, and school operations together in one considered workspace.
          </p>

          <div className="login-illustration" aria-hidden="true">
            <div className="login-illustration-grid" />
            <svg className="login-campus-art" viewBox="0 0 640 330" fill="none">
              <path d="M42 286H598" stroke="#D6C08F" strokeOpacity=".52" />
              <path d="M102 286V173L320 79L538 173V286" fill="#F4F3EE" fillOpacity=".06" stroke="#F4F3EE" strokeOpacity=".82" strokeWidth="2" />
              <path d="M82 176L320 69L558 176" stroke="#D6C08F" strokeWidth="2" strokeLinejoin="round" />
              <path d="M115 171H525M115 278H525" stroke="#F4F3EE" strokeOpacity=".58" />
              <path d="M145 178V278M214 178V278M283 178V278M352 178V278M421 178V278M490 178V278" stroke="#D6C08F" strokeOpacity=".84" strokeWidth="3" />
              <path d="M131 286V171M203 286V171M276 286V171M349 286V171M422 286V171M495 286V171" stroke="#F4F3EE" strokeOpacity=".18" />
              <path d="M293 286V238C293 222.536 305.536 210 321 210C336.464 210 349 222.536 349 238V286" stroke="#D6C08F" strokeWidth="2" />
              <path d="M306 286V239C306 230.716 312.716 224 321 224C329.284 224 336 230.716 336 239V286" stroke="#F4F3EE" strokeOpacity=".54" />
              <path d="M297 69L320 46L343 69M308 48V35H332V48" stroke="#D6C08F" strokeWidth="2" strokeLinejoin="round" />
              <path d="M77 286V194M563 286V194M67 194H91M551 194H575" stroke="#F4F3EE" strokeOpacity=".4" />
              <circle cx="320" cy="137" r="16" stroke="#D6C08F" strokeOpacity=".86" strokeWidth="1.5" />
              <path d="M320 125V149M308 137H332M311.5 128.5L328.5 145.5M328.5 128.5L311.5 145.5" stroke="#D6C08F" strokeOpacity=".78" strokeWidth="1" />
              <path d="M55 301H585" stroke="#F4F3EE" strokeOpacity=".12" />
            </svg>
            <div className="login-art-caption">
              <span className="login-art-caption-index">ACADEMIC OPERATIONS</span>
              <span>One institution. One clear picture.</span>
            </div>
            <div className="login-art-note">
              <span className="login-art-note-icon" aria-hidden="true">✦</span>
              <span><strong>Built around</strong><br />the work of learning.</span>
            </div>
          </div>
        </div>

        <div className="login-story-footer">
          <span>DESIGNED FOR THE PEOPLE BEHIND EVERY CLASSROOM</span>
          <span>EST. FOR EDUCATION</span>
        </div>
      </section>

      <section className="login-panel" aria-label="Sign in">
        <div className="login-panel-inner">
          {onBack && (
            <button type="button" className="login-back-link" onClick={onBack}>
              <span aria-hidden="true">←</span> Back to platform overview
            </button>
          )}
          <div className="login-access-label">
            <span className="login-access-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none">
                <path d="M5.75 8.5V6.25a4.25 4.25 0 0 1 8.5 0V8.5M4.5 8.5h11v8h-11v-8Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="10" cy="12.25" r="1" fill="currentColor" />
              </svg>
            </span>
            <span>SECURE PORTAL</span>
          </div>

          <div className="login-heading">
            <p className="login-form-kicker">INSTITUTIONAL ACCESS</p>
            <h2>Welcome back.</h2>
            <p>Sign in with your school account to continue.</p>
          </div>

          <form onSubmit={handleSubmit} className="login-form">
            {error && (
              <div className="login-error" role="alert">
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M10 6.5v4M10 13.5h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <span>{error}</span>
              </div>
            )}

            <div className="login-field">
              <label htmlFor="login-username">Username</label>
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your username"
                autoComplete="username"
                disabled={status !== 'idle'}
                required
                autoFocus
              />
            </div>

            <div className="login-field">
              <label htmlFor="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                disabled={status !== 'idle'}
                required
              />
            </div>

            <button type="submit" disabled={status !== 'idle'} className={`login-submit${status === 'success' ? ' is-success' : ''}`}>
              {status === 'loading' && <span className="login-spinner" aria-hidden="true" />}
              <span>
                {status === 'loading' ? 'Authenticating...' : status === 'success' ? 'Session verified' : 'Sign in to your account'}
              </span>
              {status === 'idle' && <span className="login-submit-arrow" aria-hidden="true">→</span>}
            </button>
          </form>

          <div className="login-assistance">
            <span className="login-assistance-line" />
            <p>Need access? <span>Contact your system administrator.</span></p>
          </div>

          <footer className="login-panel-footer">
            <span>© {new Date().getFullYear()} {systemName}</span>
            <span className="login-system-status"><i /> SYSTEM OPERATIONAL</span>
          </footer>
        </div>
      </section>
    </main>
  );
};

export default LoginPage;
