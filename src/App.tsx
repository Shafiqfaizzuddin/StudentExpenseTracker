import { AuthGate } from './components/AuthGate';
import { Dashboard } from './components/Dashboard';
import { ErrorBoundary } from './components/ErrorBoundary';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthGate>
        {({ user, onSignOut, signingOut }) => (
          <Dashboard user={user} onSignOut={onSignOut} signingOut={signingOut} />
        )}
      </AuthGate>
    </ErrorBoundary>
  );
}
