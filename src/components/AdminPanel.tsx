import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  CheckCircle2,
  Download,
  ExternalLink,
  Lock,
  Phone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { localDb } from '../services/localDb';
import { isOwnerAdmin, type AdminLocalPrefs } from '../utils/adminConfig';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showSystemNotification,
} from '../utils/notifications';
import { IncomingRingtone, OutgoingCallTone, playMessageNotification } from '../utils/sounds';
import type { UserProfile } from '../types';

interface AdminPanelProps {
  firebaseUser: User | null;
  me: UserProfile;
  stats: {
    friends: number;
    chats: number;
    hiddenChats: number;
    statuses: number;
    calls: number;
    isInstalled: boolean;
  };
  prefs: AdminLocalPrefs;
  onChangePrefs: (next: AdminLocalPrefs) => void;
  onReloadLocal: () => void;
  onClose: () => void;
}

const PROJECT_ID = firebaseConfig.projectId || 'reference-metric-xtpdm';

export const AdminPanel: React.FC<AdminPanelProps> = ({
  firebaseUser,
  me,
  stats,
  prefs,
  onChangePrefs,
  onReloadLocal,
  onClose,
}) => {
  const authorized = isOwnerAdmin(firebaseUser);
  const [tab, setTab] = useState<'overview' | 'security' | 'controls'>('overview');
  const [noticeDraft, setNoticeDraft] = useState(prefs.noticeBanner);
  const [statusMsg, setStatusMsg] = useState('');
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [previewing, setPreviewing] = useState<'none' | 'calling' | 'ringing'>('none');
  const callingRef = useRef<OutgoingCallTone | null>(null);
  const ringingRef = useRef<IncomingRingtone | null>(null);

  useEffect(() => {
    return () => {
      callingRef.current?.stop();
      ringingRef.current?.stop();
    };
  }, []);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(''), 2800);
  };

  if (!authorized) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <div className="w-full max-w-sm bg-white dark:bg-[#111b21] rounded-3xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] p-6 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-red-500/15 text-red-500 flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-[#111b21] dark:text-[#e9edef]">Access Restricted</h2>
          <p className="text-xs text-[#667781] dark:text-[#8696a0]">
            Owner Admin Panel requires verified owner sign-in.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl dc-bg-primary text-white text-sm font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const isHttps = typeof window !== 'undefined' ? window.location.protocol === 'https:' : true;
  const isLocalHost = host === 'localhost' || host === '127.0.0.1';

  const handlePurgeExpired = async () => {
    const removed = await localDb.purgeExpiredMessages(me.uid);
    onReloadLocal();
    flash(`Cleaned ${removed} expired message${removed === 1 ? '' : 's'}.`);
  };

  const handleExportDiagnostics = () => {
    const report = {
      app: 'Dchat',
      brand: 'Dangi Brothers',
      generatedAt: new Date().toISOString(),
      host,
      https: isHttps,
      installed: stats.isInstalled,
      notificationPermission: notifPerm,
      stats: {
        friends: stats.friends,
        chats: stats.chats,
        hiddenChats: stats.hiddenChats,
        statuses: stats.statuses,
        calls: stats.calls,
      },
      prefs: {
        tapAnimation: prefs.tapAnimation,
        callsEnabled: prefs.callsEnabled,
      },
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dchat-diagnostics-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flash('Diagnostics report downloaded.');
  };

  const handleClearCacheReload = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      window.location.reload();
    } catch {
      window.location.reload();
    }
  };

  const consoleLinks = [
    {
      label: 'Manage Users',
      desc: 'Disable, reset, or remove accounts',
      url: `https://console.firebase.google.com/project/${PROJECT_ID}/authentication/users?utm_source=antigravity`,
    },
    {
      label: 'Sign-in Providers',
      desc: 'Enable Google or Email/Password login',
      url: `https://console.firebase.google.com/project/${PROJECT_ID}/authentication/providers?utm_source=antigravity`,
    },
    {
      label: 'Authorized Domains',
      desc: `Add "${host || 'your-domain.com'}" for login`,
      url: `https://console.firebase.google.com/project/${PROJECT_ID}/authentication/settings?utm_source=antigravity`,
    },
    {
      label: 'Database Console',
      desc: 'Inspect rules and database usage',
      url: `https://console.firebase.google.com/project/${PROJECT_ID}/firestore?utm_source=antigravity`,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] flex flex-col bg-white dark:bg-[#111b21] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden animate-fade-up"
      >
        {/* Header */}
        <div className="px-5 py-4 dc-bg-gradient text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-bold text-base leading-tight">Owner Admin Panel</h2>
              <p className="text-[11px] text-white/85 truncate">
                Verified: {firebaseUser?.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin panel"
            className="p-1.5 rounded-full hover:bg-white/15 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-4 pt-3 pb-2 shrink-0">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#f0f2f5] dark:bg-[#202c33]">
            {([
              { id: 'overview', label: 'Overview', icon: Activity },
              { id: 'security', label: 'Security', icon: ShieldCheck },
              { id: 'controls', label: 'Controls', icon: Sparkles },
            ] as const).map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    active
                      ? 'bg-white dark:bg-[#111b21] dc-text-dark shadow-sm'
                      : 'text-[#667781] dark:text-[#8696a0]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Content */}
        <div className="p-4 overflow-y-auto space-y-4 pb-safe flex-1">
          {statusMsg && (
            <div className="px-3.5 py-2 rounded-xl dc-bg-soft dc-text-dark text-xs font-semibold flex items-center gap-2 animate-fade-up">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {[
                  { label: 'Friends', value: stats.friends, icon: Users },
                  { label: 'Chats', value: stats.chats, icon: Activity },
                  { label: 'Hidden', value: stats.hiddenChats, icon: Lock },
                  { label: 'Status', value: stats.statuses, icon: Sparkles },
                  { label: 'Calls', value: stats.calls, icon: Phone },
                  { label: 'Alerts', value: notifPerm === 'granted' ? 'On' : 'Off', icon: Bell },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={card.label}
                      className="p-3.5 rounded-2xl bg-[#f7f8fa] dark:bg-[#1b272e] border border-[#e9edef] dark:border-[#24323a]"
                    >
                      <div className="flex items-center justify-between text-[#667781] dark:text-[#8696a0] mb-1">
                        <span className="text-[11px] font-medium">{card.label}</span>
                        <Icon className="w-3.5 h-3.5 dc-text-primary" />
                      </div>
                      <p className="text-xl font-bold text-[#111b21] dark:text-[#e9edef]">
                        {card.value}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-2xl bg-[#f7f8fa] dark:bg-[#1b272e] border border-[#e9edef] dark:border-[#24323a] space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#667781] dark:text-[#8696a0]">Current domain</span>
                  <span className="font-semibold text-[#111b21] dark:text-[#e9edef] truncate max-w-[60%]">
                    {host || 'Unknown'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#667781] dark:text-[#8696a0]">Connection</span>
                  <span className={`font-semibold ${isHttps || isLocalHost ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                    {isHttps ? 'Secure (HTTPS)' : isLocalHost ? 'Local Dev' : 'Not HTTPS'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#667781] dark:text-[#8696a0]">App Installed</span>
                  <span className="font-semibold text-[#111b21] dark:text-[#e9edef]">
                    {stats.isInstalled ? 'Yes' : 'Browser'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {tab === 'security' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl dc-bg-soft space-y-1.5 text-xs text-[#111b21] dark:text-[#e9edef]">
                <p className="font-bold flex items-center gap-1.5 dc-text-dark">
                  <ShieldCheck className="w-4 h-4" />
                  Protection Active
                </p>
                <p className="text-[11px] opacity-85">
                  No passwords or secret keys are stored in the app code. Admin access is locked to your verified owner login only.
                </p>
              </div>

              <div className="space-y-2">
                {consoleLinks.map((item) => (
                  <a
                    key={item.label}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#f7f8fa] dark:bg-[#1b272e] border border-[#e9edef] dark:border-[#24323a] hover:border-[var(--dc-primary)] transition"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#111b21] dark:text-[#e9edef]">
                        {item.label}
                      </p>
                      <p className="text-[11px] text-[#667781] dark:text-[#8696a0] truncate">
                        {item.desc}
                      </p>
                    </div>
                    <ExternalLink className="w-4 h-4 dc-text-primary shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="space-y-3">
              {/* Feature Toggles */}
              <div className="p-3.5 rounded-2xl bg-[#f7f8fa] dark:bg-[#1b272e] border border-[#e9edef] dark:border-[#24323a] space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-[#111b21] dark:text-[#e9edef]">
                      Screen Tap Animation
                    </p>
                    <p className="text-[11px] text-[#667781] dark:text-[#8696a0]">
                      Ripple effect on clicks and taps
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangePrefs({ ...prefs, tapAnimation: !prefs.tapAnimation })}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                      prefs.tapAnimation
                        ? 'dc-bg-primary text-white'
                        : 'bg-[#e9edef] dark:bg-[#2a3942] text-[#54656f] dark:text-[#aebac1]'
                    }`}
                  >
                    {prefs.tapAnimation ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="h-px bg-[#e9edef] dark:bg-[#24323a]" />

                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-[#111b21] dark:text-[#e9edef]">
                      Audio & Video Calls
                    </p>
                    <p className="text-[11px] text-[#667781] dark:text-[#8696a0]">
                      Allow outgoing calls on this device
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangePrefs({ ...prefs, callsEnabled: !prefs.callsEnabled })}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                      prefs.callsEnabled
                        ? 'dc-bg-primary text-white'
                        : 'bg-[#e9edef] dark:bg-[#2a3942] text-[#54656f] dark:text-[#aebac1]'
                    }`}
                  >
                    {prefs.callsEnabled ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="h-px bg-[#e9edef] dark:bg-[#24323a]" />

                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[#111b21] dark:text-[#e9edef]">
                    Top Notice Banner
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={140}
                      value={noticeDraft}
                      onChange={(e) => setNoticeDraft(e.target.value)}
                      placeholder="Optional notice message…"
                      className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#111b21] text-xs text-[#111b21] dark:text-[#e9edef] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onChangePrefs({ ...prefs, noticeBanner: noticeDraft.trim() });
                        flash(noticeDraft.trim() ? 'Notice banner updated.' : 'Notice banner cleared.');
                      }}
                      className="px-3 py-1.5 rounded-xl dc-bg-primary text-white text-xs font-semibold shrink-0"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>

              {/* Sound & Notification Tests */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const perm = await requestNotificationPermission();
                    setNotifPerm(perm);
                    if (perm === 'granted') {
                      await showSystemNotification({
                        title: 'Dchat Admin Test',
                        body: 'Notifications are working properly.',
                        tag: 'dchat-admin-test',
                      });
                      flash('Test notification sent.');
                    } else {
                      flash('Notifications are blocked in browser.');
                    }
                  }}
                  className="py-2.5 px-3 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-xs font-semibold text-[#111b21] dark:text-[#e9edef] flex items-center justify-center gap-1.5"
                >
                  <Bell className="w-3.5 h-3.5 dc-text-primary" />
                  Test Alert
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playMessageNotification(true);
                    flash('Notification sound played.');
                  }}
                  className="py-2.5 px-3 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-xs font-semibold text-[#111b21] dark:text-[#e9edef] flex items-center justify-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5 dc-text-primary" />
                  Test Sound
                </button>
                <button
                  type="button"
                  onClick={() => {
                    ringingRef.current?.stop();
                    if (previewing === 'calling') {
                      callingRef.current?.stop();
                      setPreviewing('none');
                    } else {
                      if (!callingRef.current) callingRef.current = new OutgoingCallTone();
                      callingRef.current.start(true);
                      setPreviewing('calling');
                    }
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    previewing === 'calling'
                      ? 'dc-bg-primary text-white'
                      : 'bg-[#f0f2f5] dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef]'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5" />
                  {previewing === 'calling' ? 'Stop Calling' : 'Test Calling'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    callingRef.current?.stop();
                    if (previewing === 'ringing') {
                      ringingRef.current?.stop();
                      setPreviewing('none');
                    } else {
                      if (!ringingRef.current) ringingRef.current = new IncomingRingtone();
                      ringingRef.current.start(true);
                      setPreviewing('ringing');
                    }
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    previewing === 'ringing'
                      ? 'dc-bg-primary text-white'
                      : 'bg-[#f0f2f5] dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef]'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5" />
                  {previewing === 'ringing' ? 'Stop Ring' : 'Test Ringtone'}
                </button>
              </div>

              {/* Maintenance Actions */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handlePurgeExpired}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-xs font-semibold text-[#111b21] dark:text-[#e9edef] flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5 text-amber-500" />
                  Clean Expired Messages
                </button>
                <button
                  type="button"
                  onClick={handleExportDiagnostics}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-xs font-semibold text-[#111b21] dark:text-[#e9edef] flex items-center justify-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 dc-text-primary" />
                  Export Diagnostics JSON
                </button>
                <button
                  type="button"
                  onClick={handleClearCacheReload}
                  className="w-full py-2.5 px-3 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400 text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Clear App Cache & Reload
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
