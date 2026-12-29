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
import {
  createEncryptedBackup,
  decryptAndRestoreBackup,
  triggerDownload,
  trySendBackupToEmail,
} from '../services/cryptoBackup';
import {
  acceptFriendRequest,
  findUserExact,
  rejectFriendRequest,
  saveUserProfile,
  sendFriendRequest,
} from '../services/relayService';
import { stripAvatarExif } from '../utils/stripExif';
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
        <div className="px-5 py-4 bg-[#008069] dark:bg-[#202c33] text-white flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-base">Private Discovery</h2>
            <p className="text-[11px] text-white/80">Search exact @username or exact Email ID</p>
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
                placeholder="@username or exact@email.com"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none focus:ring-2 focus:ring-[#00a884]"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-4 py-2.5 rounded-xl bg-[#00a884] hover:bg-[#008069] text-white text-sm font-semibold disabled:opacity-60"
            >
              {searching ? '…' : 'Find'}
            </button>
          </form>

          {err && (
            <div role="alert" className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">
              {err}
            </div>
          )}
          {msg && (
            <div className="text-xs text-[#008069] dark:text-[#00a884] bg-[#e7f8f3] dark:bg-[#025144]/40 rounded-lg px-3 py-2">
              {msg}
            </div>
          )}

          {result === null && (
            <p className="text-xs text-center text-[#667781] dark:text-[#8696a0] py-2">
              No exact match found. Remember: there is no public directory — enter the full @username or email.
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
                  className="px-3 py-1.5 rounded-lg bg-[#00a884] text-white text-xs font-semibold"
                >
                  Chat
                </button>
              ) : isOutgoingPending ? (
                <span className="text-xs text-[#00a884] font-medium">Pending</span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendRequest(result)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#008069] text-white text-xs font-semibold"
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
                      className="p-2 rounded-full bg-[#00a884] text-white hover:bg-[#008069]"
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
                    <UserCheck className="w-4 h-4 text-[#00a884]" />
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
        <div className="px-5 py-4 bg-[#008069] dark:bg-[#202c33] text-white flex items-center justify-between">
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
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none focus:ring-2 focus:ring-[#00a884]"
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
                        ? 'bg-[#00a884]/15'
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
                        active ? 'bg-[#00a884] border-[#00a884] text-white' : 'border-[#8696a0]'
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
            className="w-full py-2.5 rounded-xl bg-[#00a884] hover:bg-[#008069] disabled:opacity-50 text-white font-semibold text-sm"
          >
            {loading ? 'Creating…' : `Create Group (${selected.length})`}
          </button>
        </form>
      </div>
    </div>
  );
};

// ---------- 3. Settings Modal (Profile, Theme, Encrypted Email Backup & Restore) ----------

interface SettingsModalProps {
  me: UserProfile;
  darkMode: boolean;
  onToggleDark: () => void;
  onProfileUpdated: (p: UserProfile) => void;
  onRestored: () => void;
  onWipeLocal: () => void;
  onSignOut: () => void;
  onClose: () => void;
  isInstalled?: boolean;
  onInstallApp?: () => void;
  onOpenHiddenVault?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  me,
  darkMode,
  onToggleDark,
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
  const [about, setAbout] = useState(me.about || '');
  const [photoURL, setPhotoURL] = useState(me.photoURL || '');
  const [profileNotice, setProfileNotice] = useState('');
  const [soundsOn, setSoundsOn] = useState<boolean>(() => isSoundEnabled());
  const [previewing, setPreviewing] = useState<'none' | 'calling' | 'ringing'>('none');
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const callingPreviewRef = React.useRef<OutgoingCallTone | null>(null);
  const ringingPreviewRef = React.useRef<IncomingRingtone | null>(null);

  React.useEffect(() => {
    return () => {
      callingPreviewRef.current?.stop();
      ringingPreviewRef.current?.stop();
    };
  }, []);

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
    const updated: UserProfile = {
      ...me,
      displayName: displayName.trim() || me.displayName,
      about: about.trim(),
      photoURL,
      updatedAt: Date.now(),
    };
    await saveUserProfile(updated, me.username);
    onProfileUpdated(updated);
    setProfileNotice('Profile saved.');
    setTimeout(() => setProfileNotice(''), 2500);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const clean = await stripAvatarExif(file);
    setPhotoURL(clean);
  };

  const handleBackupToEmail = async () => {
    setBackupError('');
    setBackupNotice('');
    if (backupPassword.length < 6) {
      setBackupError('Enter a backup password (min 6 characters).');
      return;
    }
    setBusyBackup(true);
    try {
      const { filename, json, counts } = await createEncryptedBackup(me.uid, me.email, backupPassword);
      // Always download locally so the user has an immediate copy
      triggerDownload(filename, json);
      // Attempt direct email send via authenticated SMTP backend if configured
      const mailResult = await trySendBackupToEmail(filename, json);
      setBackupNotice(
        `Encrypted ${counts.chats} chats & ${counts.messages} messages (${filename}). ${mailResult.message}`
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
      setRestoreError('Please choose your .json backup file first.');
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
        <div className="px-5 py-4 bg-[#008069] dark:bg-[#202c33] text-white flex items-center justify-between">
          <h2 className="font-semibold text-base">Settings & Privacy</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6">
          {/* Profile Section */}
          <section className="space-y-3">
            <div className="flex items-center gap-4">
              <label className="relative cursor-pointer shrink-0">
                <Avatar src={photoURL} name={displayName} size="lg" />
                <span className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-[#00a884] text-white flex items-center justify-center">
                  <Camera className="w-3.5 h-3.5" />
                </span>
                <input type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
              </label>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef]">
                  @{me.username}
                </p>
                <p className="text-xs text-[#667781] dark:text-[#8696a0] truncate">{me.email}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Display name"
                className="px-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none"
              />
              <input
                type="text"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                placeholder="About"
                className="px-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#00a884]">{profileNotice}</span>
              <button
                type="button"
                onClick={handleSaveProfile}
                className="px-3.5 py-1.5 rounded-lg bg-[#00a884] text-white text-xs font-semibold hover:bg-[#008069]"
              >
                Save Profile
              </button>
            </div>
          </section>

          <div className="h-px bg-[#e9edef] dark:bg-[#222d34]" />

          {/* Theme */}
          <section className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {darkMode ? <Moon className="w-5 h-5 text-[#00a884]" /> : <Sun className="w-5 h-5 text-[#008069]" />}
              <div>
                <p className="text-sm font-medium text-[#111b21] dark:text-[#e9edef]">Appearance</p>
                <p className="text-xs text-[#667781] dark:text-[#8696a0]">
                  {darkMode ? 'Dark mode enabled' : 'Light mode enabled'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleDark}
              className="px-3.5 py-1.5 rounded-full bg-[#f0f2f5] dark:bg-[#202c33] text-xs font-semibold text-[#111b21] dark:text-[#e9edef]"
            >
              Switch to {darkMode ? 'Light' : 'Dark'}
            </button>
          </section>

          {/* Install Dchat PWA */}
          {!isInstalled && onInstallApp && (
            <section className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#e7f8f3] dark:bg-[#025144]/35">
              <div className="flex items-center gap-2.5 min-w-0">
                <Smartphone className="w-5 h-5 text-[#00a884] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#111b21] dark:text-[#e9edef]">
                    Install Dchat on your phone
                  </p>
                  <p className="text-[11px] text-[#54656f] dark:text-[#a6e7d8] truncate">
                    Launch fullscreen right from your home screen
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onInstallApp}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#00a884] hover:bg-[#008069] text-white text-xs font-semibold shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Install
              </button>
            </section>
          )}

          <div className="h-px bg-[#e9edef] dark:bg-[#222d34]" />

          {/* Sounds & Alerts */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {soundsOn ? (
                  <Volume2 className="w-5 h-5 text-[#00a884]" />
                ) : (
                  <VolumeX className="w-5 h-5 text-[#8696a0]" />
                )}
                <div>
                  <p className="text-sm font-medium text-[#111b21] dark:text-[#e9edef]">
                    Sounds &amp; Ringtone
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696a0]">
                    Notification chime, calling tone &amp; incoming ring
                  </p>
                </div>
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
                className={`px-3 py-1.5 rounded-full text-xs font-semibold ${
                  soundsOn
                    ? 'bg-[#00a884] text-white'
                    : 'bg-[#f0f2f5] dark:bg-[#202c33] text-[#667781] dark:text-[#8696a0]'
                }`}
              >
                {soundsOn ? 'On' : 'Muted'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  callingPreviewRef.current?.stop();
                  ringingPreviewRef.current?.stop();
                  setPreviewing('none');
                  playMessageNotification(true);
                }}
                className="px-2 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] font-medium hover:bg-[#00a884]/15 transition"
              >
                Notification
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
                className={`px-2 py-2 rounded-xl font-medium transition ${
                  previewing === 'calling'
                    ? 'bg-[#00a884] text-white'
                    : 'bg-[#f0f2f5] dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] hover:bg-[#00a884]/15'
                }`}
              >
                {previewing === 'calling' ? 'Stop Calling' : 'Calling Tone'}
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
                className={`px-2 py-2 rounded-xl font-medium transition ${
                  previewing === 'ringing'
                    ? 'bg-[#00a884] text-white'
                    : 'bg-[#f0f2f5] dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] hover:bg-[#00a884]/15'
                }`}
              >
                {previewing === 'ringing' ? 'Stop Ring' : 'Ringtone'}
              </button>
            </div>

            {typeof Notification !== 'undefined' && notifPerm !== 'granted' && (
              <button
                type="button"
                onClick={async () => {
                  const res = await Notification.requestPermission();
                  setNotifPerm(res);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-[#00a884]/40 text-xs font-medium text-[#008069] dark:text-[#00a884] hover:bg-[#00a884]/10 transition"
              >
                <Bell className="w-3.5 h-3.5" />
                {notifPerm === 'denied' ? 'Notifications blocked in browser settings' : 'Enable popup notifications'}
              </button>
            )}
          </section>

          <div className="h-px bg-[#e9edef] dark:bg-[#222d34]" />

          {/* Encrypted Email Backup */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-[#111b21] dark:text-[#e9edef]">
              <Mail className="w-4 h-4 text-[#00a884]" />
              <h3 className="text-sm font-semibold">Backup Chats to Email</h3>
            </div>
            <p className="text-xs text-[#667781] dark:text-[#8696a0]">
              Encrypts your local chat history with AES-256-GCM (PBKDF2) into a password-protected <code>.json</code> file and downloads/emails it to <strong>{me.email}</strong>.
            </p>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Lock className="w-3.5 h-3.5 text-[#8696a0] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={backupPassword}
                  onChange={(e) => setBackupPassword(e.target.value)}
                  placeholder="Set backup password"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-xs text-[#111b21] dark:text-[#e9edef] focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={busyBackup}
                onClick={handleBackupToEmail}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00a884] hover:bg-[#008069] text-white text-xs font-semibold shrink-0 disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                {busyBackup ? 'Encrypting…' : 'Backup'}
              </button>
            </div>
            {backupError && <p className="text-xs text-red-500">{backupError}</p>}
            {backupNotice && <p className="text-xs text-[#008069] dark:text-[#00a884]">{backupNotice}</p>}
          </section>

          {/* Restore from Backup */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-[#111b21] dark:text-[#e9edef]">
              <Upload className="w-4 h-4 text-[#00a884]" />
              <h3 className="text-sm font-semibold">Restore from Backup</h3>
            </div>
            <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-[#8696a0]/60 text-xs text-[#54656f] dark:text-[#8696a0] cursor-pointer hover:border-[#00a884]">
              <Upload className="w-3.5 h-3.5" />
              <span>{restoreFileName || 'Choose encrypted .json backup file'}</span>
              <input type="file" accept=".json,application/json" className="hidden" onChange={handleRestoreFilePick} />
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={restorePassword}
                onChange={(e) => setRestorePassword(e.target.value)}
                placeholder="Backup password"
                className="flex-1 px-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-xs text-[#111b21] dark:text-[#e9edef] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleRestore}
                className="px-3.5 py-2 rounded-xl bg-[#202c33] dark:bg-[#2a3942] text-white text-xs font-semibold hover:bg-[#008069]"
              >
                Restore
              </button>
            </div>
            {restoreError && <p className="text-xs text-red-500">{restoreError}</p>}
            {restoreNotice && <p className="text-xs text-[#008069] dark:text-[#00a884]">{restoreNotice}</p>}
          </section>

          <div className="h-px bg-[#e9edef] dark:bg-[#222d34]" />

          {/* Hidden Chats Vault */}
          {onOpenHiddenVault && (
            <section className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#f0f2f5] dark:bg-[#202c33]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#00a884]/15 text-[#00a884] flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef]">
                    Hidden Chats Vault
                  </p>
                  <p className="text-[11px] text-[#667781] dark:text-[#8696a0] truncate">
                    Lock &amp; hide private chats behind a 4-digit PIN
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenHiddenVault();
                }}
                className="px-3.5 py-1.5 rounded-full bg-[#008069] hover:bg-[#025144] text-white text-xs font-semibold shrink-0 transition"
              >
                Open
              </button>
            </section>
          )}

          {/* Privacy Note */}
          <div className="p-3.5 rounded-2xl bg-[#e7f8f3] dark:bg-[#025144]/30 flex items-start gap-2.5 text-xs text-[#025144] dark:text-[#a6e7d8]">
            <Shield className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Android APK builds enable <code>FLAG_SECURE</code> to block screenshots and screen recording across Dchat. EXIF metadata is stripped before photos leave your device.
            </span>
          </div>

          {/* Founder Company Card */}
          <div className="p-3.5 rounded-2xl border border-[#e9edef] dark:border-[#222d34] bg-[#f7f8fa] dark:bg-[#0d161c] flex items-center gap-3">
            <img src="/icon-192.png" alt="Dchat" className="w-10 h-10 rounded-xl shadow-sm shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#111b21] dark:text-[#e9edef]">
                Dchat
              </p>
              <p className="text-xs text-[#667781] dark:text-[#8696a0]">
                Founded by <strong className="text-[#008069] dark:text-[#00a884]">Dangi Brothers</strong>
              </p>
              <p className="text-[10px] text-[#8696a0]">
                Privacy-first messaging · Zero phone numbers
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={onWipeLocal}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Wipe local chats
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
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
      <div className="px-4 py-3.5 bg-[#008069] dark:bg-[#202c33] text-white flex items-center justify-between">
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
