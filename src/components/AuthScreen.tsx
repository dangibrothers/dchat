import React, { useEffect, useState } from 'react';
import {
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { isUsernameAvailable, saveUserProfile } from '../services/relayService';
import {
  hashEmail,
  isValidEmail,
  isValidUsername,
  normalizeUsername,
  stripAvatarExif,
} from '../utils/stripExif';
import type { UserProfile } from '../types';
import { Avatar } from './Avatar';

interface AuthScreenProps {
  firebaseUser: User | null;
  needsProfile: boolean;
  onProfileCompleted: (profile: UserProfile) => void;
  isInstalled?: boolean;
  onInstallApp?: () => void;
}

type AuthMode = 'login' | 'signup' | 'reset';
type ResetStep = 'email' | 'otp' | 'password';

const GoogleLogo = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

export const AuthScreen: React.FC<AuthScreenProps> = ({
  firebaseUser,
  needsProfile,
  onProfileCompleted,
  isInstalled,
  onInstallApp,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [showOpenInBrowser, setShowOpenInBrowser] = useState(false);

  // 3-step Email OTP Password Reset state (NO email link!)
  const [resetStep, setResetStep] = useState<ResetStep>('email');
  const [resetOtp, setResetOtp] = useState('');
  const [resetOtpToken, setResetOtpToken] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');

  // In-app Firebase email action link handling (?mode=resetPassword|verifyEmail&oobCode=...)
  const [actionMode, setActionMode] = useState<'none' | 'resetPassword' | 'verifyEmail'>('none');
  const [actionCode, setActionCode] = useState('');
  const [actionEmail, setActionEmail] = useState('');
  const [actionState, setActionState] = useState<'checking' | 'ready' | 'done' | 'invalid'>('checking');
  const [actionError, setActionError] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');

  // Profile onboarding state
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [about, setAbout] = useState('Private & encrypted on Dchat');
  const [photoURL, setPhotoURL] = useState('');

  const resetOtpFlow = () => {
    setResetStep('email');
    setResetOtp('');
    setResetOtpToken('');
    setResetToken('');
    setResetNewPassword('');
    setResetConfirmPassword('');
  };

  useEffect(() => {
    // Normalize 127.0.0.1 to localhost so Firebase Auth authorized domain matches
    if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
      const url = new URL(window.location.href);
      url.hostname = 'localhost';
      window.location.replace(url.toString());
    }
    if (typeof window !== 'undefined' && window.self !== window.top) {
      setShowOpenInBrowser(true);
    }

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const qMode = params.get('mode');
      const oob = params.get('oobCode');
      if (oob && (qMode === 'resetPassword' || qMode === 'verifyEmail')) {
        setActionMode(qMode);
        setActionCode(oob);
        setActionState('checking');
        if (qMode === 'resetPassword') {
          verifyPasswordResetCode(auth, oob)
            .then((resolvedEmail) => {
              setActionEmail(resolvedEmail);
              setActionState('ready');
            })
            .catch(() => {
              setActionState('invalid');
              setActionError('This link has expired or has already been used. Use Email OTP to reset your password.');
            });
        } else {
          applyActionCode(auth, oob)
            .then(() => {
              setActionState('done');
            })
            .catch(() => {
              setActionState('invalid');
              setActionError('This verification link has expired or has already been used.');
            });
        }
      }
    }
  }, []);

  const clearActionParams = () => {
    if (typeof window !== 'undefined') {
      const clean = new URL(window.location.href);
      clean.searchParams.delete('mode');
      clean.searchParams.delete('oobCode');
      clean.searchParams.delete('apiKey');
      clean.searchParams.delete('lang');
      clean.searchParams.delete('continueUrl');
      window.history.replaceState({}, '', clean.pathname + clean.search + clean.hash);
    }
    setActionMode('none');
    setActionCode('');
    setActionError('');
  };

  useEffect(() => {
    if (firebaseUser && needsProfile) {
      setDisplayName(firebaseUser.displayName || firebaseUser.email?.split('@')[0] || '');
      const suggested = normalizeUsername(firebaseUser.email?.split('@')[0] || 'dchatuser');
      setUsername(suggested.length >= 3 ? suggested : `${suggested}123`);
      setPhotoURL(firebaseUser.photoURL || '');
    }
  }, [firebaseUser, needsProfile]);

  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '';

  const getContinueSettings = () =>
    typeof window !== 'undefined' ? { url: window.location.origin } : undefined;

  const requestResetOtp = async (targetEmail: string) => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const resp = await fetch('/api/password-reset/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.otpToken) {
        setError(data?.error || 'Could not send code right now.');
        return;
      }
      setResetOtpToken(data.otpToken);
      setResetStep('otp');
      setResetOtp('');
      setNotice(`6-digit OTP sent to ${targetEmail}. Check your inbox (and spam folder).`);
    } catch {
      setError('Could not connect. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setShowOpenInBrowser(true);
        setError('Popup sign-in was blocked or cancelled. Use the "Open in Browser to Sign In" link below or try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const trimmedEmail = email.trim().toLowerCase();
    if (!isValidEmail(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      if (resetStep === 'email') {
        await requestResetOtp(trimmedEmail);
        return;
      }
      if (resetStep === 'otp') {
        if (!/^\d{6}$/.test(resetOtp.trim())) {
          setError('Enter the 6-digit OTP sent to your email.');
          return;
        }
        setLoading(true);
        try {
          const resp = await fetch('/api/password-reset/verify-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: trimmedEmail,
              code: resetOtp.trim(),
              otpToken: resetOtpToken,
            }),
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data?.resetToken) {
            setError(data?.error || 'Incorrect or expired OTP.');
            return;
          }
          setResetToken(data.resetToken);
          setResetStep('password');
          setNotice('OTP verified! Now set your new password.');
        } catch {
          setError('Could not verify OTP. Please try again.');
        } finally {
          setLoading(false);
        }
        return;
      }
      // Step 3: Set new password
      if (resetNewPassword.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (resetNewPassword !== resetConfirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        const resp = await fetch('/api/password-reset/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: trimmedEmail,
            resetToken,
            newPassword: resetNewPassword,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          setError(data?.error || 'Could not update password.');
          return;
        }
        setPassword('');
        setConfirmPassword('');
        resetOtpFlow();
        setMode('login');
        setNotice('Password updated! You can now sign in with your new password.');
      } catch {
        setError('Could not update password. Please try again.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        sendEmailVerification(cred.user, getContinueSettings()).catch(() => {});
        setNotice('Account created! A verification email has been sent.');
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      }
    } catch (err: unknown) {
      const msg = (err as { code?: string; message?: string })?.code || '';
      if (msg === 'auth/operation-not-allowed') {
        setError(
          'Email/Password sign-in is not enabled yet. Please use "Sign in with Google".'
        );
      } else if (msg === 'auth/invalid-credential' || msg === 'auth/wrong-password') {
        setError('Incorrect email or password.');
      } else if (msg === 'auth/email-already-in-use') {
        setError('An account with this email already exists. Try signing in instead.');
      } else if (msg === 'auth/user-not-found') {
        setError('No account found with this email.');
      } else {
        setError(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const clean = await stripAvatarExif(file);
      setPhotoURL(clean);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process profile photo.');
    }
  };

  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.email) return;
    setError('');

    const cleanName = displayName.trim();
    const cleanUser = normalizeUsername(username);
    if (cleanName.length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }
    if (!isValidUsername(cleanUser)) {
      setError('Username must be 3–32 characters (letters, numbers, underscore only).');
      return;
    }

    setLoading(true);
    try {
      const available = await isUsernameAvailable(cleanUser, firebaseUser.uid);
      if (!available) {
        setError(`@${cleanUser} is already taken. Choose a different username.`);
        setLoading(false);
        return;
      }
      const profile: UserProfile = {
        uid: firebaseUser.uid,
        displayName: cleanName,
        username: cleanUser,
        email: firebaseUser.email.toLowerCase(),
        emailHash: await hashEmail(firebaseUser.email),
        photoURL: photoURL || '',
        about: about.trim().slice(0, 160),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await saveUserProfile(profile);
      onProfileCompleted(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile.');
    } finally {
      setLoading(false);
    }
  };

  // Step 0: In-app Password Reset / Email Verification Link Handler
  if (actionMode !== 'none') {
    return (
      <div className="h-full overflow-y-auto bg-[#f0f2f5] dark:bg-[#0b141a] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-[#111b21] rounded-3xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden animate-fade-up">
          <div className="px-6 py-5 dc-bg-gradient text-white flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              {actionMode === 'resetPassword' ? <Lock className="w-5 h-5" /> : <Mail className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight">
                {actionMode === 'resetPassword' ? 'Reset password' : 'Verify email'}
              </h1>
              <p className="text-[11px] text-white/85">Dchat · Dangi Brothers</p>
            </div>
          </div>

          <div className="p-6 space-y-4">
            {actionState === 'checking' && (
              <p className="text-sm text-center text-[#667781] dark:text-[#8696a0] py-4">
                Checking your link…
              </p>
            )}

            {actionState === 'ready' && actionMode === 'resetPassword' && (
              <form
                className="space-y-3.5"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setActionError('');
                  if (newResetPassword.length < 6) {
                    setActionError('Password must be at least 6 characters.');
                    return;
                  }
                  if (newResetPassword !== confirmResetPassword) {
                    setActionError('Passwords do not match.');
                    return;
                  }
                  setLoading(true);
                  try {
                    await confirmPasswordReset(auth, actionCode, newResetPassword);
                    setNotice('Password updated! You can now sign in with your new password.');
                    setMode('login');
                    clearActionParams();
                  } catch {
                    setActionState('invalid');
                    setActionError('This reset link expired or was already used. Request a fresh one below.');
                  } finally {
                    setLoading(false);
                  }
                }}
              >
                <p className="text-xs text-[#667781] dark:text-[#8696a0]">
                  Set a new password for <strong className="text-[#111b21] dark:text-[#e9edef]">{actionEmail}</strong>.
                </p>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newResetPassword}
                  onChange={(e) => setNewResetPassword(e.target.value)}
                  placeholder="New password (min 6 chars)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmResetPassword}
                  onChange={(e) => setConfirmResetPassword(e.target.value)}
                  placeholder="Confirm new password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                />
                {actionError && (
                  <div role="alert" className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">
                    {actionError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl dc-bg-primary text-white font-semibold text-sm disabled:opacity-60 transition"
                >
                  {loading ? 'Saving…' : 'Save new password'}
                </button>
              </form>
            )}

            {actionState === 'done' && (
              <div className="text-center space-y-3 py-2">
                <div className="w-12 h-12 mx-auto rounded-2xl dc-bg-soft dc-text-primary flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef]">
                  Email verified!
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    if (auth.currentUser) {
                      await auth.currentUser.reload().catch(() => {});
                      await auth.currentUser.getIdToken(true).catch(() => {});
                    }
                    clearActionParams();
                    window.location.reload();
                  }}
                  className="w-full py-2.5 rounded-xl dc-bg-primary text-white font-semibold text-sm transition"
                >
                  Continue to Dchat
                </button>
              </div>
            )}

            {actionState === 'invalid' && (
              <div className="space-y-3">
                <div role="alert" className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-xl px-3.5 py-2.5">
                  {actionError || 'This link has expired or has already been used.'}
                </div>
                {actionMode === 'resetPassword' && (
                  <button
                    type="button"
                    onClick={() => {
                      resetOtpFlow();
                      setMode('reset');
                      clearActionParams();
                    }}
                    className="w-full py-2.5 rounded-xl dc-bg-primary text-white font-semibold text-sm transition"
                  >
                    Reset password with Email OTP
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    clearActionParams();
                  }}
                  className="w-full py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] text-xs font-semibold"
                >
                  Back to Sign in
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Step 1b: Email Verification Gate (required by Firestore security rules)
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="h-full overflow-y-auto bg-[#f0f2f5] dark:bg-[#0b141a] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-[#111b21] rounded-2xl shadow-lg border border-[#e9edef] dark:border-[#222d34] p-6 sm:p-8 text-center animate-fade-up">
          <div className="w-14 h-14 mx-auto rounded-2xl dc-bg-soft dc-text-primary flex items-center justify-center mb-4">
            <Mail className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-[#111b21] dark:text-[#e9edef]">
            Verify your email
          </h1>
          <p className="text-sm text-[#667781] dark:text-[#8696a0] mt-2">
            We sent a verification link to{' '}
            <strong className="text-[#111b21] dark:text-[#e9edef]">{firebaseUser.email}</strong>.
            Open the link, then tap continue below.
          </p>

          {error && (
            <div role="alert" className="mt-4 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">
              {error}
            </div>
          )}
          {notice && (
            <div className="mt-4 text-xs dc-text-dark dc-bg-soft rounded-lg px-3 py-2">
              {notice}
            </div>
          )}

          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={async () => {
                setError('');
                setNotice('');
                setLoading(true);
                try {
                  await firebaseUser.reload();
                  await firebaseUser.getIdToken(true);
                  if (!auth.currentUser?.emailVerified) {
                    setError('Email is not verified yet. Please click the link in your inbox first.');
                  } else {
                    window.location.reload();
                  }
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Could not refresh verification status.');
                } finally {
                  setLoading(false);
                }
              }}
              className="w-full py-2.5 rounded-xl dc-bg-primary disabled:opacity-60 text-white font-semibold text-sm transition"
            >
              {loading ? 'Checking…' : 'I verified, continue'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={async () => {
                setError('');
                setNotice('');
                try {
                  await sendEmailVerification(firebaseUser);
                  setNotice('Verification email resent! Check your inbox and spam folder.');
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Could not resend email.');
                }
              }}
              className="w-full py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] font-medium text-sm"
            >
              Resend verification email
            </button>
            <button
              type="button"
              onClick={() => auth.signOut()}
              className="text-xs text-[#667781] dark:text-[#8696a0] hover:underline pt-1"
            >
              Use a different account
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Step 2: Minimal Profile Setup (DP, Display Name, unique @username)
  if (firebaseUser && needsProfile) {
    return (
      <div className="h-full overflow-y-auto bg-[#f0f2f5] dark:bg-[#0b141a] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-[#111b21] rounded-2xl shadow-lg border border-[#e9edef] dark:border-[#222d34] p-6 sm:p-8 animate-fade-up">
          <div className="flex items-center gap-2 dc-text-dark font-semibold text-sm mb-2">
            <ShieldCheck className="w-4 h-4" />
            <span>Almost ready</span>
          </div>
          <h1 className="text-2xl font-bold text-[#111b21] dark:text-[#e9edef]">
            Set up profile
          </h1>
          <p className="text-sm text-[#667781] dark:text-[#8696a0] mt-1">
            Add your photo, name, and username.
          </p>

          <form onSubmit={handleCompleteProfile} className="mt-6 space-y-5">
            <div className="flex flex-col items-center">
              <label className="relative cursor-pointer group">
                <Avatar src={photoURL} name={displayName || firebaseUser.email || 'U'} size="xl" />
                <span className="absolute bottom-0 right-0 w-9 h-9 rounded-full dc-bg-primary text-white flex items-center justify-center shadow-md transition">
                  <Camera className="w-4 h-4" />
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarUpload}
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#54656f] dark:text-[#8696a0] mb-1.5">
                Display Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#8696a0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your name"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#54656f] dark:text-[#8696a0] mb-1.5">
                Unique @username
              </label>
              <div className="relative">
                <span className="dc-text-primary font-semibold text-sm absolute left-3.5 top-1/2 -translate-y-1/2">
                  @
                </span>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={username}
                  onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                  placeholder="your_username"
                  className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#54656f] dark:text-[#8696a0] mb-1.5">
                About
              </label>
              <input
                type="text"
                maxLength={160}
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                placeholder="Hey there! I am using Dchat."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
              />
            </div>

            {error && (
              <div role="alert" className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl dc-bg-primary disabled:opacity-60 text-white font-semibold text-sm transition"
            >
              {loading ? 'Setting up profile…' : 'Enter Dchat'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Step 1: Login / Signup / Reset Password
  return (
    <div className="h-full overflow-y-auto bg-[#f0f2f5] dark:bg-[#0b141a] flex flex-col">
      {/* Themed gradient top banner */}
      <div className="h-44 sm:h-56 dc-bg-gradient shrink-0" />

      <div className="flex-1 flex items-start justify-center px-4 -mt-32 pb-8">
        <div className="w-full max-w-md bg-white dark:bg-[#111b21] rounded-3xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden animate-fade-up">
          <div className="p-6 sm:p-8">
            <div className="flex items-center gap-3.5 mb-5">
              <img
                src="/icon-192.png"
                alt="Dchat"
                className="w-12 h-12 rounded-2xl shadow-md"
              />
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-[#111b21] dark:text-[#e9edef]">
                  Dchat
                </h1>
                <p className="text-xs text-[#667781] dark:text-[#8696a0]">
                  Privacy-first messaging · Founded by <strong className="dc-text-dark">Dangi Brothers</strong>
                </p>
              </div>
            </div>

            {mode === 'reset' ? (
              <div className="mb-4 space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    resetOtpFlow();
                    setError('');
                    setNotice('');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium dc-text-dark hover:underline"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Sign in
                </button>
                <div className="grid grid-cols-3 gap-1.5 text-[10px] font-semibold">
                  {(
                    [
                      { key: 'email', label: '1. Email' },
                      { key: 'otp', label: '2. Verify OTP' },
                      { key: 'password', label: '3. New Password' },
                    ] as const
                  ).map((st, idx) => {
                    const stepOrder = resetStep === 'email' ? 0 : resetStep === 'otp' ? 1 : 2;
                    const active = idx <= stepOrder;
                    return (
                      <div
                        key={st.key}
                        className={`text-center py-1.5 rounded-xl transition ${
                          active
                            ? 'dc-bg-soft dc-text-dark'
                            : 'bg-[#f0f2f5] dark:bg-[#202c33] text-[#8696a0]'
                        }`}
                      >
                        {st.label}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={loading}
                  className="gsi-material-button mb-4"
                >
                  <GoogleLogo />
                  <span>Sign in with Google</span>
                </button>

                {showOpenInBrowser && (
                  <a
                    href={standaloneUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mb-4 flex items-center justify-center gap-1.5 text-xs font-medium dc-text-dark dc-bg-soft py-2 px-3 rounded-lg hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open in Browser to Sign In
                  </a>
                )}

                <div className="flex items-center gap-3 my-4">
                  <div className="flex-1 h-px bg-[#e9edef] dark:bg-[#222d34]" />
                  <span className="text-[11px] uppercase tracking-wider text-[#8696a0]">
                    or with email
                  </span>
                  <div className="flex-1 h-px bg-[#e9edef] dark:bg-[#222d34]" />
                </div>
              </>
            )}

            <form onSubmit={handleEmailAuth} className="space-y-3.5">
              {(mode !== 'reset' || resetStep === 'email') && (
                <div>
                  <label className="block text-xs font-medium text-[#54656f] dark:text-[#8696a0] mb-1">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#8696a0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {mode === 'reset' && resetStep === 'otp' && (
                <div className="space-y-2 animate-fade-up">
                  <label className="block text-xs font-medium text-[#54656f] dark:text-[#8696a0]">
                    Enter 6-digit OTP for <strong className="text-[#111b21] dark:text-[#e9edef]">{email.trim().toLowerCase()}</strong>
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#8696a0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      autoFocus
                      value={resetOtp}
                      onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full pl-10 pr-3.5 py-3 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-lg font-bold tracking-[0.45em] text-center text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#667781] dark:text-[#8696a0]">
                    <button
                      type="button"
                      onClick={() => {
                        setResetStep('email');
                        setError('');
                        setNotice('');
                      }}
                      className="hover:underline"
                    >
                      Change email
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => requestResetOtp(email.trim().toLowerCase())}
                      className="font-semibold dc-text-dark hover:underline disabled:opacity-50"
                    >
                      Resend OTP
                    </button>
                  </div>
                </div>
              )}

              {mode === 'reset' && resetStep === 'password' && (
                <div className="space-y-3 animate-fade-up">
                  <div>
                    <label className="block text-xs font-medium text-[#54656f] dark:text-[#8696a0] mb-1">
                      New password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#8696a0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoFocus
                        value={resetNewPassword}
                        onChange={(e) => setResetNewPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        autoComplete="new-password"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#54656f] dark:text-[#8696a0] mb-1">
                      Confirm new password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#8696a0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={resetConfirmPassword}
                        onChange={(e) => setResetConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        autoComplete="new-password"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {mode !== 'reset' && (
                <div>
                  <label className="block text-xs font-medium text-[#54656f] dark:text-[#8696a0] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#8696a0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-[#54656f] dark:text-[#8696a0] mb-1">
                    Confirm password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#8696a0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div role="alert" className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">
                  {error}
                </div>
              )}

              {notice && (
                <div className="flex items-start gap-2 text-xs dc-text-dark dc-bg-soft rounded-lg px-3 py-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{notice}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl dc-bg-primary disabled:opacity-60 text-white font-semibold text-sm transition active:scale-[0.99]"
              >
                {loading
                  ? 'Please wait…'
                  : mode === 'login'
                    ? 'Sign in with Email'
                    : mode === 'signup'
                      ? 'Create Account'
                      : resetStep === 'email'
                        ? 'Send OTP'
                        : resetStep === 'otp'
                          ? 'Verify OTP'
                          : 'Reset Password'}
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between text-xs text-[#667781] dark:text-[#8696a0]">
              {mode === 'login' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      resetOtpFlow();
                      setMode('reset');
                      setError('');
                      setNotice('');
                    }}
                    className="hover:text-[var(--dc-primary)] transition"
                  >
                    Forgot password?
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError('');
                      setNotice('');
                    }}
                    className="font-medium dc-text-dark hover:underline"
                  >
                    Create account
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setNotice('');
                  }}
                  className="font-medium dc-text-dark hover:underline ml-auto"
                >
                  Already have an account? Sign in
                </button>
              )}
            </div>
          </div>

          <div className="bg-[#f7f8fa] dark:bg-[#0d161c] border-t border-[#e9edef] dark:border-[#222d34] px-6 py-3.5 text-[11px] text-[#667781] dark:text-[#8696a0] flex items-center justify-between gap-2">
            <span className="font-medium">© Dangi Brothers</span>
            {!isInstalled && onInstallApp ? (
              <button
                type="button"
                onClick={onInstallApp}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full dc-bg-primary text-white font-semibold transition shadow-sm"
              >
                <Download className="w-3 h-3" />
                Install App
              </button>
            ) : (
              <span className="dc-text-primary font-medium">Dchat</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
