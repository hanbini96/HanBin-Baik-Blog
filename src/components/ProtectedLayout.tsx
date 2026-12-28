import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { authRedirectUrl } from '../lib/authRedirect';
import { useAuth } from '../lib/useAuth';
import ErrorBoundary from './ErrorBoundary';

interface ProtectedLayoutProps {
  children: React.ReactNode;
}

export default function ProtectedLayout({ children }: ProtectedLayoutProps) {
  const { session, loading, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  const handleLogin = async () => {
    setLoginError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: loginEmail,
      options: { emailRedirectTo: authRedirectUrl() },
    });
    if (error) {
      setLoginError(error.message || 'Could not send the link. Please try again.');
    } else {
      setSent(true);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-lg text-ink-muted">Loading...</div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="card w-full max-w-md p-8">
          <h1 className="text-heading mb-6">Editor Access</h1>
          {sent ? (
            <div className="text-center">
              <p className="text-ink-muted mb-4">
                Check your email for the magic link to sign in.
              </p>
              <button
                onClick={() => setSent(false)}
                className="inline-link text-sm"
              >
                Try a different email
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <input
                type="email"
                placeholder="your@email.com"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="field w-full"
              />
              <button
                onClick={handleLogin}
                disabled={!loginEmail}
                className="btn btn-primary w-full"
              >
                Send Magic Link
              </button>
              {loginError && (
                <p role="alert" className="text-sm text-danger">
                  {loginError}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <div>
        <div className="sticky top-0 z-10 border-b bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 py-4">
            <h1 className="text-title">Editor</h1>
            <div className="flex items-center gap-4">
              <span className="text-sm text-ink-muted">{session.user?.email}</span>
              <button
                onClick={logout}
                className="btn btn-outline"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
        <div className="py-8">{children}</div>
      </div>
    </ErrorBoundary>
  );
}
