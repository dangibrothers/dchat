import type { User } from 'firebase/auth';

const DEFAULT_OWNER_EMAILS = ['dilpagal399@gmail.com', 'dangibrothers.noreply@gmail.com'];

function getConfiguredAdminEmails(): string[] {
  const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
  const raw = meta.env?.VITE_ADMIN_EMAILS || '';
  const list = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.length > 0 ? list : DEFAULT_OWNER_EMAILS;
}

/**
 * Checks whether the currently signed-in account is a verified owner/admin.
 * Uses verified sign-in identity ONLY — zero hardcoded passwords or bypass codes.
 */
export function isOwnerAdmin(user: User | null | undefined): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  const email = user.email.trim().toLowerCase();
  return getConfiguredAdminEmails().includes(email);
}

export interface AdminLocalPrefs {
  tapAnimation: boolean;
  callsEnabled: boolean;
  noticeBanner: string;
}

const PREFS_KEY = 'dchat_admin_local_prefs';

export function loadAdminPrefs(): AdminLocalPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { tapAnimation: true, callsEnabled: true, noticeBanner: '' };
    const parsed = JSON.parse(raw) as Partial<AdminLocalPrefs>;
    return {
      tapAnimation: parsed.tapAnimation !== false,
      callsEnabled: parsed.callsEnabled !== false,
      noticeBanner: typeof parsed.noticeBanner === 'string' ? parsed.noticeBanner.slice(0, 140) : '',
    };
  } catch {
    return { tapAnimation: true, callsEnabled: true, noticeBanner: '' };
  }
}

export function saveAdminPrefs(prefs: AdminLocalPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent('dchat-admin-prefs-changed', { detail: prefs }));
  } catch {
    // ignore storage errors
  }
}
