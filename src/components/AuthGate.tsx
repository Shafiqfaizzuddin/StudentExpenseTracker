import { useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AlertCircle, Receipt, ShieldCheck, Wallet } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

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
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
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

  const handleSignOut = async () => {
    setAuthError(null);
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
                <span>Your ledger is stored privately under your signed-in Google account.</span>
              </div>
            </div>
          </section>

          <section className="lg:col-span-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-5">
              <div className="space-y-1.5">
                <h2 className="text-xl font-bold text-slate-900">Sign in to your ledger</h2>
                <p className="text-sm text-slate-600">
                  Use your Google account to save and sync your expenses across devices.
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

              <p className="text-xs text-slate-500 leading-relaxed">
                Email and password sign-in is planned after receipt scanning and spending insights are complete.
              </p>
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

  return <>{children({ user, onSignOut: handleSignOut, signingOut })}</>;
}
