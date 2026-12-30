import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Clock,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Forward,
  Image as ImageIcon,
  Lock,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Pin,
  Reply,
  Send,
  Smile,
  Timer,
  Trash2,
  UserMinus,
  Video,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatThread,
  DisappearingTimer,
  MessageType,
  PresenceInfo,
  ReplyRef,
  UserProfile,
} from '../types';
import {
  DISAPPEARING_OPTIONS,
  formatFileSize,
  formatLastSeen,
  formatTime,
  formatTimerLabel,
  getDayDividerLabel,
  QUICK_EMOJIS,
} from '../utils/format';
import { stripImageExif } from '../utils/stripExif';
import { canRetryDirectTransfer, resolveLocalMediaUrl } from '../services/p2pFileTransfer';
import { Avatar } from './Avatar';
import { VideoBubbleCard, VideoPlayerModal } from './VideoPlayer';
import { VoicePlayer, VoiceRecorder } from './VoiceRecorder';
import { WallpaperModal } from './WallpaperModal';
import { getWallpaperStyle, loadChatWallpaper, type ChatWallpaperConfig } from '../utils/wallpapers';

export interface DirectFileInput {
  type: MessageType;
  text: string;
  blob: Blob;
  fileName: string;
  mimeType: string;
  durationSec?: number;
  waveform?: number[];
  replyTo?: ReplyRef;
}

interface ChatWindowProps {
  me: UserProfile;
  thread: ChatThread;
  messages: ChatMessage[];
  presence: PresenceInfo | null;
  isBlocked: boolean;
  darkMode: boolean;
  onBack: () => void;
  onSendMessage: (input: {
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
  }) => void;
  onSendFileDirect: (input: DirectFileInput) => void;
  onRetryTransfer: (msg: ChatMessage) => void;
  onCancelTransfer: (msg: ChatMessage) => void;
  onEditMessage: (msg: ChatMessage, newText: string) => void;
  onDeleteForEveryone: (msg: ChatMessage) => void;
  onReact: (msg: ChatMessage, emoji: string) => void;
  onForwardOpen: (msg: ChatMessage) => void;
  onOpenViewOnce: (msg: ChatMessage) => void;
  onChangeTimer: (timer: DisappearingTimer) => void;
  onToggleHidden: () => void;
  onTogglePin: () => void;
  onToggleMute: () => void;
  onTyping: (typing: boolean) => void;
  onStartCall: (type: 'audio' | 'video') => void;
  onBlockToggle: () => void;
  onUnfriend: () => void;
}

export const ChatWindow: React.FC<ChatWindowProps> = ({
  me,
  thread,
  messages,
  presence,
  isBlocked,
  darkMode,
  onBack,
  onSendMessage,
  onSendFileDirect,
  onRetryTransfer,
  onCancelTransfer,
  onEditMessage,
  onDeleteForEveryone,
  onReact,
  onForwardOpen,
  onOpenViewOnce,
  onChangeTimer,
  onToggleHidden,
  onTogglePin,
  onToggleMute,
  onTyping,
  onStartCall,
  onBlockToggle,
  onUnfriend,
}) => {
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ReplyRef | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [recording, setRecording] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [timerMenuOpen, setTimerMenuOpen] = useState(false);
  const [wallpaperOpen, setWallpaperOpen] = useState(false);
  const [wallpaperCfg, setWallpaperCfg] = useState<ChatWallpaperConfig>(() =>
    loadChatWallpaper(thread.chatId)
  );
  const [activeMsgMenu, setActiveMsgMenu] = useState<string | null>(null);
  const [attachError, setAttachError] = useState('');
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [playingVideo, setPlayingVideo] = useState<{ src: string; fileName?: string; fileSize?: number } | null>(null);

  useEffect(() => {
    setWallpaperCfg(loadChatWallpaper(thread.chatId));
  }, [thread.chatId]);

  const wallpaperInfo = getWallpaperStyle(wallpaperCfg, darkMode);

  // Hydrate locally persisted device Blob URLs for videos, files & voice notes
  useEffect(() => {
    let cancelled = false;
    const toLoad = messages.filter(
      (m) =>
        (m.type === 'video' || m.type === 'document' || m.type === 'audio' || m.type === 'image') &&
        !m.mediaDataUrl &&
        m.localMediaId &&
        !mediaUrls[m.id] &&
        (m.senderUid === me.uid || m.transferState === 'completed')
    );
    if (toLoad.length === 0) return;
    Promise.all(
      toLoad.map(async (m) => ({
        id: m.id,
        url: await resolveLocalMediaUrl(me.uid, m),
      }))
    ).then((results) => {
      if (cancelled) return;
      const patch: Record<string, string> = {};
      results.forEach(({ id, url }) => {
        if (url) patch[id] = url;
      });
      if (Object.keys(patch).length > 0) {
        setMediaUrls((prev) => ({ ...prev, ...patch }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [messages, me.uid]);

  // Swipe-to-reply tracking
  const swipeStartXRef = useRef<number | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, thread.chatId]);

  const isPeerTyping =
    !thread.isGroup &&
    presence?.typingTo === thread.chatId &&
    Boolean(presence?.typingAt && Date.now() - presence.typingAt < 5000);

  const handleTextChange = (val: string) => {
    setText(val);
    onTyping(val.length > 0);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => onTyping(false), 3000);
  };

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    if (editingMsg) {
      onEditMessage(editingMsg, trimmed);
      setEditingMsg(null);
      setText('');
      return;
    }

    onSendMessage({
      type: 'text',
      text: trimmed,
      replyTo: replyTo || undefined,
    });
    setText('');
    setReplyTo(null);
    onTyping(false);
  };

  const handleFileAttach = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'image' | 'viewOnceImage' | 'video' | 'document'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachOpen(false);
    setAttachError('');
    if (!file) return;

    try {
      if (kind === 'image' || kind === 'viewOnceImage') {
        const { dataUrl, mimeType } = await stripImageExif(file, {
          maxDimension: 1080,
          quality: 0.78,
        });
        onSendMessage({
          type: 'image',
          text: kind === 'viewOnceImage' ? 'View once photo' : '',
          mediaDataUrl: dataUrl,
          fileName: file.name,
          mimeType,
          viewOnce: kind === 'viewOnceImage',
          replyTo: replyTo || undefined,
        });
      } else if (kind === 'video') {
        // Big videos always stream directly device-to-device (zero cloud DB storage)
        if (file.size > 500 * 1024 * 1024) {
          setAttachError('Maximum video size is 500 MB.');
          return;
        }
        onSendFileDirect({
          type: 'video',
          text: '',
          blob: file,
          fileName: file.name || 'video.mp4',
          mimeType: file.type || 'video/mp4',
          replyTo: replyTo || undefined,
        });
      } else {
        // Any document / file up to 500 MB sent directly device-to-device
        if (file.size > 500 * 1024 * 1024) {
          setAttachError('Maximum file size is 500 MB.');
          return;
        }
        onSendFileDirect({
          type: 'document',
          text: '',
          blob: file,
          fileName: file.name || 'file',
          mimeType: file.type || 'application/octet-stream',
          replyTo: replyTo || undefined,
        });
      }
      setReplyTo(null);
    } catch (err) {
      setAttachError(err instanceof Error ? err.message : 'Failed to attach file.');
    }
  };

  const triggerReply = (msg: ChatMessage) => {
    setReplyTo({
      messageId: msg.id,
      senderName: msg.senderUid === me.uid ? 'You' : msg.senderName,
      textPreview:
        msg.type === 'text'
          ? msg.text.slice(0, 80)
          : msg.type === 'audio'
            ? 'Voice note'
            : msg.fileName || msg.type,
      type: msg.type,
    });
    setActiveMsgMenu(null);
  };

  const renderTick = (msg: ChatMessage) => {
    if (msg.senderUid !== me.uid) return null;
    if (msg.status === 'sending') return <Clock className="w-3.5 h-3.5 text-[#8696a0]" />;
    if (msg.status === 'sent') return <Check className="w-3.5 h-3.5 text-[#8696a0]" />;
    if (msg.status === 'delivered') return <CheckCheck className="w-3.5 h-3.5 text-[#8696a0]" />;
    return <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />;
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      {/* Header */}
      <header className="px-3 py-2.5 pt-safe bg-[#f0f2f5] dark:bg-[#202c33] border-b border-[#e9edef] dark:border-[#222d34] flex items-center gap-2.5 shrink-0 relative z-20">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to chats"
          className="md:hidden p-1.5 rounded-full text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <Avatar
          src={thread.photoURL}
          name={thread.name}
          size="sm"
          online={!thread.isGroup && Boolean(presence?.online)}
        />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
              {thread.name}
            </h2>
            {thread.hidden && (
              <Lock className="w-3.5 h-3.5 dc-text-primary shrink-0" aria-label="Hidden chat" />
            )}
            {thread.pinned && (
              <Pin className="w-3 h-3 text-[#8696a0] shrink-0" aria-label="Pinned chat" />
            )}
            {thread.muted && (
              <BellOff className="w-3 h-3 text-[#8696a0] shrink-0" aria-label="Muted chat" />
            )}
            {thread.disappearingTimer > 0 && (
              <Timer className="w-3.5 h-3.5 dc-text-primary shrink-0" aria-label="Disappearing messages on" />
            )}
          </div>
          <p className="text-[11px] truncate text-[#667781] dark:text-[#8696a0]">
            {isPeerTyping ? (
              <span className="inline-flex items-center gap-1 dc-text-primary font-medium">
                typing
                <span className="inline-flex items-center gap-0.5 ml-0.5">
                  <span className="w-1 h-1 rounded-full dc-bg-primary typing-dot" />
                  <span className="w-1 h-1 rounded-full dc-bg-primary typing-dot" />
                  <span className="w-1 h-1 rounded-full dc-bg-primary typing-dot" />
                </span>
              </span>
            ) : thread.isGroup ? (
              `${thread.members.length} members`
            ) : isBlocked ? (
              'Blocked'
            ) : (
              formatLastSeen(presence?.online, presence?.lastSeen)
            )}
          </p>
        </div>

        {!thread.isGroup && !isBlocked && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onStartCall('video')}
              aria-label="Video call"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition"
            >
              <Video className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => onStartCall('audio')}
              aria-label="Audio call"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition"
            >
              <Phone className="w-[17px] h-[17px]" />
            </button>
          </div>
        )}

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setMenuOpen((v) => !v);
              setTimerMenuOpen(false);
            }}
            aria-label="Chat options"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition"
          >
            <MoreVertical className="w-[18px] h-[18px]" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-11 w-56 rounded-2xl bg-white dark:bg-[#233138] shadow-2xl border border-[#e9edef] dark:border-[#2a3942] py-1.5 z-30 text-sm animate-fade-up">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleHidden();
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[#111b21] dark:text-[#e9edef] hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left"
              >
                {thread.hidden ? (
                  <Eye className="w-4 h-4 dc-text-primary" />
                ) : (
                  <EyeOff className="w-4 h-4 dc-text-primary" />
                )}
                <span>{thread.hidden ? 'Unhide chat' : 'Hide chat'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onTogglePin();
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[#111b21] dark:text-[#e9edef] hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left"
              >
                <Pin className="w-4 h-4 dc-text-primary" />
                <span>{thread.pinned ? 'Unpin chat' : 'Pin chat'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleMute();
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[#111b21] dark:text-[#e9edef] hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left"
              >
                {thread.muted ? (
                  <Bell className="w-4 h-4 dc-text-primary" />
                ) : (
                  <BellOff className="w-4 h-4 text-[#8696a0]" />
                )}
                <span>{thread.muted ? 'Unmute notifications' : 'Mute notifications'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setWallpaperOpen(true);
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[#111b21] dark:text-[#e9edef] hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left"
              >
                <ImageIcon className="w-4 h-4 dc-text-primary" />
                <span>Wallpaper</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimerMenuOpen((v) => !v);
                  setMenuOpen(false);
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[#111b21] dark:text-[#e9edef] hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left"
              >
                <Timer className="w-4 h-4 dc-text-primary" />
                <span>Disappearing: {formatTimerLabel(thread.disappearingTimer)}</span>
              </button>
              {!thread.isGroup && (
                <>
                  <div className="my-1 h-px bg-[#e9edef] dark:bg-[#2a3942]" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onBlockToggle();
                    }}
                    className="w-full px-4 py-2.5 flex items-center gap-3 text-[#111b21] dark:text-[#e9edef] hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left"
                  >
                    <Ban className="w-4 h-4 text-amber-500" />
                    <span>{isBlocked ? 'Unblock user' : 'Block user'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onUnfriend();
                    }}
                    className="w-full px-4 py-2.5 flex items-center gap-3 text-red-600 dark:text-red-400 hover:bg-[#f0f2f5] dark:hover:bg-[#182229] text-left"
                  >
                    <UserMinus className="w-4 h-4" />
                    <span>Unfriend &amp; delete</span>
                  </button>
                </>
              )}
            </div>
          )}

          {timerMenuOpen && (
            <div className="absolute right-0 top-11 w-48 rounded-xl bg-white dark:bg-[#233138] shadow-xl border border-[#e9edef] dark:border-[#2a3942] py-1.5 z-30 text-sm">
              <div className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8696a0]">
                Disappearing timer
              </div>
              {DISAPPEARING_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChangeTimer(opt.value);
                    setTimerMenuOpen(false);
                  }}
                  className="w-full px-4 py-2 flex items-center justify-between text-[#111b21] dark:text-[#e9edef] hover:bg-[#f0f2f5] dark:hover:bg-[#182229]"
                >
                  <span>{opt.label}</span>
                  {thread.disappearingTimer === opt.value && (
                    <Check className="w-4 h-4 dc-text-primary" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Messages Area */}
      <div
        onClick={() => {
          setActiveMsgMenu(null);
          setMenuOpen(false);
          setTimerMenuOpen(false);
        }}
        style={wallpaperInfo.style}
        className={`flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-1.5 transition-[background] duration-300 ${
          wallpaperInfo.useDefaultClass ? 'chat-wallpaper-light dark:chat-wallpaper-dark' : ''
        }`}
      >
        {messages.map((msg, idx) => {
          const isOwn = msg.senderUid === me.uid;
          const prev = messages[idx - 1];
          const showDayDivider =
            !prev || new Date(prev.timestamp).toDateString() !== new Date(msg.timestamp).toDateString();
          const reactionEntries = Object.entries(msg.reactions || {});

          return (
            <React.Fragment key={msg.id}>
              {showDayDivider && (
                <div className="flex justify-center my-3">
                  <span className="text-[11px] font-medium px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229] text-[#54656f] dark:text-[#8696a0] shadow-sm">
                    {getDayDividerLabel(msg.timestamp)}
                  </span>
                </div>
              )}

              <div
                className={`flex ${isOwn ? 'justify-end' : 'justify-start'} group relative`}
                onTouchStart={(e) => {
                  swipeStartXRef.current = e.touches[0].clientX;
                }}
                onTouchEnd={(e) => {
                  if (swipeStartXRef.current === null) return;
                  const delta = e.changedTouches[0].clientX - swipeStartXRef.current;
                  if (delta > 55) triggerReply(msg);
                  swipeStartXRef.current = null;
                }}
              >
                <div
                  className={`relative max-w-[82%] sm:max-w-[68%] rounded-2xl px-3 py-1.5 shadow-sm text-sm animate-msg-pop ${
                    isOwn
                      ? 'dc-bubble-out text-[#111b21] dark:text-[#e9edef] rounded-tr-sm'
                      : 'bg-white dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] rounded-tl-sm'
                  }`}
                >
                  {/* Group sender name */}
                  {thread.isGroup && !isOwn && (
                    <p className="text-[11px] font-semibold dc-text-dark mb-0.5">
                      {msg.senderName}
                    </p>
                  )}

                  {msg.forwarded && (
                    <p className="inline-flex items-center gap-1 text-[11px] italic text-[#667781] dark:text-[#8696a0] mb-1">
                      <Forward className="w-3 h-3" /> Forwarded
                    </p>
                  )}

                  {/* Quoted Reply */}
                  {msg.replyTo && !msg.deletedForEveryone && (
                    <div className="mb-1.5 pl-2.5 pr-2 py-1 rounded-lg border-l-4 dc-border-primary bg-black/5 dark:bg-black/20 text-xs">
                      <p className="font-semibold dc-text-dark truncate">
                        {msg.replyTo.senderName}
                      </p>
                      <p className="text-[#54656f] dark:text-[#aebac1] truncate">
                        {msg.replyTo.textPreview}
                      </p>
                    </div>
                  )}

                  {/* Message Body */}
                  {msg.deletedForEveryone ? (
                    <p className="italic text-[#667781] dark:text-[#8696a0] text-xs py-0.5">
                      This message was deleted
                    </p>
                  ) : msg.viewOnce ? (
                    <button
                      type="button"
                      disabled={msg.viewOnceOpened}
                      onClick={() => onOpenViewOnce(msg)}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold ${
                        msg.viewOnceOpened
                          ? 'bg-black/5 dark:bg-white/5 text-[#8696a0] italic cursor-default'
                          : 'dc-bg-soft dc-text-dark hover:opacity-85 transition'
                      }`}
                    >
                      <EyeOff className="w-4 h-4" />
                      <span>{msg.viewOnceOpened ? 'Opened' : 'View-once photo'}</span>
                    </button>
                  ) : msg.type === 'image' && (msg.mediaDataUrl || mediaUrls[msg.id]) ? (
                    <img
                      src={msg.mediaDataUrl || mediaUrls[msg.id]}
                      alt={msg.fileName || 'Photo'}
                      className="rounded-lg max-h-72 object-cover mb-1"
                    />
                  ) : msg.type === 'video' ? (
                    <VideoBubbleCard
                      src={msg.mediaDataUrl || mediaUrls[msg.id]}
                      fileName={msg.fileName}
                      fileSize={msg.fileSize}
                      durationSec={msg.durationSec}
                      transferState={msg.transferState}
                      transferProgress={msg.transferProgress}
                      transferredBytes={msg.transferredBytes}
                      isOwn={isOwn}
                      canRetry={isOwn && canRetryDirectTransfer(msg.id)}
                      onCancel={() => onCancelTransfer(msg)}
                      onRetry={() => onRetryTransfer(msg)}
                      onOpenPlayer={() => {
                        const s = msg.mediaDataUrl || mediaUrls[msg.id];
                        if (s) {
                          setPlayingVideo({
                            src: s,
                            fileName: msg.fileName,
                            fileSize: msg.fileSize,
                          });
                        }
                      }}
                    />
                  ) : msg.type === 'audio' ? (
                    <VoicePlayer
                      src={msg.mediaDataUrl || mediaUrls[msg.id]}
                      durationSec={msg.durationSec}
                      waveform={msg.waveform}
                      fileSize={msg.fileSize}
                      isOwn={isOwn}
                      transferState={msg.transferState}
                      transferProgress={msg.transferProgress}
                      canRetry={isOwn && canRetryDirectTransfer(msg.id)}
                      onCancel={() => onCancelTransfer(msg)}
                      onRetry={() => onRetryTransfer(msg)}
                    />
                  ) : msg.type === 'document' ? (
                    (() => {
                      const docUrl = msg.mediaDataUrl || mediaUrls[msg.id];
                      const busy =
                        msg.transferState === 'connecting' || msg.transferState === 'transferring';
                      const failed =
                        msg.transferState === 'waiting' ||
                        msg.transferState === 'failed' ||
                        msg.transferState === 'canceled';
                      return (
                        <div className="min-w-[220px] sm:min-w-[255px] rounded-xl bg-black/5 dark:bg-black/25 p-2.5 mb-1 space-y-2">
                          <div className="flex items-center gap-2.5">
                            <span className="w-10 h-10 rounded-xl dc-bg-primary text-white flex items-center justify-center shrink-0 shadow-sm">
                              <FileText className="w-5 h-5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold truncate">
                                {msg.fileName || 'Document'}
                              </p>
                              <p className="text-[10px] text-[#667781] dark:text-[#8696a0] tabular-nums">
                                {busy
                                  ? `${msg.transferProgress || 0}% · ${formatFileSize(msg.transferredBytes || 0)} / ${formatFileSize(msg.fileSize)}`
                                  : formatFileSize(msg.fileSize)}
                              </p>
                            </div>
                            {busy ? (
                              <button
                                type="button"
                                onClick={() => onCancelTransfer(msg)}
                                aria-label="Cancel transfer"
                                className="w-8 h-8 rounded-full bg-black/10 dark:bg-white/15 flex items-center justify-center shrink-0 hover:bg-red-500/20"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            ) : docUrl ? (
                              <a
                                href={docUrl}
                                download={msg.fileName || 'file'}
                                aria-label="Download file"
                                className="w-8 h-8 rounded-full bg-black/10 dark:bg-white/15 hover:bg-black/20 flex items-center justify-center shrink-0 transition"
                              >
                                <Download className="w-4 h-4" />
                              </a>
                            ) : failed && isOwn && canRetryDirectTransfer(msg.id) ? (
                              <button
                                type="button"
                                onClick={() => onRetryTransfer(msg)}
                                className="px-2.5 py-1 rounded-full dc-bg-primary text-white text-[10px] font-semibold shrink-0"
                              >
                                Retry
                              </button>
                            ) : null}
                          </div>
                          {busy && (
                            <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/15 overflow-hidden">
                              <div
                                className="h-full dc-bg-primary transition-all duration-150"
                                style={{ width: `${Math.max(4, msg.transferProgress || 0)}%` }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <p className="whitespace-pre-wrap break-words leading-relaxed pr-12">
                      {msg.text}
                    </p>
                  )}

                  {/* Direct Transfer Status Helper (clean, jargon-free) */}
                  {!msg.deletedForEveryone &&
                    msg.transferMode === 'direct' &&
                    msg.transferState &&
                    msg.transferState !== 'completed' && (
                      <div className="flex items-center justify-between gap-2 text-[10px] mt-0.5 mb-0.5">
                        <span
                          className={
                            msg.transferState === 'failed' || msg.transferState === 'waiting'
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : 'dc-text-dark font-medium'
                          }
                        >
                          {msg.transferState === 'connecting'
                            ? 'Connecting…'
                            : msg.transferState === 'transferring'
                              ? `${isOwn ? 'Sending' : 'Receiving'} ${msg.transferProgress || 0}%`
                              : msg.transferState === 'waiting'
                                ? msg.transferError || 'Waiting for friend to open chat'
                                : msg.transferState === 'canceled'
                                  ? 'Canceled'
                                  : msg.transferError || 'Could not send'}
                        </span>
                        {(msg.transferState === 'waiting' ||
                          msg.transferState === 'failed' ||
                          msg.transferState === 'canceled') &&
                          isOwn &&
                          canRetryDirectTransfer(msg.id) && (
                            <button
                              type="button"
                              onClick={() => onRetryTransfer(msg)}
                              className="font-semibold dc-text-dark hover:underline"
                            >
                              Retry
                            </button>
                          )}
                        {(msg.transferState === 'connecting' ||
                          msg.transferState === 'transferring') && (
                          <button
                            type="button"
                            onClick={() => onCancelTransfer(msg)}
                            className="font-semibold text-red-500 hover:underline"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    )}

                  {/* Time + Edited + Ticks */}
                  <div className="flex items-center justify-end gap-1 mt-0.5 text-[10px] text-[#667781] dark:text-[#aebac1]">
                    {msg.edited && !msg.deletedForEveryone && <span>edited</span>}
                    {msg.expiresAt && <Timer className="w-2.5 h-2.5 dc-text-primary" />}
                    <span className="tabular-nums">{formatTime(msg.timestamp)}</span>
                    {renderTick(msg)}
                  </div>

                  {/* Quick Hover/Tap Action Trigger */}
                  {!msg.deletedForEveryone && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMsgMenu(activeMsgMenu === msg.id ? null : msg.id);
                      }}
                      aria-label="Message actions"
                      className={`opacity-0 group-hover:opacity-100 focus:opacity-100 transition absolute top-1 ${
                        isOwn ? '-left-8' : '-right-8'
                      } w-7 h-7 rounded-full bg-white dark:bg-[#233138] shadow flex items-center justify-center text-[#54656f] dark:text-[#aebac1]`}
                    >
                      <Smile className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Reaction Badges */}
                  {reactionEntries.length > 0 && (
                    <div
                      className={`absolute -bottom-3 ${
                        isOwn ? 'right-2' : 'left-2'
                      } flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-white dark:bg-[#202c33] border border-[#e9edef] dark:border-[#2a3942] shadow-sm text-xs`}
                    >
                      {Array.from(new Set(reactionEntries.map(([, e]) => e))).map((emoji) => (
                        <span key={emoji}>{emoji}</span>
                      ))}
                      {reactionEntries.length > 1 && (
                        <span className="text-[10px] text-[#667781] dark:text-[#8696a0] ml-0.5">
                          {reactionEntries.length}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Context Actions Popover */}
                  {activeMsgMenu === msg.id && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`absolute z-30 bottom-full mb-2 ${
                        isOwn ? 'right-0' : 'left-0'
                      } bg-white dark:bg-[#233138] rounded-2xl shadow-2xl border border-[#e9edef] dark:border-[#2a3942] p-2 min-w-[200px] animate-fade-up`}
                    >
                      <div className="flex items-center justify-between gap-1 px-1 pb-2 border-b border-[#e9edef] dark:border-[#2a3942]">
                        {QUICK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              onReact(msg, emoji);
                              setActiveMsgMenu(null);
                            }}
                            className="text-lg hover:scale-125 transition"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                      <div className="pt-1 text-xs">
                        <button
                          type="button"
                          onClick={() => triggerReply(msg)}
                          className="w-full px-3 py-2 flex items-center gap-2 rounded-lg hover:bg-[#f0f2f5] dark:hover:bg-[#182229]"
                        >
                          <Reply className="w-3.5 h-3.5" /> Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onForwardOpen(msg);
                            setActiveMsgMenu(null);
                          }}
                          className="w-full px-3 py-2 flex items-center gap-2 rounded-lg hover:bg-[#f0f2f5] dark:hover:bg-[#182229]"
                        >
                          <Forward className="w-3.5 h-3.5" /> Forward
                        </button>
                        {isOwn && msg.type === 'text' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsg(msg);
                              setText(msg.text);
                              setActiveMsgMenu(null);
                            }}
                            className="w-full px-3 py-2 flex items-center gap-2 rounded-lg hover:bg-[#f0f2f5] dark:hover:bg-[#182229]"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Edit message
                          </button>
                        )}
                        {isOwn && (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteForEveryone(msg);
                              setActiveMsgMenu(null);
                            }}
                            className="w-full px-3 py-2 flex items-center gap-2 rounded-lg text-red-600 dark:text-red-400 hover:bg-[#f0f2f5] dark:hover:bg-[#182229]"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete for everyone
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              {reactionEntries.length > 0 && <div className="h-2" />}
            </React.Fragment>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Attach Error */}
      {attachError && (
        <div role="alert" className="px-4 py-1.5 bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 text-xs flex items-center justify-between">
          <span>{attachError}</span>
          <button type="button" onClick={() => setAttachError('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Reply / Edit Banner */}
      {(replyTo || editingMsg) && (
        <div className="px-4 py-2 bg-[#f0f2f5] dark:bg-[#202c33] border-t border-[#e9edef] dark:border-[#222d34] flex items-center gap-3">
          <div className="flex-1 pl-3 border-l-4 dc-border-primary min-w-0">
            <p className="text-xs font-semibold dc-text-dark">
              {editingMsg ? 'Editing message' : replyTo?.senderName}
            </p>
            <p className="text-xs text-[#667781] dark:text-[#8696a0] truncate">
              {editingMsg ? editingMsg.text : replyTo?.textPreview}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyTo(null);
              setEditingMsg(null);
              if (editingMsg) setText('');
            }}
            className="p-1 text-[#8696a0] hover:text-[#111b21] dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bottom Composer */}
      {isBlocked ? (
        <div className="px-4 py-3 pb-safe bg-[#f0f2f5] dark:bg-[#202c33] text-center text-xs text-[#667781] dark:text-[#8696a0]">
          You blocked this user. Unblock from the menu above to send messages.
        </div>
      ) : (
        <div className="px-3 py-2.5 pb-safe bg-[#f0f2f5] dark:bg-[#202c33] flex items-end gap-2 shrink-0 relative">
          {recording ? (
            <VoiceRecorder
              onCancel={() => setRecording(false)}
              onSend={(blob, durationSec, waveform, mimeType) => {
                setRecording(false);
                const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
                onSendFileDirect({
                  type: 'audio',
                  text: 'Voice note',
                  blob,
                  fileName: `voice-note-${Date.now()}.${ext}`,
                  mimeType,
                  durationSec,
                  waveform,
                  replyTo: replyTo || undefined,
                });
                setReplyTo(null);
              }}
            />
          ) : (
            <>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAttachOpen((v) => !v)}
                  aria-label="Attach media"
                  className="p-2.5 rounded-full text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition"
                >
                  <Paperclip className="w-5 h-5" />
                </button>

                {attachOpen && (
                  <div className="absolute bottom-12 left-0 w-48 rounded-2xl bg-white dark:bg-[#233138] shadow-2xl border border-[#e9edef] dark:border-[#2a3942] p-1.5 z-30 text-xs animate-fade-up space-y-0.5">
                    <label className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-[#f0f2f5] dark:hover:bg-[#182229] cursor-pointer transition">
                      <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white flex items-center justify-center shadow-sm">
                        <ImageIcon className="w-4 h-4" />
                      </span>
                      <span className="font-medium">Photo</span>
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileAttach(e, 'image')} />
                    </label>
                    <label className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-[#f0f2f5] dark:hover:bg-[#182229] cursor-pointer transition">
                      <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shadow-sm">
                        <EyeOff className="w-4 h-4" />
                      </span>
                      <span className="font-medium">View Once</span>
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileAttach(e, 'viewOnceImage')} />
                    </label>
                    <label className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-[#f0f2f5] dark:hover:bg-[#182229] cursor-pointer transition">
                      <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-sm">
                        <Video className="w-4 h-4" />
                      </span>
                      <span className="font-medium">Video</span>
                      <input type="file" accept="video/*" className="hidden" onChange={(e) => handleFileAttach(e, 'video')} />
                    </label>
                    <label className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-[#f0f2f5] dark:hover:bg-[#182229] cursor-pointer transition">
                      <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500 to-pink-500 text-white flex items-center justify-center shadow-sm">
                        <FileText className="w-4 h-4" />
                      </span>
                      <span className="font-medium">Document</span>
                      <input type="file" className="hidden" onChange={(e) => handleFileAttach(e, 'document')} />
                    </label>
                  </div>
                )}
              </div>

              <form onSubmit={handleSend} className="flex-1 flex items-center gap-2">
                <input
                  type="text"
                  value={text}
                  onChange={(e) => handleTextChange(e.target.value)}
                  placeholder="Message"
                  className="flex-1 px-4 py-2.5 rounded-full bg-white dark:bg-[#2a3942] text-sm text-[#111b21] dark:text-[#e9edef] placeholder-[#8696a0] focus:outline-none shadow-sm"
                />
                {text.trim() ? (
                  <button
                    type="submit"
                    aria-label="Send message"
                    className="w-10 h-10 rounded-full dc-bg-primary text-white flex items-center justify-center shrink-0 shadow-md transition active:scale-90"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRecording(true)}
                    aria-label="Record voice note"
                    className="w-10 h-10 rounded-full dc-bg-primary text-white flex items-center justify-center shrink-0 shadow-md transition active:scale-90"
                  >
                    <Mic className="w-5 h-5" />
                  </button>
                )}
              </form>
            </>
          )}
        </div>
      )}

      {playingVideo && (
        <VideoPlayerModal
          src={playingVideo.src}
          fileName={playingVideo.fileName}
          fileSize={playingVideo.fileSize}
          onClose={() => setPlayingVideo(null)}
        />
      )}

      {wallpaperOpen && (
        <WallpaperModal
          chatId={thread.chatId}
          current={wallpaperCfg}
          isDark={darkMode}
          onChange={setWallpaperCfg}
          onClose={() => setWallpaperOpen(false)}
        />
      )}
    </div>
  );
};
