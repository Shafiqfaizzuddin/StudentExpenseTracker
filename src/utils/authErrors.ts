export function friendlyAuthError(error: unknown, action: 'login' | 'register' | 'verify' | 'reset'): string {
  const code = error && typeof error === 'object' && 'code' in error
    ? String((error as { code: unknown }).code) : '';
  switch (code) {
    case 'auth/invalid-email': return 'Enter a valid email address.';
    case 'auth/weak-password': return 'Use a password with at least 6 characters.';
    case 'auth/email-already-in-use': return 'An account already uses this email. Sign in instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found': return 'Email or password is incorrect.';
    case 'auth/too-many-requests': return 'Too many attempts. Wait a little and try again.';
    case 'auth/operation-not-allowed': return 'Email/password sign-in is not enabled for this Firebase project yet.';
    case 'auth/network-request-failed': return 'Could not reach Firebase. Check your connection and try again.';
    default:
      return action === 'register' ? 'Could not create your account. Please try again.'
        : action === 'verify' ? 'Could not check email verification. Please try again.'
        : action === 'reset' ? 'Could not send a reset email. Please try again.'
        : 'Could not sign in. Please try again.';
  }
}
