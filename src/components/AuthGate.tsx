import React, { useState } from 'react';
import { useAuth } from '../lib/auth';
import { LogIn, UserPlus, Mail, Lock, User as UserIcon, Database, ShieldCheck, Zap } from 'lucide-react';

/**
 * Sign-in / sign-up gate shown when the database is configured but no user is
 * logged in. If Supabase isn't configured at all, the app keeps working in
 * demo mode — the gate is only rendered when a real identity is possible.
 */
export function AuthGate() {
  const { signIn, signUp, signInAsGuest } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleGuest = () => void signInAsGuest();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error: err } = await signIn(email.trim(), password);
        if (err) setError(err);
      } else {
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setBusy(false);
          return;
        }
        const { error: err, needsConfirmation } = await signUp(email.trim(), password, name.trim());
        if (err) {
          setError(err);
        } else if (needsConfirmation) {
          setNotice('Account created — check your email for a confirmation link, then sign in here.');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const field = 'w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-white border border-[#e3e3e3] focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white';

  return (
    <div className="min-h-screen flex items-start justify-center p-4 pt-[38vh] pb-12">
      <div className="bg-white rounded-3xl border border-[#e3e3e3] shadow-sm p-6 sm:p-8 w-full max-w-md space-y-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-orange-500/10 rounded-xl border border-orange-500/25">
            <ShieldCheck className="w-6 h-6 text-stone-400" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#0a0a0a]">
              {mode === 'signin' ? 'Sign in to your account' : 'Create your account'}
            </h1>
            <p className="text-[11px] text-stone-400 leading-relaxed">
              Your orders, intake results, and consent records are tied to this identity.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <div className="relative">
              <label htmlFor="auth-name" className="sr-only">Full name</label>
              <UserIcon className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="auth-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                required
                placeholder="Full name"
                className={field}
              />
            </div>
          )}

          <div className="relative">
            <label htmlFor="auth-email" className="sr-only">Email</label>
            <Mail className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
              placeholder="you@example.com"
              className={field}
            />
          </div>

          <div className="relative">
            <label htmlFor="auth-password" className="sr-only">Password</label>
            <Lock className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              required
              placeholder={mode === 'signup' ? 'Password (min 6 characters)' : 'Password'}
              className={field}
            />
          </div>

          {error && (
            <p role="alert" className="text-[11px] text-red-600 font-bold p-2.5 rounded-lg border border-red-500/25 bg-red-500/10">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-[11px] text-emerald-700 font-semibold p-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10">
              {notice}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="btn-ink w-full py-2.5 text-xs inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2"
          >
            {mode === 'signin'
              ? <><LogIn className="w-4 h-4" aria-hidden="true" /> {busy ? 'Signing in…' : 'Sign in'}</>
              : <><UserPlus className="w-4 h-4" aria-hidden="true" /> {busy ? 'Creating…' : 'Create account'}</>}
          </button>
        </form>

        <button
          onClick={handleGuest}
          disabled={busy}
          className="w-full py-3 rounded-xl bg-[#0a0a0a] hover:bg-[#e2452a] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2"
        >
          <Zap className="w-4 h-4" aria-hidden="true" />
          {busy ? 'Entering…' : 'Try a fictional demo profile'}
        </button>

        <button
          type="button"
          onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(null); setNotice(null); }}
          className="w-full text-[11px] font-semibold text-stone-400 hover:text-[#0a0a0a] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded"
        >
          {mode === 'signin' ? 'No account yet? Create one' : 'Already have an account? Sign in'}
        </button>

        {mode === 'signin' && (
          <a
            href="mailto:jasmelacosta@gmail.com?subject=CuasarX%20password%20reset"
            className="block text-center text-[11px] font-semibold text-stone-400 hover:text-[#0a0a0a] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            Forgot your password? Write to us and we will reset it.
          </a>
        )}

        <p className="text-[10px] text-stone-400 flex items-start gap-1.5 p-2.5 rounded-lg bg-white border border-[#e3e3e3]">
          <Database className="w-3 h-3 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <span>Your account is protected: information is sent over an encrypted connection, and each member can only ever see their own information.</span>
        </p>
      </div>
    </div>
  );
}
