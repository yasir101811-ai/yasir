export function getGoogleSignInErrorMessage(error: unknown): string {
  const candidate = error as { code?: unknown; message?: unknown } | null;
  const code = typeof candidate?.code === 'string' ? candidate.code : '';
  const fallback = typeof candidate?.message === 'string' && candidate.message.trim()
    ? candidate.message.trim().slice(0, 240)
    : 'Google Sign-In failed. Please try again.';

  switch (code) {
    case 'auth/unauthorized-domain':
      return 'This website domain is not authorized in Firebase Authentication. Add the current domain to Firebase Console → Authentication → Settings → Authorized domains, then reload.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in window. Allow pop-ups for this website and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was closed before completion. Select “Sign in with Google” to try again.';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is disabled for this Firebase project. Enable the Google provider in Firebase Authentication settings.';
    case 'auth/network-request-failed':
      return 'The sign-in request could not reach Firebase. Check your internet connection and try again.';
    case 'auth/too-many-requests':
      return 'Firebase temporarily limited sign-in attempts. Wait a little and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Sign in with the original method.';
    default:
      return fallback;
  }
}
