import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { AlertCircle, Receipt, ShieldCheck, Wallet } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { friendlyAuthError } from '../utils/authErrors';

interface AuthGateProps {
  children: (props: {
    user: User;
    onSignOut: () => Promise<void>;
    signingOut: boolean;
  }) => ReactNode;
}

export function AuthGate({ children }: AuthGateProps) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [emailMode, setEmailMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setEmailVerified(Boolean(nextUser?.emailVerified));
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in was cancelled before completing.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'This domain is not yet authorized in Firebase Authentication. Add this host to Authorized Domains in Firebase Console.'
        );
      } else {
        setAuthError(
          error instanceof Error ? error.message : 'Unable to sign in with Google right now.'
        );
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    const normalizedEmail = email.trim();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setAuthError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setAuthError('Use a password with at least 6 characters.');
      return;
    }
    if (emailMode === 'register' && password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setSigningIn(true);
    try {
      if (emailMode === 'register') {
        const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
        await sendEmailVerification(credential.user);
        setAuthNotice('Verification email sent. Open the link in your email, then return here.');
      } else {
        await signInWithEmailAndPassword(auth, normalizedEmail, password);
      }
      setPassword('');
      setConfirmPassword('');
    } catch (error) {
      setAuthError(friendlyAuthError(error, emailMode));
    } finally {
      setSigningIn(false);
    }
  };

  const handleResetPassword = async () => {
    setAuthError(null);
    setAuthNotice(null);
    const normalizedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setAuthError('Enter your email address first, then request a reset link.');
      return;
    }
    setSigningIn(true);
    try {
      await sendPasswordResetEmail(auth, normalizedEmail);
      setAuthNotice('If this email has an account, a password reset link has been sent.');
    } catch (error) {
      setAuthError(friendlyAuthError(error, 'reset'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!user) return;
    setAuthError(null);
    setSigningIn(true);
    try {
      await reload(user);
      await user.getIdToken(true);
      setEmailVerified(user.emailVerified);
      if (!user.emailVerified) setAuthNotice('Email is not verified yet. Open the link we sent, then check again.');
    } catch (error) {
      setAuthError(friendlyAuthError(error, 'verify'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setAuthError(null);
    setSigningIn(true);
    try {
      await sendEmailVerification(user);
      setAuthNotice('A new verification email has been sent.');
    } catch (error) {
      setAuthError(friendlyAuthError(error, 'verify'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    setAuthNotice(null);
    setSigningOut(true);
    try {
      await signOut(auth);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Failed to sign out.');
    } finally {
      setSigningOut(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="h-5 w-40 bg-slate-200 rounded animate-pulse" />
          <div className="h-8 w-64 bg-slate-100 rounded animate-pulse" />
          <div className="h-12 w-full bg-slate-100 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (user && !emailVerified) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <section className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5" aria-labelledby="verify-title">
          <div className="space-y-2">
            <h1 id="verify-title" className="text-xl font-bold text-slate-900">Verify your email</h1>
            <p className="text-sm text-slate-600">We sent a verification link to {user.email}. Verify it to access your private expenses.</p>
          </div>
          {authError && <p role="alert" className="text-sm text-rose-700">{authError}</p>}
          {authNotice && <p role="status" className="text-sm text-teal-800">{authNotice}</p>}
          <button type="button" onClick={handleCheckVerification} disabled={signingIn}
            className="w-full min-h-[44px] rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60 cursor-pointer">
            {signingIn ? 'Checking...' : 'I verified my email'}
          </button>
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <button type="button" onClick={handleResendVerification} disabled={signingIn}
              className="text-teal-800 underline underline-offset-2 disabled:opacity-60 cursor-pointer">Resend email</button>
            <button type="button" onClick={handleSignOut} disabled={signingOut}
              className="text-slate-600 underline underline-offset-2 disabled:opacity-60 cursor-pointer">Sign out</button>
          </div>
        </section>
      </main>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-between px-4 py-8 sm:px-6 lg:px-8">
        <header className="max-w-4xl w-full mx-auto flex items-center justify-between gap-4">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Student Expense Tracker
          </span>
          <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
            MYR · Asia/Kuala_Lumpur
          </span>
        </header>

        <main className="max-w-4xl w-full mx-auto my-auto py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <section className="lg:col-span-7 space-y-5">
            <p className="text-xs font-medium text-teal-700 tracking-wide">
              Campus Spending Ledger
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.015em] text-slate-900 leading-tight [text-wrap:balance]">
              Track every ringgit you spend on campus.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Built for Malaysian university students to log daily expenses in MYR,
              record shared meals, and monitor Today, This Week, and This Month totals
              in Malaysia time.
            </p>

            <div className="pt-2 space-y-3 border-t border-slate-200/80 text-sm text-slate-600">
              <div className="flex items-start gap-3">
                <Wallet className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
                <span>Exact MYR tracking down to the sen across Food, Transport, Study, Shopping, and Other.</span>
              </div>
              <div className="flex items-start gap-3">
                <Receipt className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
                <span>Reusable expense entry supporting cash, card, DuitNow, and optional line items.</span>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
                <span>Your ledger is stored privately under your signed-in account.</span>
              </div>
            </div>
          </section>

          <section className="lg:col-span-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-5">
              <div className="space-y-1.5">
                <h2 className="text-xl font-bold text-slate-900">Sign in to your ledger</h2>
                <p className="text-sm text-slate-600">
                  Use Google or an email and password to save and sync your expenses.
                </p>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs leading-relaxed flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{authError}</span>
                </div>
              )}
              {authNotice && <p role="status" className="text-xs text-teal-800">{authNotice}</p>}

              <div className="space-y-4">
                <div className="flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Email account action">
                  {(['login', 'register'] as const).map((mode) => (
                    <button key={mode} type="button" aria-pressed={emailMode === mode}
                      onClick={() => { setEmailMode(mode); setAuthError(null); setAuthNotice(null); }}
                      className={`flex-1 min-h-[40px] rounded-lg text-sm font-semibold cursor-pointer ${emailMode === mode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
                      {mode === 'login' ? 'Sign in' : 'Create account'}
                    </button>
                  ))}
                </div>
                <form onSubmit={handleEmailSubmit} className="space-y-3" noValidate>
                  <div>
                    <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 mb-1.5">Email</label>
                    <input id="auth-email" type="email" autoComplete="email" value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15" />
                  </div>
                  <div>
                    <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                    <input id="auth-password" type="password" autoComplete={emailMode === 'register' ? 'new-password' : 'current-password'} value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15" />
                  </div>
                  {emailMode === 'register' && <div>
                    <label htmlFor="auth-confirm-password" className="block text-xs font-semibold text-slate-700 mb-1.5">Confirm password</label>
                    <input id="auth-confirm-password" type="password" autoComplete="new-password" value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15" />
                  </div>}
                  <button type="submit" disabled={signingIn}
                    className="w-full min-h-[44px] rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60 cursor-pointer">
                    {signingIn ? 'Please wait...' : emailMode === 'register' ? 'Create account' : 'Sign in with email'}
                  </button>
                </form>
                {emailMode === 'login' && <button type="button" onClick={handleResetPassword} disabled={signingIn}
                  className="text-xs text-teal-800 underline underline-offset-2 disabled:opacity-60 cursor-pointer">Forgot password?</button>}
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />or<span className="h-px flex-1 bg-slate-200" /></div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 transition-colors flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
              >
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>

            </div>
          </section>
        </main>

        <footer className="max-w-4xl w-full mx-auto text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-200/70">
          <span>Student Expense Tracker</span>
          <span>Monday-start weeks · Asia/Kuala_Lumpur</span>
        </footer>
      </div>
    );
  }

  return <>
    {authError && <div role="alert" className="fixed top-16 right-4 z-50 max-w-sm rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 shadow-lg">{authError}</div>}
    {children({ user, onSignOut: handleSignOut, signingOut })}
  </>;
}
