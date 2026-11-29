import { LogOut, Plus } from 'lucide-react';
import type { User } from 'firebase/auth';

interface TopBarProps {
  user: User;
  onAddExpense: () => void;
  onSignOut: () => void;
  signingOut: boolean;
}

export function TopBar({ user, onAddExpense, onSignOut, signingOut }: TopBarProps) {
  const displayName = user.displayName?.trim() || user.email || 'Student';

  return (
    <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
        <a
          href="/"
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          Student Expense Tracker
        </a>

        <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
          <span>Malaysia Time (MYT)</span>
          <span aria-hidden="true">·</span>
          <span>MYR Ledger</span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <span className="hidden sm:inline-block text-xs text-slate-600 max-w-[160px] truncate">
            {displayName}
          </span>

          <button
            type="button"
            onClick={onSignOut}
            disabled={signingOut}
            aria-label="Sign out"
            className="min-h-[40px] sm:min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{signingOut ? 'Signing out...' : 'Sign out'}</span>
          </button>

          <button
            type="button"
            onClick={onAddExpense}
            className="hidden sm:inline-flex min-h-[38px] px-4 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 transition-colors items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add expense</span>
          </button>
        </div>
      </div>
    </header>
  );
}
