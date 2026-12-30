import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { addDoc, collection, doc, getDoc } from 'firebase/firestore';
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CircleDashed,
  Download,
  Gamepad2,
  Lock,
  MessageSquare,
  Moon,
  MoreVertical,
  Palette,
  Phone,
  Pin,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { auth, db } from './firebase';
import { localDb } from './services/localDb';
import { usePwaInstall } from './hooks/usePwaInstall';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showSystemNotification,
  updateAppUnreadBadge,
} from './utils/notifications';
import { playMessageNotification, playMessageSent, unlockAudio } from './utils/sounds';
import { applyTheme, getSavedThemeId, type ThemeId } from './utils/themes';
import {
  acceptGroupInvite,
  blockUser,
  burnRelayEnvelope,
  createGroupChat,
  declineGroupInvite,
  deleteStatusStory,
  getUserProfile,
  markStatusViewed,
  postStatusStory,
  sendChatMessageViaRelay,
  sendRelayEnvelope,
  subscribeFriendships,
  subscribeGroupInvites,
  subscribeIncomingCalls,
  subscribeIncomingRequests,
  subscribeMyGroups,
  subscribeOutgoingRequests,
  subscribePresence,
  subscribeRelayInbox,
  subscribeStatuses,
  unblockUser,
  unfriendUser,
  updatePresence,
  type RelayEnvelope,
} from './services/relayService';
import type {
  CallLogEntry,
  CallSignal,
  ChatMessage,
  ChatThread,
  Contact,
  DisappearingTimer,
  FriendRequest,
  Friendship,
  GroupChat,
  GroupInvite,
  MessageType,
  PresenceInfo,
  ReplyRef,
  StatusStory,
  TabKey,
  UserProfile,
} from './types';
import { formatChatListTime, getPairId } from './utils/format';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { CallOverlay } from './components/CallOverlay';
import { CallsTab } from './components/CallsTab';
import { ChatWindow, type DirectFileInput } from './components/ChatWindow';
import { hasVaultPin, HiddenVaultModal } from './components/HiddenVaultModal';
import { InstallModal } from './components/InstallModal';
import {
  FindFriendModal,
  ForwardModal,
  NewGroupModal,
  SettingsModal,
  ThemePickerModal,
  ViewOnceModal,
} from './components/Modals';
import { StatusTab } from './components/StatusTab';
import { AdminPanel } from './components/AdminPanel';
import { GamesHubModal } from './components/GamesHubModal';
import { ChatroomsModal } from './components/ChatroomsModal';
import { GameStage } from './components/games/GameStage';
import type { GameDef } from './data/gamesCatalog';
import {
  isOwnerAdmin,
  loadAdminPrefs,
  saveAdminPrefs,
  type AdminLocalPrefs,
} from './utils/adminConfig';
import {
  cancelDirectTransfer,
  handleP2PSignal,
  isP2PSignalPayload,
  registerLocalObjectUrl,
  retryDirectTransfer,
  setP2PTransferCallbacks,
  startDirectFileTransfer,
  type P2PTransferMeta,
} from './services/p2pFileTransfer';

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('dchat_theme');
    if (saved) return saved === 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('dchat_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const [accentTheme, setAccentTheme] = useState<ThemeId>(() => getSavedThemeId());

  useEffect(() => {
    applyTheme(accentTheme);
  }, [accentTheme]);

  const { isInstalled, isIos, showGuide, setShowGuide, promptInstall } = usePwaInstall();
  const [installBannerDismissed, setInstallBannerDismissed] = useState(false);

  // Auth & Profile
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [needsProfile, setNeedsProfile] = useState(false);

  // Navigation — STRICTLY 3 tabs: chats, status, calls
  const [activeTab, setActiveTab] = useState<TabKey>('chats');
  const [chatFilter, setChatFilter] = useState('');

  // Local-first state
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeMessages, setActiveMessages] = useState<ChatMessage[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [calls, setCalls] = useState<CallLogEntry[]>([]);

  // Live relay/social state
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [groups, setGroups] = useState<GroupChat[]>([]);
  const [groupInvites, setGroupInvites] = useState<GroupInvite[]>([]);
  const [statuses, setStatuses] = useState<StatusStory[]>([]);
  const [seenStatusIds, setSeenStatusIds] = useState<Set<string>>(new Set());
  const [activePresence, setActivePresence] = useState<PresenceInfo | null>(null);

  useEffect(() => {
    if (!profile) {
      setSeenStatusIds(new Set());
      return;
    }
    try {
      const raw = localStorage.getItem(`dchat_seen_statuses_${profile.uid}`);
      setSeenStatusIds(new Set(raw ? (JSON.parse(raw) as string[]) : []));
    } catch {
      setSeenStatusIds(new Set());
    }
  }, [profile?.uid]);

  // Call overlay
  const [outgoingCall, setOutgoingCall] = useState<{
    peer: Contact;
    callType: 'audio' | 'video';
  } | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallSignal | null>(null);

  // Modals & menus
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [gamesOpen, setGamesOpen] = useState(false);
  const [roomsOpen, setRoomsOpen] = useState(false);
  const [activeGame, setActiveGame] = useState<GameDef | null>(null);
  const [activeGameRoomId, setActiveGameRoomId] = useState<string | null>(null);
  const [adminPrefs, setAdminPrefs] = useState<AdminLocalPrefs>(() => loadAdminPrefs());
  const isAdmin = isOwnerAdmin(firebaseUser);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultMode, setVaultMode] = useState<'unlock' | 'setup'>('unlock');
  const [pendingHideChatId, setPendingHideChatId] = useState<string | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<ChatMessage | null>(null);
  const [viewOnceMsg, setViewOnceMsg] = useState<ChatMessage | null>(null);

  // Notifications & foreground in-app toast
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [notifBannerDismissed, setNotifBannerDismissed] = useState(false);
  const [msgToast, setMsgToast] = useState<{
    chatId: string;
    senderName: string;
    senderPhoto?: string;
    preview: string;
  } | null>(null);
  const msgToastTimerRef = useRef<number | null>(null);
  const lastNotifiedCallIdRef = useRef<string | null>(null);

  // Refs for fresh closures inside snapshot callbacks
  const activeChatIdRef = useRef<string | null>(null);
  activeChatIdRef.current = activeChatId;
  const profileRef = useRef<UserProfile | null>(null);
  profileRef.current = profile;

  const notifyIncomingMessage = useCallback(
    (opts: {
      chatId: string;
      senderName: string;
      senderPhoto?: string;
      preview: string;
      isOpen: boolean;
      muted?: boolean;
      hidden?: boolean;
    }) => {
      if (opts.muted || opts.hidden) return;
      playMessageNotification();

      if (document.hidden) {
        void showSystemNotification({
          title: opts.senderName || 'Dchat',
          body: opts.preview,
          chatId: opts.chatId,
          tag: opts.chatId,
        });
      } else if (!opts.isOpen) {
        setMsgToast({
          chatId: opts.chatId,
          senderName: opts.senderName || 'Dchat',
          senderPhoto: opts.senderPhoto,
          preview: opts.preview,
        });
        if (msgToastTimerRef.current) window.clearTimeout(msgToastTimerRef.current);
        msgToastTimerRef.current = window.setTimeout(() => {
          setMsgToast(null);
          msgToastTimerRef.current = null;
        }, 4500);
      }
    },
    []
  );

  // Unlock sound on first interaction & listen for notification click deep-links
  useEffect(() => {
    const onFirstGesture = () => unlockAudio();
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { once: true, passive: true });

    const openFromNotification = (chatId?: string) => {
      if (!chatId) return;
      setActiveTab('chats');
      setActiveChatId(chatId);
      setMsgToast(null);
    };

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'OPEN_CHAT' && typeof event.data.chatId === 'string') {
        openFromNotification(event.data.chatId);
      }
    };
    const onCustomOpenChat = (event: Event) => {
      const detail = (event as CustomEvent<{ chatId?: string }>).detail;
      openFromNotification(detail?.chatId);
    };
    const onVisibilitySync = () => {
      if (!document.hidden) setNotifPerm(getNotificationPermission());
    };

    navigator.serviceWorker?.addEventListener?.('message', onSwMessage);
    window.addEventListener('dchat-open-chat', onCustomOpenChat);
    document.addEventListener('visibilitychange', onVisibilitySync);

    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      navigator.serviceWorker?.removeEventListener?.('message', onSwMessage);
      window.removeEventListener('dchat-open-chat', onCustomOpenChat);
      document.removeEventListener('visibilitychange', onVisibilitySync);
      if (msgToastTimerRef.current) window.clearTimeout(msgToastTimerRef.current);
    };
  }, []);

  // Open ?chat=<id> deep-link once signed in
  useEffect(() => {
    if (!profile) return;
    try {
      const url = new URL(window.location.href);
      const chatParam = url.searchParams.get('chat');
      if (chatParam) {
        setActiveTab('chats');
        setActiveChatId(chatParam);
        url.searchParams.delete('chat');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // ignore invalid URL
    }
  }, [profile]);

  const reloadLocalState = useCallback(async (uid: string) => {
    const [localChats, localContacts, localCalls] = await Promise.all([
      localDb.getChats(uid),
      localDb.getContacts(uid),
      localDb.getCalls(uid),
    ]);
    setThreads(localChats);
    setContacts(localContacts);
    setCalls(localCalls);
    if (activeChatIdRef.current) {
      setActiveMessages(await localDb.getMessages(uid, activeChatIdRef.current));
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setNeedsProfile(false);
        setThreads([]);
        setActiveMessages([]);
        setActiveChatId(null);
        setContacts([]);
        setCalls([]);
        setAuthReady(true);
        return;
      }

      if (!user.emailVerified) {
        setProfile(null);
        setNeedsProfile(true);
        setAuthReady(true);
        return;
      }

      try {
        const p = await getUserProfile(user.uid);
        if (p) {
          setProfile(p);
          setNeedsProfile(false);
          await reloadLocalState(user.uid);
        } else {
          setProfile(null);
          setNeedsProfile(true);
        }
      } catch {
        setNeedsProfile(true);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [reloadLocalState]);

  // Presence lifecycle
  useEffect(() => {
    if (!profile) return;
    updatePresence(profile.uid, true, '');
    const onVis = () => updatePresence(profile.uid, !document.hidden, '');
    const onUnload = () => updatePresence(profile.uid, false, '');
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('beforeunload', onUnload);
      updatePresence(profile.uid, false, '');
    };
  }, [profile]);

  // Sync friendships -> local contacts
  useEffect(() => {
    if (!profile) return;
    const unsub = subscribeFriendships(profile.uid, async (items) => {
      setFriendships(items);
      for (const f of items) {
        const peerUid = f.members.find((id) => id !== profile.uid);
        if (!peerUid) continue;
        const existing = await localDb.getContacts(profile.uid);
        let contact = existing.find((c) => c.uid === peerUid);
        if (!contact) {
          const reqSnap = await getDoc(doc(db, 'friendRequests', f.id)).catch(() => null);
          if (reqSnap?.exists()) {
            const rq = reqSnap.data() as FriendRequest;
            const isPeerFrom = rq.fromUid === peerUid;
            contact = {
              uid: peerUid,
              displayName: isPeerFrom ? rq.fromName : rq.toName,
              username: isPeerFrom ? rq.fromUsername : rq.toUsername,
              photoURL: (isPeerFrom ? rq.fromPhoto : rq.toPhoto) || '',
              blocked: f.status === 'blocked',
              addedAt: Date.now(),
            };
            await localDb.saveContact(profile.uid, contact);
          }
        } else if (contact.blocked !== (f.status === 'blocked')) {
          contact = { ...contact, blocked: f.status === 'blocked' };
          await localDb.saveContact(profile.uid, contact);
        }
        // Ensure a 1-on-1 chat thread slot exists locally
        if (contact && f.status === 'active') {
          const chatId = getPairId(profile.uid, peerUid);
          const allChats = await localDb.getChats(profile.uid);
          if (!allChats.some((t) => t.chatId === chatId)) {
            await localDb.saveChat(profile.uid, {
              chatId,
              isGroup: false,
              peerUid,
              name: contact.displayName,
              username: contact.username,
              photoURL: contact.photoURL,
              members: [profile.uid, peerUid],
              lastMessageText: '',
              lastMessageTime: contact.addedAt,
              unreadCount: 0,
              disappearingTimer: 0,
            });
          }
        }
      }
      await reloadLocalState(profile.uid);
    });
    return () => unsub();
  }, [profile, reloadLocalState]);

  // Friend requests, groups, statuses, incoming calls
  useEffect(() => {
    if (!profile) return;
    const unsubs = [
      subscribeIncomingRequests(profile.uid, setIncomingRequests),
      subscribeOutgoingRequests(profile.uid, setOutgoingRequests),
      subscribeMyGroups(profile.uid, async (gs) => {
        setGroups(gs);
        const existing = await localDb.getChats(profile.uid);
        for (const g of gs) {
          if (!existing.some((t) => t.chatId === g.id)) {
            await localDb.saveChat(profile.uid, {
              chatId: g.id,
              isGroup: true,
              groupId: g.id,
              name: g.name,
              photoURL: g.photoURL || '',
              members: g.members,
              lastMessageText: 'Group created',
              lastMessageTime: g.createdAt,
              unreadCount: 0,
              disappearingTimer: 0,
            });
          }
        }
        setThreads(await localDb.getChats(profile.uid));
      }),
      subscribeGroupInvites(profile.uid, setGroupInvites),
      subscribeStatuses(profile.uid, setStatuses),
      subscribeIncomingCalls(profile.uid, (list) => {
        if (list.length > 0 && !outgoingCall) {
          const call = list[0];
          setIncomingCall((prev) => (prev ? prev : call));
          if (document.hidden && lastNotifiedCallIdRef.current !== call.id) {
            lastNotifiedCallIdRef.current = call.id;
            void showSystemNotification({
              title: call.fromName || 'Incoming call',
              body: call.callType === 'video' ? 'Incoming video call' : 'Incoming audio call',
              tag: 'dchat-call',
              requireInteraction: true,
            });
          }
        } else if (list.length === 0) {
          // Do NOT clear incomingCall here — when the receiver picks up, status becomes 'answered'
          // and leaves the 'ringing' query. CallOverlay monitors the call doc directly and ends cleanly.
          lastNotifiedCallIdRef.current = null;
        }
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [profile, outgoingCall]);

  // Wire Direct Device-to-Device (Zero-Database) File & Video Transfer Callbacks
  useEffect(() => {
    if (!profile) return;
    setP2PTransferCallbacks({
      onIncomingMeta: async (meta: P2PTransferMeta) => {
        const me = profileRef.current;
        if (!me) return;
        const prior = await localDb.getMessage(me.uid, meta.messageId);
        if (prior) return;
        const isOpen = activeChatIdRef.current === meta.chatId;
        const incomingMsg: ChatMessage = {
          id: meta.messageId,
          chatId: meta.chatId,
          senderUid: meta.senderUid,
          senderName: meta.senderName,
          senderPhoto: meta.senderPhoto || '',
          type: meta.type,
          text: meta.text,
          fileName: meta.fileName,
          fileSize: meta.fileSize,
          mimeType: meta.mimeType,
          durationSec: meta.durationSec,
          waveform: meta.waveform,
          replyTo: meta.replyTo,
          reactions: {},
          forwarded: meta.forwarded,
          viewOnce: meta.viewOnce,
          status: isOpen ? 'seen' : 'delivered',
          timestamp: meta.timestamp,
          expiresAt: meta.expiresAt,
          localMediaId: meta.messageId,
          transferMode: 'direct',
          transferState: 'connecting',
          transferProgress: 0,
          transferredBytes: 0,
        };
        await localDb.saveMessage(me.uid, incomingMsg);
        const allChats = await localDb.getChats(me.uid);
        const existing = allChats.find((t) => t.chatId === meta.chatId);
        const preview =
          meta.type === 'video'
            ? meta.fileName || 'Video'
            : meta.type === 'audio'
              ? 'Voice note'
              : meta.fileName || meta.type;
        await localDb.saveChat(
          me.uid,
          existing
            ? {
                ...existing,
                lastMessageText: preview,
                lastMessageType: meta.type,
                lastMessageTime: meta.timestamp,
                lastMessageSenderUid: meta.senderUid,
                lastMessageStatus: isOpen ? 'seen' : 'delivered',
                unreadCount: isOpen ? 0 : (existing.unreadCount || 0) + 1,
              }
            : {
                chatId: meta.chatId,
                isGroup: !meta.chatId.includes('_'),
                peerUid: meta.senderUid,
                name: meta.senderName,
                photoURL: meta.senderPhoto || '',
                members: [me.uid, meta.senderUid],
                lastMessageText: preview,
                lastMessageType: meta.type,
                lastMessageTime: meta.timestamp,
                lastMessageSenderUid: meta.senderUid,
                lastMessageStatus: isOpen ? 'seen' : 'delivered',
                unreadCount: isOpen ? 0 : 1,
                disappearingTimer: 0,
              }
        );
        notifyIncomingMessage({
          chatId: meta.chatId,
          senderName: meta.senderName,
          senderPhoto: meta.senderPhoto,
          preview,
          isOpen,
          muted: existing?.muted,
          hidden: existing?.hidden,
        });
        await reloadLocalState(me.uid);
      },
      onProgress: async (u) => {
        const me = profileRef.current;
        if (!me) return;
        // Smooth live UI update without hammering IndexedDB on every 16 KB chunk
        if (activeChatIdRef.current === u.chatId) {
          setActiveMessages((prev) =>
            prev.map((m) =>
              m.id === u.messageId
                ? {
                    ...m,
                    transferState: u.state,
                    transferProgress: u.progress,
                    transferredBytes: u.transferredBytes,
                    transferError: u.error,
                    status:
                      u.state === 'completed' && u.direction === 'send' ? 'delivered' : m.status,
                  }
                : m
            )
          );
        }
        if (u.state !== 'transferring') {
          const existing = await localDb.getMessage(me.uid, u.messageId);
          if (existing) {
            await localDb.saveMessage(me.uid, {
              ...existing,
              transferState: u.state,
              transferProgress: u.progress,
              transferredBytes: u.transferredBytes,
              transferError: u.error,
              status:
                u.state === 'completed' && u.direction === 'send' ? 'delivered' : existing.status,
            });
            await reloadLocalState(me.uid);
          }
        }
      },
      onReceivedComplete: async (meta, blob) => {
        const me = profileRef.current;
        if (!me) return;
        await localDb.saveMediaBlob(me.uid, {
          id: meta.messageId,
          chatId: meta.chatId,
          blob,
          mimeType: meta.mimeType,
          fileName: meta.fileName,
          fileSize: blob.size,
          createdAt: Date.now(),
        });
        const existing = await localDb.getMessage(me.uid, meta.messageId);
        if (existing) {
          await localDb.saveMessage(me.uid, {
            ...existing,
            fileSize: blob.size,
            localMediaId: meta.messageId,
            transferState: 'completed',
            transferProgress: 100,
            transferredBytes: blob.size,
            transferError: undefined,
          });
        }
        const isOpen = activeChatIdRef.current === meta.chatId;
        await sendRelayEnvelope(me.uid, meta.senderUid, meta.chatId, 'receipt', {
          messageId: meta.messageId,
          status: isOpen ? 'seen' : 'delivered',
        }).catch(() => {});
        await reloadLocalState(me.uid);
      },
    });
  }, [profile, reloadLocalState, notifyIncomingMessage]);

  // Burn-After-Delivery Relay Inbox Processor
  useEffect(() => {
    if (!profile) return;
    const unsub = subscribeRelayInbox(profile.uid, async (env: RelayEnvelope) => {
      const me = profileRef.current;
      if (!me) return;

      try {
        const data = JSON.parse(env.payload);
        if (!data || typeof data !== 'object') return;

        if (env.kind === 'message' && isP2PSignalPayload(data)) {
          // Ephemeral direct file/video transfer signaling — never saved as a text message
          await handleP2PSignal(me.uid, env.fromUid, env.chatId, data);
          return;
        }

        if (env.kind === 'message') {
          const msg = data as ChatMessage;
          // Strictly verify envelope authenticity to prevent cross-thread spoofing
          if (
            typeof msg.id !== 'string' ||
            msg.chatId !== env.chatId ||
            msg.senderUid !== env.fromUid
          ) {
            return;
          }
          const prior = await localDb.getMessage(me.uid, msg.id);
          if (prior) {
            return;
          }
          const isOpen = activeChatIdRef.current === msg.chatId;
          const incomingMsg: ChatMessage = {
            ...msg,
            status: isOpen ? 'seen' : 'delivered',
          };
          await localDb.saveMessage(me.uid, incomingMsg);

          // Update or create thread
          const allChats = await localDb.getChats(me.uid);
          const existing = allChats.find((t) => t.chatId === msg.chatId);
          const preview =
            msg.type === 'text'
              ? msg.text
              : msg.viewOnce
                ? 'View-once photo'
                : msg.type === 'audio'
                  ? 'Voice note'
                  : msg.fileName || msg.type;
          const nextThread: ChatThread = existing
            ? {
                ...existing,
                lastMessageText: preview,
                lastMessageType: msg.type,
                lastMessageTime: msg.timestamp,
                lastMessageSenderUid: msg.senderUid,
                lastMessageStatus: isOpen ? 'seen' : 'delivered',
                unreadCount: isOpen ? 0 : (existing.unreadCount || 0) + 1,
              }
            : {
                chatId: msg.chatId,
                isGroup: !msg.chatId.includes('_'),
                peerUid: msg.senderUid,
                name: msg.senderName,
                photoURL: msg.senderPhoto || '',
                members: [me.uid, msg.senderUid],
                lastMessageText: preview,
                lastMessageType: msg.type,
                lastMessageTime: msg.timestamp,
                lastMessageSenderUid: msg.senderUid,
                lastMessageStatus: isOpen ? 'seen' : 'delivered',
                unreadCount: isOpen ? 0 : 1,
                disappearingTimer: 0,
              };
          await localDb.saveChat(me.uid, nextThread);

          // Send delivery / seen receipt back to sender via relay
          await sendRelayEnvelope(me.uid, env.fromUid, msg.chatId, 'receipt', {
            messageId: msg.id,
            status: isOpen ? 'seen' : 'delivered',
          }).catch(() => {});

          // Sound + OS notification (via Service Worker) or foreground toast (respect mute & hidden privacy)
          notifyIncomingMessage({
            chatId: msg.chatId,
            senderName: msg.senderName,
            senderPhoto: msg.senderPhoto,
            preview,
            isOpen,
            muted: nextThread.muted,
            hidden: nextThread.hidden,
          });

          await reloadLocalState(me.uid);
        } else if (env.kind === 'receipt') {
          const { messageId, status } = data as { messageId: string; status: 'delivered' | 'seen' };
          if (typeof messageId !== 'string' || (status !== 'delivered' && status !== 'seen')) return;
          const target = await localDb.getMessage(me.uid, messageId);
          if (target && target.chatId === env.chatId && target.senderUid === me.uid) {
            const rank = { sending: 0, sent: 1, delivered: 2, seen: 3 };
            if (rank[status] > rank[target.status]) {
              await localDb.saveMessage(me.uid, { ...target, status });
              const chats = await localDb.getChats(me.uid);
              const th = chats.find((c) => c.chatId === target.chatId);
              if (th && th.lastMessageTime === target.timestamp) {
                await localDb.saveChat(me.uid, { ...th, lastMessageStatus: status });
              }
              await reloadLocalState(me.uid);
            }
          }
        } else if (env.kind === 'edit') {
          const { messageId, newText } = data as { messageId: string; newText: string };
          if (typeof messageId !== 'string' || typeof newText !== 'string') return;
          const target = await localDb.getMessage(me.uid, messageId);
          if (target && target.chatId === env.chatId && target.senderUid === env.fromUid) {
            await localDb.saveMessage(me.uid, { ...target, text: newText, edited: true });
            await reloadLocalState(me.uid);
          }
        } else if (env.kind === 'delete') {
          const { messageId } = data as { messageId: string };
          if (typeof messageId !== 'string') return;
          const target = await localDb.getMessage(me.uid, messageId);
          if (target && target.chatId === env.chatId && target.senderUid === env.fromUid) {
            await localDb.saveMessage(me.uid, {
              ...target,
              text: '',
              mediaDataUrl: undefined,
              deletedForEveryone: true,
            });
            await reloadLocalState(me.uid);
          }
        } else if (env.kind === 'reaction') {
          const { messageId, uid, emoji } = data as {
            messageId: string;
            uid: string;
            emoji: string;
          };
          if (typeof messageId !== 'string' || typeof emoji !== 'string') return;
          const target = await localDb.getMessage(me.uid, messageId);
          if (target && target.chatId === env.chatId && uid === env.fromUid) {
            const next = { ...(target.reactions || {}) };
            if (next[uid] === emoji) delete next[uid];
            else next[uid] = emoji;
            await localDb.saveMessage(me.uid, { ...target, reactions: next });
            await reloadLocalState(me.uid);
          }
        } else if (env.kind === 'group_sync') {
          const g = data as GroupChat;
          if (g?.id) {
            const gSnap = await getDoc(doc(db, 'groups', g.id)).catch(() => null);
            if (gSnap?.exists()) {
              const verified = gSnap.data() as GroupChat;
              if (verified.members.includes(me.uid)) {
                await localDb.saveChat(me.uid, {
                  chatId: verified.id,
                  isGroup: true,
                  groupId: verified.id,
                  name: verified.name,
                  photoURL: verified.photoURL || '',
                  members: verified.members,
                  lastMessageText: 'Group created',
                  lastMessageTime: verified.createdAt,
                  unreadCount: 0,
                  disappearingTimer: 0,
                });
                await reloadLocalState(me.uid);
              }
            }
          }
        }
      } catch {
        // Ignore malformed relay envelope and burn it in finally
      } finally {
        // BURN AFTER DELIVERY — immediately delete envelope from server
        await burnRelayEnvelope(env.id);
      }
    });
    return () => unsub();
  }, [profile, reloadLocalState, notifyIncomingMessage]);

  // Periodic purge of disappearing messages
  useEffect(() => {
    if (!profile) return;
    const t = window.setInterval(async () => {
      const removed = await localDb.purgeExpiredMessages(profile.uid);
      if (removed > 0) await reloadLocalState(profile.uid);
    }, 10_000);
    return () => clearInterval(t);
  }, [profile, reloadLocalState]);

  // Active chat presence subscription + mark unread messages as Seen
  const activeThread = useMemo(
    () => threads.find((t) => t.chatId === activeChatId) || null,
    [threads, activeChatId]
  );

  useEffect(() => {
    if (!profile || !activeChatId) {
      setActiveMessages([]);
      setActivePresence(null);
      return;
    }

    let unsubPresence: (() => void) | null = null;
    (async () => {
      const msgs = await localDb.getMessages(profile.uid, activeChatId);
      setActiveMessages(msgs);

      // Clear unread badge
      const allChats = await localDb.getChats(profile.uid);
      const th = allChats.find((t) => t.chatId === activeChatId);
      if (th && th.unreadCount > 0) {
        await localDb.saveChat(profile.uid, { ...th, unreadCount: 0 });
        setThreads(await localDb.getChats(profile.uid));
      }

      // Send blue-tick seen receipts for unseen incoming messages
      for (const m of msgs) {
        if (m.senderUid !== profile.uid && m.status !== 'seen') {
          await localDb.saveMessage(profile.uid, { ...m, status: 'seen' });
          await sendRelayEnvelope(profile.uid, m.senderUid, activeChatId, 'receipt', {
            messageId: m.id,
            status: 'seen',
          }).catch(() => {});
        }
      }
    })();

    if (activeThread && !activeThread.isGroup && activeThread.peerUid) {
      unsubPresence = subscribePresence(activeThread.peerUid, setActivePresence);
    }

    return () => unsubPresence?.();
  }, [profile, activeChatId, activeThread?.peerUid, activeThread?.isGroup]);

  // Actions
  const openChatWithFriend = async (friend: Contact) => {
    if (!profile) return;
    const chatId = getPairId(profile.uid, friend.uid);
    const existing = threads.find((t) => t.chatId === chatId);
    if (!existing) {
      const newThread: ChatThread = {
        chatId,
        isGroup: false,
        peerUid: friend.uid,
        name: friend.displayName,
        username: friend.username,
        photoURL: friend.photoURL,
        members: [profile.uid, friend.uid],
        lastMessageText: '',
        lastMessageTime: Date.now(),
        unreadCount: 0,
        disappearingTimer: 0,
      };
      await localDb.saveChat(profile.uid, newThread);
      setThreads(await localDb.getChats(profile.uid));
    }
    setActiveTab('chats');
    setActiveChatId(chatId);
  };

  const getRecipients = (thread: ChatThread): string[] => {
    if (!profile) return [];
    if (thread.isGroup) {
      const grp = groups.find((g) => g.id === thread.groupId || g.id === thread.chatId);
      const mems = grp?.members || thread.members || [];
      return mems.filter((id) => id !== profile.uid);
    }
    return thread.peerUid ? [thread.peerUid] : [];
  };

  const handleSendMessage = async (
    targetThread: ChatThread,
    input: {
      type: MessageType;
      text: string;
      mediaDataUrl?: string;
      fileName?: string;
      fileSize?: number;
      mimeType?: string;
      durationSec?: number;
      waveform?: number[];
      replyTo?: ReplyRef;
      viewOnce?: boolean;
      forwarded?: boolean;
    }
  ) => {
    if (!profile) return;
    const now = Date.now();
    const expiresAt =
      targetThread.disappearingTimer > 0
        ? now + targetThread.disappearingTimer * 1000
        : undefined;

    const msg: ChatMessage = {
      id: `m_${now}_${Math.random().toString(36).slice(2, 8)}`,
      chatId: targetThread.chatId,
      senderUid: profile.uid,
      senderName: profile.displayName,
      senderPhoto: profile.photoURL || '',
      type: input.type,
      text: input.text,
      mediaDataUrl: input.mediaDataUrl,
      fileName: input.fileName,
      fileSize: input.fileSize,
      mimeType: input.mimeType,
      durationSec: input.durationSec,
      waveform: input.waveform,
      replyTo: input.replyTo,
      reactions: {},
      forwarded: input.forwarded,
      viewOnce: input.viewOnce,
      status: 'sending',
      timestamp: now,
      expiresAt,
    };

    const preview =
      msg.type === 'text'
        ? msg.text
        : msg.viewOnce
          ? 'View-once photo'
          : msg.type === 'audio'
            ? 'Voice note'
            : msg.fileName || msg.type;

    await localDb.saveMessage(profile.uid, msg);
    playMessageSent();
    await localDb.saveChat(profile.uid, {
      ...targetThread,
      lastMessageText: preview,
      lastMessageType: msg.type,
      lastMessageTime: now,
      lastMessageSenderUid: profile.uid,
      lastMessageStatus: 'sending',
    });
    await reloadLocalState(profile.uid);

    try {
      const recipients = getRecipients(targetThread);
      await sendChatMessageViaRelay(profile, recipients, msg);
      await localDb.saveMessage(profile.uid, { ...msg, status: 'sent' });
      await localDb.saveChat(profile.uid, {
        ...targetThread,
        lastMessageText: preview,
        lastMessageType: msg.type,
        lastMessageTime: now,
        lastMessageSenderUid: profile.uid,
        lastMessageStatus: 'sent',
      });
      await reloadLocalState(profile.uid);
    } catch (err) {
      console.error('Send error:', err);
    }
  };

  // Send videos, big files (> 420 KB), and voice notes cleanly:
  // - ALL videos & any file/voice note > 420 KB stream DIRECTLY P2P (zero cloud DB storage!)
  // - Small voice notes / small files <= 420 KB go through Burn-After-Delivery relay so offline friends still receive them
  const handleSendFileDirect = async (targetThread: ChatThread, input: DirectFileInput) => {
    if (!profile) return;
    const now = Date.now();
    const id = `m_${now}_${Math.random().toString(36).slice(2, 8)}`;
    const expiresAt =
      targetThread.disappearingTimer > 0
        ? now + targetThread.disappearingTimer * 1000
        : undefined;
    const useDirect = input.type === 'video' || input.blob.size > 420_000;

    const preview =
      input.type === 'audio'
        ? 'Voice note'
        : input.type === 'video'
          ? input.fileName || 'Video'
          : input.fileName || input.type;

    if (!useDirect) {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read file'));
        reader.readAsDataURL(input.blob);
      });
      await handleSendMessage(targetThread, {
        type: input.type,
        text: input.text,
        mediaDataUrl: dataUrl,
        fileName: input.fileName,
        fileSize: input.blob.size,
        mimeType: input.mimeType,
        durationSec: input.durationSec,
        waveform: input.waveform,
        replyTo: input.replyTo,
      });
      return;
    }

    // Save locally on sender's device so sender can replay/download immediately
    registerLocalObjectUrl(id, input.blob);
    await localDb.saveMediaBlob(profile.uid, {
      id,
      chatId: targetThread.chatId,
      blob: input.blob,
      mimeType: input.mimeType,
      fileName: input.fileName,
      fileSize: input.blob.size,
      createdAt: now,
    });

    const msg: ChatMessage = {
      id,
      chatId: targetThread.chatId,
      senderUid: profile.uid,
      senderName: profile.displayName,
      senderPhoto: profile.photoURL || '',
      type: input.type,
      text: input.text,
      fileName: input.fileName,
      fileSize: input.blob.size,
      mimeType: input.mimeType,
      durationSec: input.durationSec,
      waveform: input.waveform,
      replyTo: input.replyTo,
      reactions: {},
      status: 'sending',
      timestamp: now,
      expiresAt,
      localMediaId: id,
      transferMode: 'direct',
      transferState: 'connecting',
      transferProgress: 0,
      transferredBytes: 0,
    };

    await localDb.saveMessage(profile.uid, msg);
    playMessageSent();
    await localDb.saveChat(profile.uid, {
      ...targetThread,
      lastMessageText: preview,
      lastMessageType: input.type,
      lastMessageTime: now,
      lastMessageSenderUid: profile.uid,
      lastMessageStatus: 'sending',
    });
    await reloadLocalState(profile.uid);

    const recipients = getRecipients(targetThread);
    await startDirectFileTransfer(profile, recipients, input.blob, {
      messageId: id,
      chatId: targetThread.chatId,
      senderUid: profile.uid,
      senderName: profile.displayName,
      senderPhoto: profile.photoURL || '',
      type: input.type,
      text: input.text,
      fileName: input.fileName,
      fileSize: input.blob.size,
      mimeType: input.mimeType,
      durationSec: input.durationSec,
      waveform: input.waveform,
      replyTo: input.replyTo,
      timestamp: now,
      expiresAt,
    });
  };

  const handleRetryTransfer = async (msg: ChatMessage) => {
    if (!profile) return;
    await retryDirectTransfer(profile, msg.id);
  };

  const handleCancelTransfer = (msg: ChatMessage) => {
    if (!profile) return;
    cancelDirectTransfer(profile.uid, msg.id);
  };

  const handleEditMessage = async (msg: ChatMessage, newText: string) => {
    if (!profile || !activeThread) return;
    await localDb.saveMessage(profile.uid, { ...msg, text: newText, edited: true });
    await reloadLocalState(profile.uid);
    await Promise.all(
      getRecipients(activeThread).map((toUid) =>
        sendRelayEnvelope(profile.uid, toUid, activeThread.chatId, 'edit', {
          messageId: msg.id,
          newText,
        })
      )
    );
  };

  const handleDeleteForEveryone = async (msg: ChatMessage) => {
    if (!profile || !activeThread) return;
    await localDb.saveMessage(profile.uid, {
      ...msg,
      text: '',
      mediaDataUrl: undefined,
      deletedForEveryone: true,
    });
    await reloadLocalState(profile.uid);
    await Promise.all(
      getRecipients(activeThread).map((toUid) =>
        sendRelayEnvelope(profile.uid, toUid, activeThread.chatId, 'delete', {
          messageId: msg.id,
        })
      )
    );
  };

  const handleReact = async (msg: ChatMessage, emoji: string) => {
    if (!profile || !activeThread) return;
    const next = { ...(msg.reactions || {}) };
    if (next[profile.uid] === emoji) delete next[profile.uid];
    else next[profile.uid] = emoji;
    await localDb.saveMessage(profile.uid, { ...msg, reactions: next });
    await reloadLocalState(profile.uid);
    await Promise.all(
      getRecipients(activeThread).map((toUid) =>
        sendRelayEnvelope(profile.uid, toUid, activeThread.chatId, 'reaction', {
          messageId: msg.id,
          uid: profile.uid,
          emoji,
        })
      )
    );
  };

  const handleOpenViewOnce = async (msg: ChatMessage) => {
    if (!profile || msg.viewOnceOpened) return;
    setViewOnceMsg(msg);
  };

  const handleCloseViewOnce = async () => {
    if (profile && viewOnceMsg) {
      // Shred payload after viewing once
      await localDb.saveMessage(profile.uid, {
        ...viewOnceMsg,
        mediaDataUrl: undefined,
        viewOnceOpened: true,
      });
      await reloadLocalState(profile.uid);
    }
    setViewOnceMsg(null);
  };

  const handleChangeTimer = async (timer: DisappearingTimer) => {
    if (!profile || !activeThread) return;
    await localDb.saveChat(profile.uid, { ...activeThread, disappearingTimer: timer });
    await reloadLocalState(profile.uid);
  };

  const handleBlockToggle = async () => {
    if (!profile || !activeThread?.peerUid) return;
    const pairId = getPairId(profile.uid, activeThread.peerUid);
    const f = friendships.find((x) => x.id === pairId);
    if (f?.status === 'blocked') {
      await unblockUser(profile.uid, activeThread.peerUid);
    } else {
      await blockUser(profile.uid, activeThread.peerUid);
    }
  };

  const handleUnfriend = async () => {
    if (!profile || !activeThread?.peerUid) return;
    await unfriendUser(profile.uid, activeThread.peerUid);
    await localDb.deleteContact(profile.uid, activeThread.peerUid);
    await localDb.deleteChat(profile.uid, activeThread.chatId);
    setActiveChatId(null);
    await reloadLocalState(profile.uid);
  };

  const handlePostStatus = async (story: {
    type: 'text' | 'image' | 'video';
    content: string;
    caption?: string;
    bgColor?: string;
  }) => {
    if (!profile) return;
    const friendUids = contacts.filter((c) => !c.blocked).map((c) => c.uid);
    await postStatusStory(profile, friendUids, story);
  };

  const handleReplyToStatus = async (story: StatusStory, text: string) => {
    if (!profile) return;
    const friend = contacts.find((c) => c.uid === story.ownerUid) || {
      uid: story.ownerUid,
      displayName: story.ownerName,
      username: story.ownerUsername,
      photoURL: story.ownerPhoto,
      addedAt: Date.now(),
    };
    const chatId = getPairId(profile.uid, friend.uid);
    let target = threads.find((t) => t.chatId === chatId);
    if (!target) {
      target = {
        chatId,
        isGroup: false,
        peerUid: friend.uid,
        name: friend.displayName,
        username: friend.username,
        photoURL: friend.photoURL,
        members: [profile.uid, friend.uid],
        lastMessageText: '',
        lastMessageTime: Date.now(),
        unreadCount: 0,
        disappearingTimer: 0,
      };
      await localDb.saveChat(profile.uid, target);
    }
    await handleSendMessage(target, {
      type: 'text',
      text,
      replyTo: {
        messageId: story.id,
        senderName: story.ownerName,
        textPreview: story.type === 'text' ? story.content.slice(0, 60) : `${story.type} status`,
        type: 'text',
      },
    });
    setActiveTab('chats');
    setActiveChatId(chatId);
  };

  const handleCallEnded = async (log: CallLogEntry) => {
    setOutgoingCall(null);
    setIncomingCall(null);
    if (!profile) return;
    await localDb.saveCall(profile.uid, log);
    setCalls(await localDb.getCalls(profile.uid));
  };

  const handleToggleHidden = async (thread: ChatThread) => {
    if (!profile) return;
    if (!thread.hidden && !hasVaultPin(profile.uid)) {
      setPendingHideChatId(thread.chatId);
      setVaultMode('setup');
      setVaultOpen(true);
      return;
    }
    const nextHidden = !thread.hidden;
    await localDb.saveChat(profile.uid, { ...thread, hidden: nextHidden });
    if (nextHidden && activeChatId === thread.chatId) {
      setActiveChatId(null);
    }
    await reloadLocalState(profile.uid);
  };

  const handleTogglePin = async (thread: ChatThread) => {
    if (!profile) return;
    await localDb.saveChat(profile.uid, { ...thread, pinned: !thread.pinned });
    await reloadLocalState(profile.uid);
  };

  const handleToggleMute = async (thread: ChatThread) => {
    if (!profile) return;
    await localDb.saveChat(profile.uid, { ...thread, muted: !thread.muted });
    await reloadLocalState(profile.uid);
  };

  const hiddenThreads = useMemo(
    () => threads.filter((t) => Boolean(t.hidden)),
    [threads]
  );

  const visibleThreads = useMemo(
    () => threads.filter((t) => !t.hidden),
    [threads]
  );

  const filteredThreads = useMemo(() => {
    const q = chatFilter.trim().toLowerCase();
    if (!q) return visibleThreads;
    return visibleThreads.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.username && t.username.toLowerCase().includes(q)) ||
        t.lastMessageText.toLowerCase().includes(q)
    );
  }, [visibleThreads, chatFilter]);

  const activeIsBlocked = useMemo(() => {
    if (!profile || !activeThread?.peerUid) return false;
    const pairId = getPairId(profile.uid, activeThread.peerUid);
    return friendships.some((f) => f.id === pairId && f.status === 'blocked');
  }, [profile, activeThread, friendships]);

  const visibleStatuses = useMemo(() => {
    if (!profile) return [];
    const allowed = new Set(contacts.filter((c) => !c.blocked).map((c) => c.uid));
    allowed.add(profile.uid);
    return statuses.filter((s) => allowed.has(s.ownerUid) && Array.isArray(s.viewers));
  }, [statuses, contacts, profile]);

  const totalUnread = useMemo(
    () => visibleThreads.reduce((acc, t) => acc + (t.unreadCount || 0), 0),
    [visibleThreads]
  );
  const hiddenUnread = useMemo(
    () => hiddenThreads.reduce((acc, t) => acc + (t.unreadCount || 0), 0),
    [hiddenThreads]
  );

  useEffect(() => {
    updateAppUnreadBadge(profile ? totalUnread : 0);
  }, [profile, totalUnread]);

  // Loading splash
  if (!authReady) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-[#f0f2f5] dark:bg-[#0b141a]">
        <div className="w-14 h-14 rounded-2xl dc-bg-gradient text-white flex items-center justify-center shadow-lg mb-3">
          <ShieldCheck className="w-8 h-8" />
        </div>
        <h1 className="text-lg font-bold text-[#111b21] dark:text-[#e9edef]">Dchat</h1>
        <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-1">Loading private workspace…</p>
      </div>
    );
  }

  // Auth / Email Verification / Onboarding
  if (!firebaseUser || !firebaseUser.emailVerified || needsProfile || !profile) {
    return (
      <>
        <AuthScreen
          firebaseUser={firebaseUser}
          needsProfile={needsProfile}
          isInstalled={isInstalled}
          onInstallApp={promptInstall}
          onProfileCompleted={async (p) => {
            setProfile(p);
            setNeedsProfile(false);
            await reloadLocalState(p.uid);
          }}
        />
        {showGuide && <InstallModal isIos={isIos} onClose={() => setShowGuide(false)} />}
      </>
    );
  }

  return (
    <div
      className="h-full w-full flex bg-[#f0f2f5] dark:bg-[#0b141a] overflow-hidden"
      onClick={() => headerMenuOpen && setHeaderMenuOpen(false)}
    >
      {/* Floating in-app notification toast */}
      {msgToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-24px)] max-w-sm animate-fade-up"
        >
          <div
            onClick={() => {
              if (msgToast.chatId) {
                setActiveTab('chats');
                setActiveChatId(msgToast.chatId);
              }
              setMsgToast(null);
            }}
            className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl bg-white/95 dark:bg-[#202c33]/95 backdrop-blur shadow-2xl border border-[#e9edef] dark:border-[#2a3942] cursor-pointer active:scale-[0.98] transition"
          >
            <Avatar src={msgToast.senderPhoto} name={msgToast.senderName} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-bold text-[#111b21] dark:text-[#e9edef] truncate">
                {msgToast.senderName}
              </p>
              <p className="text-xs text-[#54656f] dark:text-[#aebac1] truncate">
                {msgToast.preview}
              </p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMsgToast(null);
              }}
              aria-label="Dismiss notification"
              className="p-1.5 rounded-full text-[#667781] dark:text-[#8696a0] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Left Sidebar (Full screen on mobile when no chat open) */}
      <aside
        className={`${
          activeChatId ? 'hidden md:flex' : 'flex'
        } relative flex-col w-full md:w-[360px] lg:w-[400px] shrink-0 bg-white dark:bg-[#111b21] border-r border-[#e9edef] dark:border-[#222d34] h-full`}
      >
        {/* Top App Bar — clean, spacious icon arrangement */}
        <header className="px-4 py-3 pt-safe dc-bg-gradient md:bg-none md:bg-[#f0f2f5] dark:md:bg-[#202c33] text-white md:text-[#111b21] dark:text-[#e9edef] flex items-center justify-between shrink-0 shadow-md md:shadow-none z-20">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar src={profile.photoURL} name={profile.displayName} size="sm" />
            <div className="min-w-0">
              <h1 className="text-[17px] font-bold leading-tight tracking-tight truncate">
                Dchat
              </h1>
              <p className="text-[10px] opacity-85 md:text-[#667781] dark:text-[#8696a0] truncate">
                by Dangi Brothers
              </p>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setThemeOpen(true)}
              aria-label="Themes"
              title="10 Messenger themes"
              className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 md:hover:bg-black/5 dark:hover:bg-white/10 transition active:scale-90"
            >
              <Palette className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => {
                setPendingHideChatId(null);
                setVaultMode(hasVaultPin(profile.uid) ? 'unlock' : 'setup');
                setVaultOpen(true);
              }}
              aria-label="Hidden chats"
              title="Hidden chats"
              className="relative w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 md:hover:bg-black/5 dark:hover:bg-white/10 transition active:scale-90"
            >
              <Lock className="w-[18px] h-[18px]" />
              {hiddenUnread > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setFindOpen(true)}
              aria-label="Add friend"
              title="Add friend"
              className="relative w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 md:hover:bg-black/5 dark:hover:bg-white/10 transition active:scale-90"
            >
              <UserPlus className="w-[19px] h-[19px]" />
              {incomingRequests.length > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center shadow">
                  {incomingRequests.length}
                </span>
              )}
            </button>

            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setHeaderMenuOpen((v) => !v)}
                aria-label="More options"
                title="More options"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 md:hover:bg-black/5 dark:hover:bg-white/10 transition active:scale-90"
              >
                <MoreVertical className="w-[19px] h-[19px]" />
              </button>

              {headerMenuOpen && (
                <div className="absolute right-0 top-11 w-56 rounded-2xl bg-white dark:bg-[#233138] text-[#111b21] dark:text-[#e9edef] shadow-2xl border border-[#e9edef] dark:border-[#2a3942] p-1.5 z-40 text-sm animate-fade-up space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setThemeOpen(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl flex items-center gap-3 hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left transition"
                  >
                    <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-pink-500 to-orange-400 text-white flex items-center justify-center shadow-sm">
                      <Palette className="w-4 h-4" />
                    </span>
                    <span className="font-medium">Themes (10)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setNewGroupOpen(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl flex items-center gap-3 hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left transition"
                  >
                    <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-sm">
                      <Users className="w-4 h-4" />
                    </span>
                    <span className="font-medium">New group</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setPendingHideChatId(null);
                      setVaultMode(hasVaultPin(profile.uid) ? 'unlock' : 'setup');
                      setVaultOpen(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl flex items-center gap-3 hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left transition"
                  >
                    <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shadow-sm">
                      <Lock className="w-4 h-4" />
                    </span>
                    <span className="font-medium">Hidden chats</span>
                  </button>
                  {!isInstalled && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        promptInstall();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl flex items-center gap-3 hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left transition"
                    >
                      <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white flex items-center justify-center shadow-sm">
                        <Download className="w-4 h-4" />
                      </span>
                      <span className="font-medium">Install app</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setDarkMode((d) => !d);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl flex items-center gap-3 hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left transition"
                  >
                    <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500 to-pink-500 text-white flex items-center justify-center shadow-sm">
                      {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                    </span>
                    <span className="font-medium">{darkMode ? 'Light mode' : 'Dark mode'}</span>
                  </button>
                  <div className="my-1 h-px bg-[#e9edef] dark:bg-[#2a3942]" />
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setSettingsOpen(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl flex items-center gap-3 hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left transition"
                  >
                    <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-slate-500 to-slate-700 text-white flex items-center justify-center shadow-sm">
                      <Settings className="w-4 h-4" />
                    </span>
                    <span className="font-medium">Settings</span>
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setAdminOpen(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl flex items-center gap-3 hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left transition"
                    >
                      <span className="w-8 h-8 rounded-xl dc-bg-gradient text-white flex items-center justify-center shadow-sm">
                        <ShieldCheck className="w-4 h-4" />
                      </span>
                      <span className="font-medium">Admin Panel</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Optional Admin Notice Banner */}
        {adminPrefs.noticeBanner && (
          <div className="px-3.5 py-2 dc-bg-soft border-b border-[#e9edef] dark:border-[#222d34] text-xs font-medium text-[#111b21] dark:text-[#e9edef] flex items-center gap-2 shrink-0">
            <ShieldCheck className="w-3.5 h-3.5 dc-text-primary shrink-0" />
            <span className="truncate">{adminPrefs.noticeBanner}</span>
          </div>
        )}

        {/* Quick-Access Pills: 108+ Games & Public Chatrooms */}
        <div className="px-3 py-2 grid grid-cols-2 gap-2 border-b border-[#e9edef] dark:border-[#222d34] bg-[#f7f8fa] dark:bg-[#162129] shrink-0">
          <button
            type="button"
            onClick={() => setGamesOpen(true)}
            className="py-2 px-3 rounded-2xl bg-gradient-to-r from-orange-500 to-rose-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95 hover:opacity-95"
          >
            <Gamepad2 className="w-4 h-4" />
            <span>108+ Games</span>
          </button>
          <button
            type="button"
            onClick={() => setRoomsOpen(true)}
            className="py-2 px-3 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95 hover:opacity-95"
          >
            <Users className="w-4 h-4" />
            <span>Chatrooms</span>
          </button>
        </div>

        {/* Compact Phone Install Banner (hidden once installed or dismissed) */}
        {!isInstalled && !installBannerDismissed && (
          <div className="px-3 py-2 dc-bg-soft border-b border-[#e9edef] dark:border-[#222d34] flex items-center gap-2.5 shrink-0">
            <img src="/icon-192.png" alt="Dchat" className="w-7 h-7 rounded-lg shrink-0" />
            <p className="flex-1 text-xs font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
              Install Dchat
            </p>
            <button
              type="button"
              onClick={promptInstall}
              className="px-3.5 py-1 rounded-full dc-bg-primary text-white text-[11px] font-semibold shrink-0 transition active:scale-95"
            >
              Install
            </button>
            <button
              type="button"
              onClick={() => setInstallBannerDismissed(true)}
              aria-label="Dismiss install banner"
              className="p-1 text-[#667781] dark:text-[#aebac1] hover:opacity-75"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Compact Notification Permission Banner (shown only while permission is not yet decided) */}
        {notifPerm === 'default' && !notifBannerDismissed && (
          <div className="px-3 py-2 dc-bg-soft border-b border-[#e9edef] dark:border-[#222d34] flex items-center gap-2.5 shrink-0">
            <span className="w-7 h-7 rounded-lg dc-bg-primary text-white flex items-center justify-center shrink-0">
              <Bell className="w-3.5 h-3.5" />
            </span>
            <p className="flex-1 text-xs font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
              Turn on notifications
            </p>
            <button
              type="button"
              onClick={async () => {
                unlockAudio();
                const res = await requestNotificationPermission();
                setNotifPerm(res);
              }}
              className="px-3.5 py-1 rounded-full dc-bg-primary text-white text-[11px] font-semibold shrink-0 transition active:scale-95"
            >
              Enable
            </button>
            <button
              type="button"
              onClick={() => setNotifBannerDismissed(true)}
              aria-label="Dismiss notification banner"
              className="p-1 text-[#667781] dark:text-[#aebac1] hover:opacity-75"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Tab Content */}
        <div key={activeTab} className="flex-1 overflow-hidden flex flex-col animate-tab-in">
          {activeTab === 'chats' && (
            <>
              <div className="px-3 py-2 border-b border-[#e9edef] dark:border-[#222d34]">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#8696a0] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={chatFilter}
                    onChange={(e) => setChatFilter(e.target.value)}
                    placeholder="Filter local chats…"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] placeholder-[#8696a0] focus:outline-none"
                  />
                </div>
              </div>

              {groupInvites.length > 0 && (
                <div className="px-3 py-2 space-y-2 border-b border-[#e9edef] dark:border-[#222d34] dc-bg-soft">
                  {groupInvites.map((inv) => (
                    <div key={inv.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
                          Group invite: {inv.groupName}
                        </p>
                        <p className="text-[#54656f] dark:text-[#aebac1] truncate">
                          From {inv.fromName}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => acceptGroupInvite(inv, profile.uid)}
                          className="px-2.5 py-1 rounded-lg dc-bg-primary text-white font-semibold transition active:scale-95"
                        >
                          Join
                        </button>
                        <button
                          type="button"
                          onClick={() => declineGroupInvite(inv.id)}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#202c33] text-[#54656f] dark:text-[#e9edef] font-medium"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex-1 overflow-y-auto divide-y divide-[#e9edef]/60 dark:divide-[#222d34]/60 pb-20">
                {hiddenThreads.length > 0 && !chatFilter.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingHideChatId(null);
                      setVaultMode(hasVaultPin(profile.uid) ? 'unlock' : 'setup');
                      setVaultOpen(true);
                    }}
                    className="w-full px-4 py-3 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#202c33] text-left transition"
                  >
                    <div className="w-11 h-11 rounded-full dc-bg-soft dc-text-dark flex items-center justify-center shrink-0">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef]">
                        Locked chats
                      </p>
                      <p className="text-[11px] text-[#667781] dark:text-[#8696a0]">
                        {hiddenThreads.length} hidden conversation{hiddenThreads.length === 1 ? '' : 's'}
                      </p>
                    </div>
                    {hiddenUnread > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full dc-bg-primary text-white text-[11px] font-bold flex items-center justify-center">
                        {hiddenUnread}
                      </span>
                    )}
                  </button>
                )}

                {filteredThreads.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                    <div className="w-16 h-16 rounded-2xl dc-bg-soft dc-text-primary flex items-center justify-center mb-4">
                      <MessageSquare className="w-7 h-7" />
                    </div>
                    <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef]">
                      No visible chats yet
                    </p>
                    <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-1 max-w-xs">
                      Add friends privately using their exact @username or exact email ID.
                    </p>
                    <button
                      type="button"
                      onClick={() => setFindOpen(true)}
                      className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full dc-bg-primary text-white text-xs font-semibold transition active:scale-95 shadow-sm"
                    >
                      <UserPlus className="w-4 h-4" />
                      Find a Friend
                    </button>
                  </div>
                ) : (
                  filteredThreads.map((t) => {
                    const selected = t.chatId === activeChatId;
                    return (
                      <button
                        key={t.chatId}
                        type="button"
                        onClick={() => setActiveChatId(t.chatId)}
                        className={`w-full px-4 py-3 flex items-center gap-3 text-left transition ${
                          selected
                            ? 'bg-[#f0f2f5] dark:bg-[#2a3942]'
                            : 'hover:bg-[#f5f6f6] dark:hover:bg-[#202c33]'
                        }`}
                      >
                        <Avatar src={t.photoURL} name={t.name} size="md" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
                              {t.name}
                            </p>
                            <span
                              className={`text-[11px] shrink-0 tabular-nums ${
                                t.unreadCount > 0 && !t.muted
                                  ? 'dc-text-primary font-semibold'
                                  : 'text-[#667781] dark:text-[#8696a0]'
                              }`}
                            >
                              {formatChatListTime(t.lastMessageTime)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <p className="text-xs text-[#667781] dark:text-[#8696a0] truncate flex items-center gap-1">
                              {t.lastMessageSenderUid === profile.uid &&
                                (t.lastMessageStatus === 'seen' ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] shrink-0" />
                                ) : t.lastMessageStatus === 'delivered' ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-[#8696a0] shrink-0" />
                                ) : (
                                  <Check className="w-3.5 h-3.5 text-[#8696a0] shrink-0" />
                                ))}
                              <span className="truncate">
                                {t.lastMessageText || (t.isGroup ? 'Group chat' : 'Tap to message')}
                              </span>
                            </p>
                            <div className="flex items-center gap-1 shrink-0">
                              {t.muted && <BellOff className="w-3.5 h-3.5 text-[#8696a0]" />}
                              {t.pinned && <Pin className="w-3.5 h-3.5 text-[#8696a0]" />}
                              {t.unreadCount > 0 && (
                                <span
                                  className={`min-w-[20px] h-5 px-1.5 rounded-full text-white text-[11px] font-bold flex items-center justify-center ${
                                    t.muted ? 'bg-[#8696a0]' : 'dc-bg-primary'
                                  }`}
                                >
                                  {t.unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}

          {activeTab === 'status' && (
            <StatusTab
              me={profile}
              friends={contacts}
              statuses={visibleStatuses}
              seenStatusIds={seenStatusIds}
              onPostStatus={handlePostStatus}
              onViewStatus={(s) => {
                setSeenStatusIds((prev) => {
                  const next = new Set(prev);
                  next.add(s.id);
                  try {
                    localStorage.setItem(
                      `dchat_seen_statuses_${profile.uid}`,
                      JSON.stringify(Array.from(next).slice(-500))
                    );
                  } catch {
                    // ignore storage quota errors
                  }
                  return next;
                });
                markStatusViewed(s.id, {
                  uid: profile.uid,
                  name: profile.displayName,
                  photoURL: profile.photoURL || '',
                  viewedAt: Date.now(),
                });
              }}
              onDeleteStatus={deleteStatusStory}
              onReplyToStatus={handleReplyToStatus}
            />
          )}

          {activeTab === 'calls' && (
            <CallsTab
              calls={calls}
              contacts={contacts}
              onStartCall={(peer, callType) => {
                if (!adminPrefs.callsEnabled) {
                  setMsgToast({
                    chatId: '',
                    senderName: 'Calls Disabled',
                    preview: 'Calls are currently turned off in Admin Panel.',
                  });
                  if (msgToastTimerRef.current) window.clearTimeout(msgToastTimerRef.current);
                  msgToastTimerRef.current = window.setTimeout(() => setMsgToast(null), 3000);
                  return;
                }
                setOutgoingCall({ peer, callType });
              }}
              onClearCalls={async () => {
                await localDb.clearCalls(profile.uid);
                setCalls([]);
              }}
            />
          )}
        </div>

        {/* Bottom 3-Tab Navigation (ONLY Chats, Status, Calls) */}
        <nav
          aria-label="Primary"
          className="grid grid-cols-3 bg-white/90 dark:bg-[#162129]/90 backdrop-blur-xl border-t border-[#e9edef]/80 dark:border-white/10 py-2 pb-safe shrink-0 no-select shadow-[0_-8px_24px_-16px_rgba(0,0,0,0.2)]"
        >
          {(
            [
              { key: 'chats', label: 'Chats', icon: MessageSquare, badge: totalUnread },
              {
                key: 'status',
                label: 'Status',
                icon: CircleDashed,
                badge: visibleStatuses.filter(
                  (s) => s.ownerUid !== profile.uid && !seenStatusIds.has(s.id)
                ).length,
              },
              { key: 'calls', label: 'Calls', icon: Phone, badge: 0 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className="flex flex-col items-center gap-0.5 relative active:scale-95 transition"
              >
                <span
                  className={`px-5 py-1.5 rounded-full transition-all duration-200 relative ${
                    active
                      ? 'dc-bg-soft dc-text-dark shadow-sm scale-105'
                      : 'text-[#54656f] dark:text-[#8696a0]'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'stroke-[2.4]' : ''}`} />
                  {item.badge > 0 && (
                    <span className="absolute -top-0.5 right-2 min-w-[17px] h-[17px] px-1 rounded-full dc-bg-primary text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                      {item.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`text-[11px] transition ${
                    active
                      ? 'dc-text-dark font-bold'
                      : 'text-[#54656f] dark:text-[#8696a0] font-medium'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
        {/* Floating Action Button (Quick Add Friend / Start Chat) */}
        {activeTab === 'chats' && (
          <button
            type="button"
            onClick={() => setFindOpen(true)}
            aria-label="Start new chat"
            title="Find friend & chat"
            className="animate-fab-float absolute bottom-[82px] right-4 p-3.5 rounded-2xl dc-bg-gradient active:scale-95 text-white shadow-[0_12px_28px_-8px_rgba(0,0,0,0.45)] flex items-center justify-center transition z-10"
          >
            <UserPlus className="w-5 h-5" />
          </button>
        )}
      </aside>

      {/* Right Main Pane */}
      <main
        className={`${
          activeChatId ? 'flex' : 'hidden md:flex'
        } flex-1 h-full overflow-hidden flex-col`}
      >
        {activeThread ? (
          <ChatWindow
            me={profile}
            thread={activeThread}
            messages={activeMessages}
            presence={activePresence}
            isBlocked={activeIsBlocked}
            darkMode={darkMode}
            onBack={() => setActiveChatId(null)}
            onSendMessage={(input) => handleSendMessage(activeThread, input)}
            onSendFileDirect={(input) => handleSendFileDirect(activeThread, input)}
            onRetryTransfer={handleRetryTransfer}
            onCancelTransfer={handleCancelTransfer}
            onEditMessage={handleEditMessage}
            onDeleteForEveryone={handleDeleteForEveryone}
            onReact={handleReact}
            onForwardOpen={setForwardingMsg}
            onOpenViewOnce={handleOpenViewOnce}
            onChangeTimer={handleChangeTimer}
            onToggleHidden={() => handleToggleHidden(activeThread)}
            onTogglePin={() => handleTogglePin(activeThread)}
            onToggleMute={() => handleToggleMute(activeThread)}
            onTyping={(typing) =>
              updatePresence(profile.uid, true, typing ? activeThread.chatId : '')
            }
            onStartCall={(callType) => {
              if (!adminPrefs.callsEnabled) {
                setMsgToast({
                  chatId: '',
                  senderName: 'Calls Disabled',
                  preview: 'Calls are currently turned off in Admin Panel.',
                });
                if (msgToastTimerRef.current) window.clearTimeout(msgToastTimerRef.current);
                msgToastTimerRef.current = window.setTimeout(() => setMsgToast(null), 3000);
                return;
              }
              if (!activeThread.peerUid) return;
              const peer = contacts.find((c) => c.uid === activeThread.peerUid) || {
                uid: activeThread.peerUid,
                displayName: activeThread.name,
                username: activeThread.username || '',
                photoURL: activeThread.photoURL,
                addedAt: Date.now(),
              };
              setOutgoingCall({ peer, callType });
            }}
            onBlockToggle={handleBlockToggle}
            onUnfriend={handleUnfriend}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-gradient-to-b from-[#f0f2f5] to-[#e6ecea] dark:from-[#1a252c] dark:to-[#111b21] border-b-4 dc-border-primary">
            <img
              src="/icon-192.png"
              alt="Dchat"
              style={{ boxShadow: '0 0 0 5px color-mix(in srgb, var(--dc-primary) 18%, transparent), 0 20px 30px -10px rgba(0,0,0,0.18)' }}
              className="w-20 h-20 rounded-3xl mb-5 animate-fade-up"
            />
            <h2 className="text-2xl font-bold text-[#111b21] dark:text-[#e9edef] tracking-tight">
              Dchat
            </h2>
            <p className="text-xs font-semibold dc-text-dark mt-1 tracking-wide uppercase">
              by Dangi Brothers
            </p>
          </div>
        )}
      </main>

      {/* Modals */}
      {findOpen && (
        <FindFriendModal
          me={profile}
          incomingRequests={incomingRequests}
          outgoingRequests={outgoingRequests}
          friends={contacts}
          onClose={() => setFindOpen(false)}
          onStartChatWithFriend={openChatWithFriend}
        />
      )}

      {newGroupOpen && (
        <NewGroupModal
          friends={contacts}
          onClose={() => setNewGroupOpen(false)}
          onCreate={async (name, memberUids) => {
            const g = await createGroupChat(profile, name, memberUids);
            await localDb.saveChat(profile.uid, {
              chatId: g.id,
              isGroup: true,
              groupId: g.id,
              name: g.name,
              photoURL: '',
              members: g.members,
              lastMessageText: 'Group created',
              lastMessageTime: g.createdAt,
              unreadCount: 0,
              disappearingTimer: 0,
            });
            await reloadLocalState(profile.uid);
            setActiveTab('chats');
            setActiveChatId(g.id);
          }}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          me={profile}
          isInstalled={isInstalled}
          onInstallApp={promptInstall}
          onOpenHiddenVault={() => {
            setPendingHideChatId(null);
            setVaultMode(hasVaultPin(profile.uid) ? 'unlock' : 'setup');
            setVaultOpen(true);
          }}
          onProfileUpdated={setProfile}
          onRestored={() => reloadLocalState(profile.uid)}
          onWipeLocal={async () => {
            await localDb.wipeAll(profile.uid);
            setActiveChatId(null);
            await reloadLocalState(profile.uid);
            setSettingsOpen(false);
          }}
          onSignOut={async () => {
            await updatePresence(profile.uid, false, '');
            await signOut(auth);
            setSettingsOpen(false);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {vaultOpen && (
        <HiddenVaultModal
          uid={profile.uid}
          hiddenThreads={hiddenThreads}
          mode={vaultMode}
          onOpenChat={(chatId) => {
            setActiveTab('chats');
            setActiveChatId(chatId);
          }}
          onUnhideChat={async (chatId) => {
            const target = threads.find((t) => t.chatId === chatId);
            if (!target) return;
            await localDb.saveChat(profile.uid, { ...target, hidden: false });
            await reloadLocalState(profile.uid);
          }}
          onPinReady={
            pendingHideChatId
              ? async () => {
                  const target = threads.find((t) => t.chatId === pendingHideChatId);
                  setPendingHideChatId(null);
                  if (!target) return;
                  await localDb.saveChat(profile.uid, { ...target, hidden: true });
                  if (activeChatId === target.chatId) setActiveChatId(null);
                  await reloadLocalState(profile.uid);
                }
              : undefined
          }
          onClose={() => {
            setPendingHideChatId(null);
            setVaultOpen(false);
          }}
        />
      )}

      {themeOpen && (
        <ThemePickerModal
          accentTheme={accentTheme}
          darkMode={darkMode}
          onChangeTheme={setAccentTheme}
          onToggleDark={() => setDarkMode((d) => !d)}
          onClose={() => setThemeOpen(false)}
        />
      )}

      {showGuide && <InstallModal isIos={isIos} onClose={() => setShowGuide(false)} />}

      {forwardingMsg && (
        <ForwardModal
          message={forwardingMsg}
          threads={threads}
          onClose={() => setForwardingMsg(null)}
          onForward={(target, m) =>
            handleSendMessage(target, {
              type: m.type,
              text: m.text,
              mediaDataUrl: m.mediaDataUrl,
              fileName: m.fileName,
              fileSize: m.fileSize,
              mimeType: m.mimeType,
              durationSec: m.durationSec,
              waveform: m.waveform,
              forwarded: true,
            })
          }
        />
      )}

      {viewOnceMsg && <ViewOnceModal message={viewOnceMsg} onClose={handleCloseViewOnce} />}

      {adminOpen && isAdmin && (
        <AdminPanel
          firebaseUser={firebaseUser}
          me={profile}
          stats={{
            friends: contacts.filter((c) => !c.blocked).length,
            chats: visibleThreads.length,
            hiddenChats: hiddenThreads.length,
            statuses: visibleStatuses.length,
            calls: calls.length,
            isInstalled,
          }}
          prefs={adminPrefs}
          onChangePrefs={(next) => {
            saveAdminPrefs(next);
            setAdminPrefs(next);
          }}
          onReloadLocal={() => reloadLocalState(profile.uid)}
          onClose={() => setAdminOpen(false)}
        />
      )}

      {gamesOpen && !activeGame && (
        <GamesHubModal
          onSelectGame={(g) => {
            setActiveGame(g);
            setActiveGameRoomId(null);
          }}
          onClose={() => setGamesOpen(false)}
        />
      )}

      {roomsOpen && !activeGame && (
        <ChatroomsModal
          me={profile}
          friends={contacts}
          onPlayGame={(g, roomId) => {
            setActiveGame(g);
            setActiveGameRoomId(roomId || null);
          }}
          onClose={() => setRoomsOpen(false)}
        />
      )}

      {activeGame && (
        <GameStage
          game={activeGame}
          threads={threads}
          onInviteToThread={(target, g) =>
            handleSendMessage(target, {
              type: 'text',
              text: `${g.emoji} Join me to play ${g.name}! Open Dchat → 108+ Games → ${g.name}`,
            })
          }
          onShareToRoom={
            activeGameRoomId
              ? (g) => {
                  const safePhoto =
                    profile.photoURL &&
                    profile.photoURL.startsWith('https://') &&
                    profile.photoURL.length <= 2048
                      ? profile.photoURL
                      : '';
                  void addDoc(collection(db, 'chatRooms', activeGameRoomId, 'messages'), {
                    senderUid: profile.uid,
                    senderName: profile.displayName,
                    senderUsername: profile.username,
                    senderPhoto: safePhoto,
                    text: `Join me to play ${g.name}!`,
                    gameId: g.id,
                    gameName: g.name,
                    reaction: '',
                    createdAt: Date.now(),
                  }).catch(() => {});
                }
              : undefined
          }
          onBack={() => {
            setActiveGame(null);
            setActiveGameRoomId(null);
          }}
          onCloseAll={() => {
            setActiveGame(null);
            setActiveGameRoomId(null);
            setGamesOpen(false);
            setRoomsOpen(false);
          }}
        />
      )}

      {(outgoingCall || incomingCall) && (
        <CallOverlay
          key={
            outgoingCall
              ? `out_${outgoingCall.peer.uid}_${outgoingCall.callType}`
              : `in_${incomingCall?.id}`
          }
          me={profile}
          outgoingTarget={outgoingCall}
          incomingSignal={incomingCall}
          onEnd={handleCallEnded}
        />
      )}
    </div>
  );
}
