import React, { useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  Download,
  Forward,
  Lock,
  LogOut,
  Mail,
  Moon,
  Palette,
  Pencil,
  Search,
  Shield,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  IncomingRingtone,
  isSoundEnabled,
  OutgoingCallTone,
  playMessageNotification,
  setSoundEnabled,
} from '../utils/sounds';
import { MESSENGER_THEMES, type ThemeId } from '../utils/themes';
import {
  createEncryptedBackup,
  decryptAndRestoreBackup,
  getAutoBackupConfig,
  saveAutoBackupConfig,
  sendBackupEmailOtp,
  triggerDownload,
  trySendBackupToEmail,
  verifyBackupEmailOtp,
  type AutoBackupConfig,
} from '../services/cryptoBackup';
import {
  acceptFriendRequest,
  findUserExact,
  isUsernameAvailable,
  rejectFriendRequest,
  saveUserProfile,
  sendFriendRequest,
} from '../services/relayService';
import { isValidUsername, normalizeUsername, stripAvatarExif } from '../utils/stripExif';
import type {
  ChatMessage,
  ChatThread,
  Contact,
  FriendRequest,
  LookupResult,
  UserProfile,
} from '../types';
import { Avatar } from './Avatar';

// ---------- 1. Find Friend (Exact @username or Email ID ONLY) ----------

interface FindFriendModalProps {
  me: UserProfile;
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  friends: Contact[];
  onClose: () => void;
  onStartChatWithFriend: (friend: Contact) => void;
}

export const FindFriendModal: React.FC<FindFriendModalProps> = ({
  me,
  incomingRequests,
  outgoingRequests,
  friends,
  onClose,
  onStartChatWithFriend,
}) => {
  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<LookupResult | null | undefined>(undefined);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!queryText.trim()) return;
    setSearching(true);
    try {
      const found = await findUserExact(queryText);
      setResult(found);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Lookup failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async (target: LookupResult) => {
    setErr('');
    setMsg('');
    try {
      await sendFriendRequest(me, target);
      setMsg(`Friend request sent to @${target.username}`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not send request.');
    }
  };

  const isAlreadyFriend = result && friends.some((f) => f.uid === result.uid && !f.blocked);
  const isOutgoingPending =
    result && outgoingRequests.some((r) => r.toUid === result.uid && r.status === 'pending');

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-md max-h-[85vh] flex flex-col bg-white dark:bg-[#111b21] rounded-2xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden animate-fade-up">
        <div className="px-5 py-4 dc-bg-gradient dark:bg-none dark:bg-[#202c33] text-white flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-base">Add Friend</h2>
            <p className="text-[11px] text-white/80">@username or email</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#8696a0] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="@username or email"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-4 py-2.5 rounded-xl dc-bg-primary text-white text-sm font-semibold disabled:opacity-60 transition active:scale-95"
            >
              {searching ? '…' : 'Search'}
            </button>
          </form>

          {err && (
            <div role="alert" className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">
              {err}
            </div>
          )}
          {msg && (
            <div className="text-xs dc-text-dark dc-bg-soft rounded-lg px-3 py-2">
              {msg}
            </div>
          )}

          {result === null && (
            <p className="text-xs text-center text-[#667781] dark:text-[#8696a0] py-2">
              User not found.
            </p>
          )}

          {result && (
            <div className="p-3 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] flex items-center gap-3">
              <Avatar src={result.photoURL} name={result.displayName} size="md" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
                  {result.displayName}
                </p>
                <p className="text-xs text-[#667781] dark:text-[#8696a0]">@{result.username}</p>
              </div>
              {result.uid === me.uid ? (
                <span className="text-xs text-[#8696a0] font-medium">You</span>
              ) : isAlreadyFriend ? (
                <button
                  type="button"
                  onClick={() => {
                    const f = friends.find((x) => x.uid === result.uid);
                    if (f) onStartChatWithFriend(f);
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg dc-bg-primary text-white text-xs font-semibold"
                >
                  Chat
                </button>
              ) : isOutgoingPending ? (
                <span className="text-xs dc-text-primary font-medium">Pending</span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendRequest(result)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg dc-bg-primary text-white text-xs font-semibold transition active:scale-95"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Request
                </button>
              )}
            </div>
          )}

          {/* Incoming Friend Requests */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#54656f] dark:text-[#8696a0] mb-2">
              Incoming Requests ({incomingRequests.length})
            </h3>
            {incomingRequests.length === 0 ? (
              <p className="text-xs text-[#8696a0] py-2">No pending requests.</p>
            ) : (
              <div className="space-y-2">
                {incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-2.5 rounded-xl bg-[#f5f6f6] dark:bg-[#202c33] flex items-center gap-3"
                  >
                    <Avatar src={req.fromPhoto} name={req.fromName} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
                        {req.fromName}
                      </p>
                      <p className="text-xs text-[#667781] dark:text-[#8696a0]">@{req.fromUsername}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => acceptFriendRequest(req)}
                      aria-label="Accept request"
                      className="p-2 rounded-full dc-bg-primary text-white transition active:scale-90"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => rejectFriendRequest(req.id)}
                      aria-label="Reject request"
                      className="p-2 rounded-full bg-[#e9edef] dark:bg-[#2a3942] text-[#54656f] dark:text-[#e9edef] hover:bg-red-100 hover:text-red-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Accepted Friends Quick List */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#54656f] dark:text-[#8696a0] mb-2">
              Accepted Friends ({friends.filter((f) => !f.blocked).length})
            </h3>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {friends
                .filter((f) => !f.blocked)
                .map((f) => (
                  <button
                    key={f.uid}
                    type="button"
                    onClick={() => {
                      onStartChatWithFriend(f);
                      onClose();
                    }}
                    className="w-full p-2 rounded-xl hover:bg-[#f0f2f5] dark:hover:bg-[#202c33] flex items-center gap-3 text-left"
                  >
                    <Avatar src={f.photoURL} name={f.displayName} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[#111b21] dark:text-[#e9edef] truncate">
                        {f.displayName}
                      </p>
                      <p className="text-xs text-[#667781] dark:text-[#8696a0]">@{f.username}</p>
                    </div>
                    <UserCheck className="w-4 h-4 dc-text-primary" />
                  </button>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------- 2. New Group Chat Modal ----------

interface NewGroupModalProps {
  friends: Contact[];
  onCreate: (name: string, memberUids: string[]) => Promise<void>;
  onClose: () => void;
}

export const NewGroupModal: React.FC<NewGroupModalProps> = ({ friends, onCreate, onClose }) => {
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const toggle = (uid: string) =>
    setSelected((prev) => (prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || selected.length === 0) return;
    setLoading(true);
    try {
      await onCreate(name.trim(), selected);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#111b21] rounded-2xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden animate-fade-up">
        <div className="px-5 py-4 dc-bg-gradient dark:bg-none dark:bg-[#202c33] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5" />
            <h2 className="font-semibold text-base">New Group Chat</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-4">
          <input
            type="text"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Group name"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
          />

          <div className="max-h-56 overflow-y-auto space-y-1">
            {friends
              .filter((f) => !f.blocked)
              .map((f) => {
                const active = selected.includes(f.uid);
                return (
                  <button
                    key={f.uid}
                    type="button"
                    onClick={() => toggle(f.uid)}
                    className={`w-full flex items-center gap-3 p-2.5 rounded-xl text-left transition ${
                      active
                        ? 'dc-bg-soft'
                        : 'hover:bg-[#f0f2f5] dark:hover:bg-[#202c33]'
                    }`}
                  >
                    <Avatar src={f.photoURL} name={f.displayName} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[#111b21] dark:text-[#e9edef] truncate">
                        {f.displayName}
                      </p>
                      <p className="text-xs text-[#667781] dark:text-[#8696a0]">@{f.username}</p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                        active ? 'dc-bg-primary dc-border-primary text-white' : 'border-[#8696a0]'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
            {friends.filter((f) => !f.blocked).length === 0 && (
              <p className="text-xs text-[#8696a0] text-center py-4">
                Accept a friend request first to create a group.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || !name.trim() || selected.length === 0}
            className="w-full py-2.5 rounded-xl dc-bg-primary disabled:opacity-50 text-white font-semibold text-sm transition active:scale-95"
          >
            {loading ? 'Creating…' : `Create Group (${selected.length})`}
          </button>
        </form>
      </div>
    </div>
  );
};

// ---------- 3. Settings Modal (Profile, Encrypted Email Backup & Restore) ----------

interface SettingsModalProps {
  me: UserProfile;
  onProfileUpdated: (p: UserProfile) => void;
  onRestored: () => void;
  onWipeLocal: () => void;
  onSignOut: () => void;
  onClose: () => void;
  isInstalled?: boolean;
  onInstallApp?: () => void;
  onOpenHiddenVault?: () => void;
}

const BIO_PRESETS = ['Available', 'Busy', 'At work', 'In a meeting', 'Private on Dchat'];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  me,
  onProfileUpdated,
  onRestored,
  onWipeLocal,
  onSignOut,
  onClose,
  isInstalled,
  onInstallApp,
  onOpenHiddenVault,
}) => {
  const [displayName, setDisplayName] = useState(me.displayName);
  const [username, setUsername] = useState(me.username || '');
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'current' | 'checking' | 'available' | 'taken' | 'invalid'
  >(me.username ? 'current' : 'idle');
  const [about, setAbout] = useState(me.about || '');
  const [bioOpen, setBioOpen] = useState(false);
  const [bioDraft, setBioDraft] = useState(me.about || '');
  const [savingBio, setSavingBio] = useState(false);
  const [photoURL, setPhotoURL] = useState(me.photoURL || '');
  const [profileNotice, setProfileNotice] = useState('');
  const [profileError, setProfileError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [soundsOn, setSoundsOn] = useState<boolean>(() => isSoundEnabled());
  const [previewing, setPreviewing] = useState<'none' | 'calling' | 'ringing'>('none');
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const callingPreviewRef = React.useRef<OutgoingCallTone | null>(null);
  const ringingPreviewRef = React.useRef<IncomingRingtone | null>(null);

  const [autoCfg, setAutoCfg] = useState<AutoBackupConfig>(() =>
    getAutoBackupConfig(me.uid, me.email)
  );
  const [otpCode, setOtpCode] = useState('');
  const [otpToken, setOtpToken] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpStatus, setOtpStatus] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);

  React.useEffect(() => {
    return () => {
      callingPreviewRef.current?.stop();
      ringingPreviewRef.current?.stop();
    };
  }, []);

  React.useEffect(() => {
    const clean = normalizeUsername(username);
    const currentNorm = normalizeUsername(me.username || '');
    if (!clean) {
      setUsernameStatus('idle');
      return;
    }
    if (!isValidUsername(clean)) {
      setUsernameStatus('invalid');
      return;
    }
    if (clean === currentNorm) {
      setUsernameStatus('current');
      return;
    }
    let cancelled = false;
    setUsernameStatus('checking');
    const timer = window.setTimeout(async () => {
      const ok = await isUsernameAvailable(clean, me.uid);
      if (!cancelled) setUsernameStatus(ok ? 'available' : 'taken');
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, me.username, me.uid]);

  const updateAutoCfg = (patch: Partial<AutoBackupConfig>) => {
    setAutoCfg((prev) => {
      const next = { ...prev, ...patch };
      saveAutoBackupConfig(me.uid, next);
      return next;
    });
  };

  const [backupPassword, setBackupPassword] = useState('');
  const [backupNotice, setBackupNotice] = useState('');
  const [backupError, setBackupError] = useState('');
  const [busyBackup, setBusyBackup] = useState(false);

  const [restorePassword, setRestorePassword] = useState('');
  const [restoreFileText, setRestoreFileText] = useState('');
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restoreNotice, setRestoreNotice] = useState('');
  const [restoreError, setRestoreError] = useState('');

  const handleSaveProfile = async () => {
    setProfileError('');
    setProfileNotice('');

    const cleanName = displayName.trim();
    const cleanUser = normalizeUsername(username);

    if (cleanName.length < 2) {
      setProfileError('Name must be at least 2 characters.');
      return;
    }
    if (!isValidUsername(cleanUser)) {
      setProfileError('Username must be 3–32 characters (letters, numbers, underscore only).');
      return;
    }
    if (usernameStatus === 'taken') {
      setProfileError(`@${cleanUser} is already taken. Choose a different username.`);
      return;
    }

    setSavingProfile(true);
    try {
      const nextAbout = (bioOpen ? bioDraft : about).trim().slice(0, 160);
      const updated: UserProfile = {
        ...me,
        displayName: cleanName.slice(0, 60),
        username: cleanUser,
        about: nextAbout,
        photoURL,
        updatedAt: Date.now(),
      };
      const saved = await saveUserProfile(updated, me.username);
      setAbout(saved.about);
      setBioDraft(saved.about);
      setUsername(saved.username);
      setBioOpen(false);
      onProfileUpdated(saved);
      setProfileNotice('Profile saved.');
      setTimeout(() => setProfileNotice(''), 2500);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveBio = async () => {
    setProfileError('');
    setProfileNotice('');
    setSavingBio(true);
    try {
      const cleanAbout = bioDraft.trim().slice(0, 160);
      const updated: UserProfile = {
        ...me,
        about: cleanAbout,
        updatedAt: Date.now(),
      };
      const saved = await saveUserProfile(updated, me.username);
      setAbout(saved.about);
      setBioDraft(saved.about);
      setBioOpen(false);
      onProfileUpdated(saved);
      setProfileNotice('Bio updated.');
      setTimeout(() => setProfileNotice(''), 2500);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not update bio.');
    } finally {
      setSavingBio(false);
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileError('');
    try {
      const clean = await stripAvatarExif(file);
      setPhotoURL(clean);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not process photo.');
    }
  };

  const handleBackupToEmail = async () => {
    setBackupError('');
    setBackupNotice('');
    if (backupPassword.length < 6) {
      setBackupError('Enter a password (min 6 chars).');
      return;
    }
    const targetEmail = (autoCfg.email || me.email).trim().toLowerCase();
    setBusyBackup(true);
    try {
      const { filename, json, counts } = await createEncryptedBackup(me.uid, targetEmail, backupPassword);
      triggerDownload(filename, json);
      const mailResult = await trySendBackupToEmail(filename, json, targetEmail);
      updateAutoCfg({ lastBackupAt: Date.now(), email: targetEmail });
      setBackupNotice(
        mailResult.sent
          ? `Sent to ${targetEmail}.`
          : `Saved (${counts.chats} chats).`
      );
      setBackupPassword('');
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setBusyBackup(false);
    }
  };

  const handleRestoreFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreFileName(file.name);
    setRestoreFileText(await file.text());
  };

  const handleRestore = async () => {
    setRestoreError('');
    setRestoreNotice('');
    if (!restoreFileText) {
      setRestoreError('Please choose your backup file first.');
      return;
    }
    if (!restorePassword) {
      setRestoreError('Enter your backup password.');
      return;
    }
    try {
      const counts = await decryptAndRestoreBackup(me.uid, restoreFileText, restorePassword);
      setRestoreNotice(
        `Restored ${counts.chats} chats, ${counts.messages} messages, and ${counts.calls} calls.`
      );
      setRestorePassword('');
      onRestored();
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Restore failed.');
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col bg-white dark:bg-[#111b21] rounded-2xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden animate-fade-up">
        <div className="px-5 py-4 dc-bg-gradient text-white flex items-center justify-between">
          <h2 className="font-semibold text-base">Settings</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-white/15 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Profile Section */}
          <section className="space-y-3">
            <div className="flex items-center gap-4">
              <label className="relative cursor-pointer shrink-0">
                <Avatar src={photoURL} name={displayName} size="lg" />
                <span className="absolute bottom-0 right-0 w-6 h-6 rounded-full dc-bg-primary text-white flex items-center justify-center shadow">
                  <Camera className="w-3.5 h-3.5" />
                </span>
                <input type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
              </label>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
                  {me.username ? `@${me.username}` : 'No username yet'}
                </p>
                <p className="text-xs text-[#667781] dark:text-[#8696a0] truncate">{me.email}</p>
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#54656f] dark:text-[#8696a0] mb-1">
                  Name
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your name"
                  className="w-full px-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-medium text-[#54656f] dark:text-[#8696a0]">
                    {me.username ? 'Username' : 'Create username'}
                  </label>
                  {usernameStatus === 'current' && (
                    <span className="text-[11px] text-[#8696a0]">Current</span>
                  )}
                  {usernameStatus === 'checking' && (
                    <span className="text-[11px] text-[#8696a0]">Checking…</span>
                  )}
                  {usernameStatus === 'available' && (
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Available
                    </span>
                  )}
                  {usernameStatus === 'taken' && (
                    <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                      Already taken
                    </span>
                  )}
                  {usernameStatus === 'invalid' && (
                    <span className="text-[11px] text-amber-600 dark:text-amber-400">
                      3–32 chars (a–z, 0–9, _)
                    </span>
                  )}
                </div>
                <div className="relative">
                  <span className="dc-text-primary font-semibold text-sm absolute left-3 top-1/2 -translate-y-1/2">
                    @
                  </span>
                  <input
                    type="text"
                    maxLength={32}
                    value={username}
                    onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                    placeholder="new_username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full pl-7 pr-9 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none"
                  />
                  {usernameStatus === 'available' && (
                    <Check className="w-4 h-4 text-emerald-500 absolute right-3 top-1/2 -translate-y-1/2" />
                  )}
                </div>
              </div>

              {/* Bio Row + Dedicated Bio Button */}
              <div className="rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] p-3 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-medium text-[#54656f] dark:text-[#8696a0]">
                      Bio
                    </p>
                    {!bioOpen && (
                      <p className="text-sm text-[#111b21] dark:text-[#e9edef] mt-0.5 break-words">
                        {about.trim() || 'No bio added yet'}
                      </p>
                    )}
                  </div>
                  {!bioOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        setBioDraft(about);
                        setBioOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full dc-bg-soft dc-text-dark text-xs font-semibold shrink-0 transition active:scale-95"
                    >
                      <Pencil className="w-3 h-3" />
                      {about.trim() ? 'Edit Bio' : 'Add Bio'}
                    </button>
                  )}
                </div>

                {bioOpen && (
                  <div className="space-y-2 animate-fade-up">
                    <textarea
                      rows={2}
                      maxLength={160}
                      value={bioDraft}
                      onChange={(e) => setBioDraft(e.target.value)}
                      placeholder="Write your bio…"
                      autoFocus
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#111b21] text-sm text-[#111b21] dark:text-[#e9edef] border border-transparent focus:border-[var(--dc-primary)] focus:outline-none resize-none"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {BIO_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setBioDraft(preset)}
                          className="px-2.5 py-1 rounded-full bg-white dark:bg-[#111b21] text-[11px] font-medium text-[#54656f] dark:text-[#aebac1] hover:dc-text-dark transition"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-[11px] text-[#8696a0]">{bioDraft.length}/160</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setBioDraft(about);
                            setBioOpen(false);
                          }}
                          className="px-3 py-1 rounded-full bg-white dark:bg-[#111b21] text-xs font-medium text-[#54656f] dark:text-[#aebac1]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingBio}
                          onClick={handleSaveBio}
                          className="px-3.5 py-1 rounded-full dc-bg-primary text-white text-xs font-semibold disabled:opacity-60 transition active:scale-95"
                        >
                          {savingBio ? 'Saving…' : 'Save Bio'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {profileError && (
              <div role="alert" className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">
                {profileError}
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-xs dc-text-primary font-medium">{profileNotice}</span>
              <button
                type="button"
                disabled={savingProfile || usernameStatus === 'checking'}
                onClick={handleSaveProfile}
                className="px-4 py-1.5 rounded-full dc-bg-primary disabled:opacity-60 text-white text-xs font-semibold transition active:scale-95"
              >
                {savingProfile ? 'Saving…' : 'Save'}
              </button>
            </div>
          </section>

          <div className="h-px bg-[#e9edef] dark:bg-[#222d34]" />

          {/* Install App */}
          {!isInstalled && onInstallApp && (
            <section className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Smartphone className="w-4 h-4" />
                </span>
                <p className="text-sm font-medium text-[#111b21] dark:text-[#e9edef]">
                  Install App
                </p>
              </div>
              <button
                type="button"
                onClick={onInstallApp}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full dc-bg-primary text-white text-xs font-semibold shrink-0 transition active:scale-95"
              >
                <Download className="w-3.5 h-3.5" />
                Install
              </button>
            </section>
          )}

          {/* Hidden Chats */}
          {onOpenHiddenVault && (
            <section className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Lock className="w-4 h-4" />
                </span>
                <p className="text-sm font-medium text-[#111b21] dark:text-[#e9edef]">
                  Hidden Chats
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenHiddenVault();
                }}
                className="px-4 py-1.5 rounded-full bg-[#f0f2f5] dark:bg-[#202c33] hover:bg-black/5 dark:hover:bg-white/10 text-[#111b21] dark:text-[#e9edef] text-xs font-semibold shrink-0 transition active:scale-95"
              >
                Open
              </button>
            </section>
          )}

          <div className="h-px bg-[#e9edef] dark:bg-[#222d34]" />

          {/* Sounds */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-sm">
                  {soundsOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </span>
                <p className="text-sm font-medium text-[#111b21] dark:text-[#e9edef]">
                  Sounds
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !soundsOn;
                  setSoundsOn(next);
                  setSoundEnabled(next);
                  if (!next) {
                    callingPreviewRef.current?.stop();
                    ringingPreviewRef.current?.stop();
                    setPreviewing('none');
                  }
                }}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition active:scale-95 ${
                  soundsOn
                    ? 'dc-bg-primary text-white'
                    : 'bg-[#f0f2f5] dark:bg-[#202c33] text-[#667781] dark:text-[#8696a0]'
                }`}
              >
                {soundsOn ? 'On' : 'Off'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  callingPreviewRef.current?.stop();
                  ringingPreviewRef.current?.stop();
                  setPreviewing('none');
                  playMessageNotification(true);
                }}
                className="px-2 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] font-medium hover:opacity-90 transition active:scale-95"
              >
                Message
              </button>
              <button
                type="button"
                onClick={() => {
                  ringingPreviewRef.current?.stop();
                  if (previewing === 'calling') {
                    callingPreviewRef.current?.stop();
                    setPreviewing('none');
                  } else {
                    if (!callingPreviewRef.current) callingPreviewRef.current = new OutgoingCallTone();
                    callingPreviewRef.current.start(true);
                    setPreviewing('calling');
                  }
                }}
                className={`px-2 py-2 rounded-xl font-medium transition active:scale-95 ${
                  previewing === 'calling'
                    ? 'dc-bg-primary text-white'
                    : 'bg-[#f0f2f5] dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef]'
                }`}
              >
                {previewing === 'calling' ? 'Stop' : 'Calling'}
              </button>
              <button
                type="button"
                onClick={() => {
                  callingPreviewRef.current?.stop();
                  if (previewing === 'ringing') {
                    ringingPreviewRef.current?.stop();
                    setPreviewing('none');
                  } else {
                    if (!ringingPreviewRef.current) ringingPreviewRef.current = new IncomingRingtone();
                    ringingPreviewRef.current.start(true);
                    setPreviewing('ringing');
                  }
                }}
                className={`px-2 py-2 rounded-xl font-medium transition active:scale-95 ${
                  previewing === 'ringing'
                    ? 'dc-bg-primary text-white'
                    : 'bg-[#f0f2f5] dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef]'
                }`}
              >
                {previewing === 'ringing' ? 'Stop' : 'Ringtone'}
              </button>
            </div>

            {typeof Notification !== 'undefined' && notifPerm !== 'granted' && (
              <button
                type="button"
                onClick={async () => {
                  const res = await Notification.requestPermission();
                  setNotifPerm(res);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border dc-border-primary text-xs font-medium dc-text-dark hover:opacity-85 transition"
              >
                <Bell className="w-3.5 h-3.5" />
                {notifPerm === 'denied' ? 'Notifications Off' : 'Enable Notifications'}
              </button>
            )}
          </section>

          <div className="h-px bg-[#e9edef] dark:bg-[#222d34]" />

          {/* Auto Chat Backup to User-Selected Email */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500 to-pink-500 text-white flex items-center justify-center shadow-sm">
                  <Mail className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-medium text-[#111b21] dark:text-[#e9edef]">Auto Backup</h3>
              </div>
              <div className="flex items-center gap-1 bg-[#f0f2f5] dark:bg-[#202c33] rounded-full p-0.5 text-[11px] font-semibold">
                {(['off', 'daily', 'weekly'] as const).map((freq) => {
                  const active = (autoCfg.enabled ? autoCfg.frequency : 'off') === freq;
                  return (
                    <button
                      key={freq}
                      type="button"
                      onClick={() =>
                        updateAutoCfg({
                          enabled: freq !== 'off',
                          frequency: freq,
                        })
                      }
                      className={`px-2.5 py-1 rounded-full capitalize transition ${
                        active
                          ? 'dc-bg-primary text-white shadow-sm'
                          : 'text-[#667781] dark:text-[#8696a0]'
                      }`}
                    >
                      {freq}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="email"
                value={autoCfg.email}
                onChange={(e) => {
                  updateAutoCfg({ email: e.target.value });
                  setOtpSent(false);
                  setOtpToken('');
                  setOtpStatus('');
                }}
                placeholder="Backup email"
                className="flex-1 px-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-xs text-[#111b21] dark:text-[#e9edef] focus:outline-none"
              />
              <button
                type="button"
                disabled={otpBusy || !autoCfg.email.includes('@')}
                onClick={async () => {
                  setOtpBusy(true);
                  setOtpStatus('');
                  const res = await sendBackupEmailOtp(autoCfg.email.trim());
                  setOtpBusy(false);
                  setOtpStatus(res.message);
                  if (res.ok && res.otpToken) {
                    setOtpToken(res.otpToken);
                    setOtpSent(true);
                  }
                }}
                className="px-3.5 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] hover:bg-black/5 dark:hover:bg-white/10 text-xs font-semibold text-[#111b21] dark:text-[#e9edef] shrink-0 disabled:opacity-50"
              >
                {otpBusy ? '…' : 'Send OTP'}
              </button>
            </div>

            {otpSent && (
              <div className="flex gap-2 animate-fade-up">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter 6-digit OTP"
                  className="flex-1 px-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-xs tracking-widest text-[#111b21] dark:text-[#e9edef] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const res = await verifyBackupEmailOtp(autoCfg.email.trim(), otpCode, otpToken);
                    setOtpStatus(res.message);
                    if (res.ok) {
                      setOtpSent(false);
                      setOtpToken('');
                      setOtpCode('');
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl dc-bg-primary text-white text-xs font-semibold shrink-0"
                >
                  Verify
                </button>
              </div>
            )}
            {otpStatus && <p className="text-[11px] dc-text-dark">{otpStatus}</p>}

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Lock className="w-3.5 h-3.5 text-[#8696a0] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={backupPassword}
                  onChange={(e) => setBackupPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-xs text-[#111b21] dark:text-[#e9edef] focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={busyBackup}
                onClick={handleBackupToEmail}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl dc-bg-primary text-white text-xs font-semibold shrink-0 disabled:opacity-60 active:scale-95 transition"
              >
                <Download className="w-3.5 h-3.5" />
                {busyBackup ? 'Saving…' : 'Backup'}
              </button>
            </div>
            {backupError && <p className="text-xs text-red-500">{backupError}</p>}
            {backupNotice && <p className="text-xs dc-text-dark">{backupNotice}</p>}
          </section>

          {/* Restore */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-3 text-[#111b21] dark:text-[#e9edef]">
              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-600 to-green-500 text-white flex items-center justify-center shadow-sm">
                <Upload className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-medium">Restore Chats</h3>
            </div>
            <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-[#8696a0]/60 text-xs text-[#54656f] dark:text-[#8696a0] cursor-pointer hover:opacity-80">
              <Upload className="w-3.5 h-3.5" />
              <span className="truncate">{restoreFileName || 'Choose backup file'}</span>
              <input type="file" accept=".json,application/json" className="hidden" onChange={handleRestoreFilePick} />
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={restorePassword}
                onChange={(e) => setRestorePassword(e.target.value)}
                placeholder="Password"
                className="flex-1 px-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-xs text-[#111b21] dark:text-[#e9edef] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleRestore}
                className="px-4 py-2 rounded-xl bg-[#202c33] dark:bg-[#2a3942] hover:bg-[var(--dc-dark)] text-white text-xs font-semibold transition active:scale-95"
              >
                Restore
              </button>
            </div>
            {restoreError && <p className="text-xs text-red-500">{restoreError}</p>}
            {restoreNotice && <p className="text-xs dc-text-dark">{restoreNotice}</p>}
          </section>

          <div className="h-px bg-[#e9edef] dark:bg-[#222d34]" />

          {/* Dangi Brothers Card */}
          <div className="flex items-center justify-center gap-2.5 py-1 text-center">
            <img src="/icon-192.png" alt="Dchat" className="w-7 h-7 rounded-lg" />
            <span className="text-xs text-[#667781] dark:text-[#8696a0]">
              <strong className="text-[#111b21] dark:text-[#e9edef]">Dchat</strong> · by{' '}
              <strong className="dc-text-dark">Dangi Brothers</strong>
            </span>
          </div>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={onWipeLocal}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear chats
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------- 4. Forward Message Modal ----------

interface ForwardModalProps {
  message: ChatMessage;
  threads: ChatThread[];
  onForward: (target: ChatThread, message: ChatMessage) => void;
  onClose: () => void;
}

export const ForwardModal: React.FC<ForwardModalProps> = ({
  message,
  threads,
  onForward,
  onClose,
}) => (
  <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
    <div className="w-full max-w-sm bg-white dark:bg-[#111b21] rounded-2xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden animate-fade-up">
      <div className="px-4 py-3.5 dc-bg-gradient dark:bg-none dark:bg-[#202c33] text-white flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Forward className="w-4 h-4" />
          Forward to…
        </div>
        <button type="button" onClick={onClose} className="p-1 rounded-full hover:bg-white/15">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-3 max-h-72 overflow-y-auto space-y-1">
        {threads.map((t) => (
          <button
            key={t.chatId}
            type="button"
            onClick={() => {
              onForward(t, message);
              onClose();
            }}
            className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-[#f0f2f5] dark:hover:bg-[#202c33] text-left"
          >
            <Avatar src={t.photoURL} name={t.name} size="sm" />
            <span className="text-sm font-medium text-[#111b21] dark:text-[#e9edef] truncate">
              {t.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  </div>
);

// ---------- 5. View-Once Fullscreen Viewer ----------

export const ViewOnceModal: React.FC<{
  message: ChatMessage;
  onClose: () => void;
}> = ({ message, onClose }) => (
  <div
    role="dialog"
    aria-modal="true"
    className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center p-4"
  >
    <div className="absolute top-4 inset-x-4 flex items-center justify-between text-white">
      <span className="text-xs font-medium bg-white/15 px-3 py-1 rounded-full">
        View once · disappears when closed
      </span>
      <button
        type="button"
        onClick={onClose}
        className="p-2 rounded-full bg-white/15 hover:bg-white/25"
      >
        <X className="w-5 h-5" />
      </button>
    </div>
    {message.type === 'image' && message.mediaDataUrl && (
      <img
        src={message.mediaDataUrl}
        alt="View once"
        className="max-h-[82vh] max-w-full rounded-xl object-contain select-none"
      />
    )}
    {message.type === 'video' && message.mediaDataUrl && (
      <video
        src={message.mediaDataUrl}
        controls
        autoPlay
        className="max-h-[82vh] max-w-full rounded-xl"
      />
    )}
  </div>
);

// ---------- 6. Quick 10-Theme Picker Modal ----------

interface ThemePickerModalProps {
  accentTheme: ThemeId;
  darkMode: boolean;
  onChangeTheme: (id: ThemeId) => void;
  onToggleDark: () => void;
  onClose: () => void;
}

export const ThemePickerModal: React.FC<ThemePickerModalProps> = ({
  accentTheme,
  darkMode,
  onChangeTheme,
  onToggleDark,
  onClose,
}) => (
  <div
    role="dialog"
    aria-modal="true"
    onClick={onClose}
    className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-md bg-white dark:bg-[#111b21] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden animate-fade-up"
    >
      <div className="px-5 py-4 dc-bg-gradient text-white flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
            <Palette className="w-4 h-4" />
          </span>
          <div>
            <h2 className="font-semibold text-base leading-tight">Messenger Themes</h2>
            <p className="text-[11px] text-white/80">10 live color themes</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close themes"
          className="p-1.5 rounded-full hover:bg-white/15 transition"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-5 space-y-4 pb-safe">
        <div className="flex items-center justify-between p-3 rounded-2xl bg-[#f0f2f5] dark:bg-[#202c33]">
          <div className="flex items-center gap-2.5">
            {darkMode ? (
              <Moon className="w-4 h-4 text-sky-400" />
            ) : (
              <Sun className="w-4 h-4 text-amber-500" />
            )}
            <span className="text-sm font-medium text-[#111b21] dark:text-[#e9edef]">
              {darkMode ? 'Dark mode' : 'Light mode'}
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleDark}
            className="px-3.5 py-1.5 rounded-full dc-bg-primary text-white text-xs font-semibold transition active:scale-95"
          >
            Switch to {darkMode ? 'Light' : 'Dark'}
          </button>
        </div>

        <div className="grid grid-cols-5 gap-3">
          {MESSENGER_THEMES.map((t) => {
            const active = accentTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTheme(t.id)}
                className="flex flex-col items-center gap-1.5 group"
              >
                <span
                  style={{ background: t.swatch }}
                  className={`w-full aspect-square rounded-2xl flex items-center justify-center text-white shadow-md transition-all duration-200 group-hover:scale-105 group-active:scale-95 ${
                    active
                      ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#111b21] ring-[#111b21] dark:ring-white scale-105'
                      : ''
                  }`}
                >
                  {active && <Check className="w-5 h-5 stroke-[3]" />}
                </span>
                <span
                  className={`text-[11px] truncate w-full text-center ${
                    active
                      ? 'dc-text-dark font-semibold'
                      : 'text-[#667781] dark:text-[#8696a0] font-medium'
                  }`}
                >
                  {t.name}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-2xl dc-bg-primary text-white text-sm font-semibold transition active:scale-[0.99]"
        >
          Done
        </button>
      </div>
    </div>
  </div>
);
