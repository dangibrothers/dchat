import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  Clapperboard,
  Eye,
  Grid,
  Image as ImageIcon,
  MessageCircle,
  Pause,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Type,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Contact, StatusStory, StatusViewer, UserProfile } from '../types';
import { fetchStatusViewers } from '../services/relayService';
import { formatChatListTime, formatTime, STATUS_COLORS } from '../utils/format';
import {
  encodeBgColor,
  getStatusColor,
  getStatusKind,
  HIGHLIGHT_COLORS,
  HIGHLIGHT_EMOJIS,
  loadHighlights,
  saveHighlights,
  type HighlightCollection,
  type HighlightItem,
  type StatusKind,
} from '../utils/highlights';
import { readFileAsDataUrl, stripImageExif } from '../utils/stripExif';
import { Avatar } from './Avatar';

type SubTab = 'stories' | 'posts' | 'shorts';

interface StatusTabProps {
  me: UserProfile;
  friends: Contact[];
  statuses: StatusStory[];
  seenStatusIds: Set<string>;
  onPostStatus: (story: {
    type: 'text' | 'image' | 'video';
    content: string;
    caption?: string;
    bgColor?: string;
  }) => Promise<void>;
  onViewStatus: (story: StatusStory) => void;
  onDeleteStatus: (statusId: string) => void;
  onReplyToStatus: (story: StatusStory, text: string) => void;
}

const ShortReelCard: React.FC<{
  story: StatusStory;
  isOwn: boolean;
  onOpen: () => void;
  onSaveHighlight: () => void;
  onReply: (text: string) => void;
  onDelete: () => void;
}> = ({ story, isOwn, onOpen, onSaveHighlight, onReply, onDelete }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(true);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setPlaying(true);
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  return (
    <div className="relative rounded-3xl overflow-hidden bg-black shadow-lg border border-black/10 dark:border-white/10 aspect-[9/13] max-h-[420px] w-full group">
      <video
        ref={videoRef}
        src={story.content}
        autoPlay
        loop
        muted={muted}
        playsInline
        onClick={togglePlay}
        className="w-full h-full object-cover cursor-pointer"
      />
      <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/70 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />

      {/* Top row */}
      <div className="absolute top-3 inset-x-3 flex items-center justify-between text-white">
        <button
          type="button"
          onClick={onOpen}
          className="flex items-center gap-2 min-w-0"
        >
          <Avatar src={story.ownerPhoto} name={story.ownerName} size="xs" />
          <div className="text-left min-w-0">
            <p className="text-xs font-semibold truncate drop-shadow">{story.ownerName}</p>
            <p className="text-[10px] text-white/75">{formatChatListTime(story.createdAt)}</p>
          </div>
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute short' : 'Mute short'}
            className="w-8 h-8 rounded-full bg-black/45 backdrop-blur flex items-center justify-center"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? 'Pause short' : 'Play short'}
            className="w-8 h-8 rounded-full bg-black/45 backdrop-blur flex items-center justify-center"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
          </button>
        </div>
      </div>

      {/* Bottom caption + actions */}
      <div className="absolute bottom-3 inset-x-3 text-white space-y-2">
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0 flex-1">
            {story.caption && (
              <p className="text-xs font-medium leading-snug line-clamp-2 drop-shadow">
                {story.caption}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSaveHighlight}
              title="Save to Highlight"
              className="w-8 h-8 rounded-full bg-white/20 backdrop-blur flex items-center justify-center hover:bg-white/30 transition active:scale-90"
            >
              <BookmarkPlus className="w-4 h-4" />
            </button>
            {isOwn ? (
              <button
                type="button"
                onClick={onDelete}
                title="Delete short"
                className="w-8 h-8 rounded-full bg-red-600/80 flex items-center justify-center hover:bg-red-600 transition active:scale-90"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setReplyOpen((v) => !v)}
                title="Reply"
                className="w-8 h-8 rounded-full dc-bg-primary flex items-center justify-center shadow transition active:scale-90"
              >
                <MessageCircle className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {replyOpen && !isOwn && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!replyText.trim()) return;
              onReply(replyText.trim());
              setReplyText('');
              setReplyOpen(false);
            }}
            className="flex items-center gap-1.5 animate-fade-up"
          >
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Reply to short…"
              autoFocus
              className="flex-1 px-3 py-1.5 rounded-full bg-white/20 backdrop-blur text-white placeholder-white/70 text-xs focus:outline-none"
            />
            <button
              type="submit"
              className="w-8 h-8 rounded-full dc-bg-primary text-white flex items-center justify-center shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export const StatusTab: React.FC<StatusTabProps> = ({
  me,
  friends,
  statuses,
  seenStatusIds,
  onPostStatus,
  onViewStatus,
  onDeleteStatus,
  onReplyToStatus,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('stories');

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerKind, setComposerKind] = useState<StatusKind>('story');
  const [composerType, setComposerType] = useState<'text' | 'image' | 'video'>('text');
  const [textContent, setTextContent] = useState('');
  const [caption, setCaption] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_COLORS[0]);
  const [mediaDataUrl, setMediaDataUrl] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');

  // Fullscreen Story / Note / Post viewer
  const [viewing, setViewing] = useState<StatusStory | null>(null);
  const [viewerList, setViewerList] = useState<StatusViewer[]>([]);
  const [replyText, setReplyText] = useState('');
  const [showViewers, setShowViewers] = useState(false);

  // Highlights (saved locally on device so they last past 24h)
  const [highlights, setHighlights] = useState<HighlightCollection[]>(() => loadHighlights(me.uid));
  const [saveTarget, setSaveTarget] = useState<StatusStory | null>(null);
  const [newHighlightTitle, setNewHighlightTitle] = useState('');
  const [newHighlightEmoji, setNewHighlightEmoji] = useState(HIGHLIGHT_EMOJIS[0]);
  const [newHighlightColor, setNewHighlightColor] = useState(HIGHLIGHT_COLORS[0]);
  const [highlightError, setHighlightError] = useState('');
  const [viewingHighlight, setViewingHighlight] = useState<{
    col: HighlightCollection;
    index: number;
  } | null>(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    setHighlights(loadHighlights(me.uid));
  }, [me.uid]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2200);
  };

  // Partition visible friend updates by kind (Notes / Stories / Posts / Shorts)
  const { notes, storyItems, posts, shorts } = useMemo(() => {
    const n: StatusStory[] = [];
    const st: StatusStory[] = [];
    const p: StatusStory[] = [];
    const sh: StatusStory[] = [];
    statuses.forEach((s) => {
      const k = getStatusKind(s);
      if (k === 'note') n.push(s);
      else if (k === 'post') p.push(s);
      else if (k === 'short') sh.push(s);
      else st.push(s);
    });
    return { notes: n, storyItems: st, posts: p, shorts: sh };
  }, [statuses]);

  const myNote = useMemo(() => notes.find((n) => n.ownerUid === me.uid) || null, [notes, me.uid]);
  const friendNotes = useMemo(() => {
    const seen = new Set<string>();
    return notes
      .filter((n) => n.ownerUid !== me.uid)
      .filter((n) => {
        if (seen.has(n.ownerUid)) return false;
        seen.add(n.ownerUid);
        return true;
      });
  }, [notes, me.uid]);

  const myStatuses = useMemo(
    () => storyItems.filter((s) => s.ownerUid === me.uid),
    [storyItems, me.uid]
  );

  const friendStoryGroups = useMemo(() => {
    const map = new Map<string, StatusStory[]>();
    storyItems
      .filter((s) => s.ownerUid !== me.uid)
      .forEach((s) => {
        const list = map.get(s.ownerUid) || [];
        list.push(s);
        map.set(s.ownerUid, list);
      });
    return Array.from(map.values()).map((items) =>
      items.sort((a, b) => a.createdAt - b.createdAt)
    );
  }, [storyItems, me.uid]);

  const openComposer = (kind: StatusKind, type: 'text' | 'image' | 'video') => {
    setError('');
    setComposerKind(kind);
    setComposerType(type);
    setTextContent(kind === 'note' && myNote ? myNote.content : '');
    setCaption('');
    setMediaDataUrl('');
    setComposerOpen(true);
  };

  const handleMediaPick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: StatusKind,
    type: 'image' | 'video'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      if (type === 'image') {
        const { dataUrl } = await stripImageExif(file, { maxDimension: 960, quality: 0.72 });
        setMediaDataUrl(dataUrl);
      } else {
        if (file.size > 550_000) {
          setError('Please choose a short clip under 550 KB. For big videos, send directly in chat.');
          return;
        }
        const dataUrl = await readFileAsDataUrl(file, 550_000);
        setMediaDataUrl(dataUrl);
      }
      setComposerKind(kind);
      setComposerType(type);
      setCaption('');
      setComposerOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load media.');
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const content = composerType === 'text' ? textContent.trim() : mediaDataUrl;
    if (!content) {
      setError('Please add text or media first.');
      return;
    }
    setPosting(true);
    try {
      // Replace previous note so each user has one crisp active note
      if (composerKind === 'note' && myNote) {
        onDeleteStatus(myNote.id);
      }
      await onPostStatus({
        type: composerType,
        content: composerKind === 'note' ? content.slice(0, 80) : content,
        caption: caption.trim(),
        bgColor: encodeBgColor(composerKind, bgColor),
      });
      setComposerOpen(false);
      setTextContent('');
      setCaption('');
      setMediaDataUrl('');
      showToast(
        composerKind === 'note'
          ? 'Note shared!'
          : composerKind === 'post'
            ? 'Post shared!'
            : composerKind === 'short'
              ? 'Short shared!'
              : 'Status posted!'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish.');
    } finally {
      setPosting(false);
    }
  };

  const openViewer = (story: StatusStory) => {
    setViewing(story);
    setShowViewers(false);
    setReplyText('');
    setViewerList([]);
    if (story.ownerUid === me.uid) {
      fetchStatusViewers(story.id).then(setViewerList);
    } else {
      onViewStatus(story);
    }
  };

  const addItemToHighlight = (colId: string, story: StatusStory) => {
    setHighlightError('');
    const item: HighlightItem = {
      id: `${story.id}_${Date.now()}`,
      type: story.type,
      content: story.content,
      caption: story.caption,
      bgColor: getStatusColor(story.bgColor),
      ownerName: story.ownerName,
      ownerPhoto: story.ownerPhoto,
      savedAt: Date.now(),
    };
    const next = highlights.map((c) =>
      c.id === colId ? { ...c, items: [...c.items, item] } : c
    );
    try {
      saveHighlights(me.uid, next);
      setHighlights(next);
      setSaveTarget(null);
      showToast('Saved to Highlight!');
    } catch (err) {
      setHighlightError(err instanceof Error ? err.message : 'Could not save highlight.');
    }
  };

  const createHighlightAndSave = () => {
    const title = newHighlightTitle.trim().slice(0, 18);
    if (!title) {
      setHighlightError('Enter a highlight name.');
      return;
    }
    const items: HighlightItem[] = saveTarget
      ? [
          {
            id: `${saveTarget.id}_${Date.now()}`,
            type: saveTarget.type,
            content: saveTarget.content,
            caption: saveTarget.caption,
            bgColor: getStatusColor(saveTarget.bgColor),
            ownerName: saveTarget.ownerName,
            ownerPhoto: saveTarget.ownerPhoto,
            savedAt: Date.now(),
          },
        ]
      : [];
    const nextCol: HighlightCollection = {
      id: `hl_${Date.now()}`,
      title,
      emoji: newHighlightEmoji,
      color: newHighlightColor,
      items,
      createdAt: Date.now(),
    };
    const next = [nextCol, ...highlights];
    try {
      saveHighlights(me.uid, next);
      setHighlights(next);
      setNewHighlightTitle('');
      setSaveTarget(null);
      showToast('Highlight created!');
    } catch (err) {
      setHighlightError(err instanceof Error ? err.message : 'Could not create highlight.');
    }
  };

  const removeHighlightItem = (colId: string, itemId: string) => {
    const next = highlights
      .map((c) => (c.id === colId ? { ...c, items: c.items.filter((i) => i.id !== itemId) } : c))
      .filter((c) => c.items.length > 0);
    saveHighlights(me.uid, next);
    setHighlights(next);
    setViewingHighlight(null);
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto pb-20">
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full dc-bg-primary text-white text-xs font-semibold shadow-xl animate-fade-up">
          {toast}
        </div>
      )}

      {/* 1. Floating Notes Bar */}
      <section className="px-4 pt-3 pb-2 border-b border-[#e9edef]/70 dark:border-[#222d34]/70">
        <div className="flex items-center justify-between mb-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#54656f] dark:text-[#8696a0] flex items-center gap-1">
            <Sparkles className="w-3 h-3 dc-text-primary" />
            Notes
          </p>
          <button
            type="button"
            onClick={() => openComposer('note', 'text')}
            className="text-[11px] font-semibold dc-text-dark hover:underline"
          >
            {myNote ? 'Edit note' : '+ Add note'}
          </button>
        </div>

        <div className="flex items-end gap-3.5 overflow-x-auto pb-1 no-scrollbar">
          {/* My Note Bubble */}
          <button
            type="button"
            onClick={() => (myNote ? openViewer(myNote) : openComposer('note', 'text'))}
            className="flex flex-col items-center gap-1 shrink-0 w-[68px] group"
          >
            <div className="relative pt-6">
              <div className="absolute -top-0.5 left-1/2 -translate-x-1/2 max-w-[74px] px-2 py-1 rounded-2xl bg-white dark:bg-[#233138] border border-[#e9edef] dark:border-[#2f3f48] shadow-sm text-[10px] leading-tight font-medium text-[#111b21] dark:text-[#e9edef] truncate">
                {myNote ? myNote.content : 'Note…'}
              </div>
              <Avatar src={me.photoURL} name={me.displayName} size="md" />
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full dc-bg-primary text-white flex items-center justify-center border-2 border-white dark:border-[#111b21] shadow-sm">
                <Plus className="w-3 h-3" />
              </span>
            </div>
            <span className="text-[10px] font-semibold text-[#54656f] dark:text-[#aebac1] truncate w-full text-center">
              Your note
            </span>
          </button>

          {/* Friends' Note Bubbles */}
          {friendNotes.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => openViewer(n)}
              className="flex flex-col items-center gap-1 shrink-0 w-[68px] group"
            >
              <div className="relative pt-6">
                <div
                  style={{ borderColor: getStatusColor(n.bgColor) }}
                  className="absolute -top-0.5 left-1/2 -translate-x-1/2 max-w-[76px] px-2 py-1 rounded-2xl bg-white dark:bg-[#233138] border shadow-sm text-[10px] leading-tight font-medium text-[#111b21] dark:text-[#e9edef] truncate"
                >
                  {n.content}
                </div>
                <Avatar
                  src={n.ownerPhoto}
                  name={n.ownerName}
                  size="md"
                  ring={seenStatusIds.has(n.id) ? 'seen' : 'unseen'}
                />
              </div>
              <span className="text-[10px] font-medium text-[#54656f] dark:text-[#aebac1] truncate w-full text-center">
                {n.ownerName.split(' ')[0]}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 2. Highlights Row */}
      {highlights.length > 0 && (
        <section className="px-4 py-2.5 border-b border-[#e9edef]/70 dark:border-[#222d34]/70">
          <div className="flex items-center justify-between mb-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#54656f] dark:text-[#8696a0] flex items-center gap-1">
              <Bookmark className="w-3 h-3 dc-text-primary" />
              Highlights
            </p>
          </div>
          <div className="flex items-center gap-3 overflow-x-auto pb-0.5">
            {highlights.map((col) => (
              <button
                key={col.id}
                type="button"
                onClick={() => setViewingHighlight({ col, index: 0 })}
                className="flex flex-col items-center gap-1 shrink-0 w-16 group"
              >
                <span
                  style={{ background: col.color }}
                  className="w-12 h-12 rounded-full p-[2.5px] shadow-md transition group-hover:scale-105 group-active:scale-95"
                >
                  <span className="w-full h-full rounded-full bg-white dark:bg-[#111b21] flex items-center justify-center text-lg">
                    {col.emoji}
                  </span>
                </span>
                <span className="text-[10px] font-semibold text-[#111b21] dark:text-[#e9edef] truncate w-full text-center">
                  {col.title}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 3. Sub-view Pill Switcher: Stories / Posts / Shorts */}
      <div className="px-4 pt-3 pb-2">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#f0f2f5] dark:bg-[#202c33]">
          {([
            { id: 'stories', label: 'Stories', icon: Eye, count: storyItems.length },
            { id: 'posts', label: 'Posts', icon: Grid, count: posts.length },
            { id: 'shorts', label: 'Shorts', icon: Clapperboard, count: shorts.length },
          ] as const).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  active
                    ? 'bg-white dark:bg-[#111b21] dc-text-dark shadow-sm'
                    : 'text-[#667781] dark:text-[#8696a0]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div role="alert" className="mx-4 mb-2 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-xl px-3 py-2">
          {error}
        </div>
      )}

      {/* --- SUB-TAB: STORIES --- */}
      {subTab === 'stories' && (
        <div className="flex-1">
          <div className="mx-3 mb-2 p-3 rounded-2xl bg-[#f7f8fa] dark:bg-[#1b272e] border border-[#e9edef] dark:border-[#24323a] flex items-center gap-3">
            <button
              type="button"
              onClick={() => (myStatuses.length > 0 ? openViewer(myStatuses[0]) : openComposer('story', 'text'))}
              className="relative shrink-0"
            >
              <Avatar
                src={me.photoURL}
                name={me.displayName}
                size="md"
                ring={myStatuses.length > 0 ? 'unseen' : 'none'}
              />
              {myStatuses.length === 0 && (
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full dc-bg-primary text-white flex items-center justify-center border-2 border-white dark:border-[#1b272e]">
                  <Plus className="w-3 h-3" />
                </span>
              )}
            </button>

            <div
              className="flex-1 min-w-0 cursor-pointer"
              onClick={() => (myStatuses.length > 0 ? openViewer(myStatuses[0]) : openComposer('story', 'text'))}
            >
              <p className="text-sm font-bold text-[#111b21] dark:text-[#e9edef]">My Story</p>
              <p className="text-[11px] text-[#667781] dark:text-[#8696a0] truncate">
                {myStatuses.length > 0
                  ? `${myStatuses.length} active · 24h`
                  : 'Share a private update'}
              </p>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => openComposer('story', 'text')}
                aria-label="New text story"
                className="p-2 rounded-full dc-text-dark hover:bg-black/5 dark:hover:bg-white/10 transition"
              >
                <Type className="w-4 h-4" />
              </button>
              <label
                aria-label="New photo story"
                className="p-2 rounded-full dc-text-dark hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
              >
                <ImageIcon className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleMediaPick(e, 'story', 'image')}
                />
              </label>
              <label
                aria-label="New video story"
                className="p-2 rounded-full dc-text-dark hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
              >
                <Video className="w-4 h-4" />
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => handleMediaPick(e, 'story', 'video')}
                />
              </label>
            </div>
          </div>

          <div className="px-4 pt-2 pb-1">
            <p className="text-[11px] font-bold text-[#54656f] dark:text-[#8696a0] uppercase tracking-wider">
              Friends only ({friends.filter((f) => !f.blocked).length})
            </p>
          </div>

          {friendStoryGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-8 text-center">
              <div className="w-14 h-14 rounded-2xl dc-bg-soft dc-text-primary flex items-center justify-center mb-3">
                <Eye className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef]">
                No stories yet
              </p>
              <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-1 max-w-xs">
                Stories, Notes, Posts & Shorts are private to accepted friends only.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#e9edef]/60 dark:divide-[#222d34]/60">
              {friendStoryGroups.map((group) => {
                const latest = group[group.length - 1];
                const alreadySeen = group.every((s) => seenStatusIds.has(s.id));
                return (
                  <button
                    key={latest.ownerUid}
                    type="button"
                    onClick={() => openViewer(latest)}
                    className="w-full px-4 py-3 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#202c33] text-left transition"
                  >
                    <Avatar
                      src={latest.ownerPhoto}
                      name={latest.ownerName}
                      size="md"
                      ring={alreadySeen ? 'seen' : 'unseen'}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
                        {latest.ownerName}
                      </p>
                      <p className="text-xs text-[#667781] dark:text-[#8696a0]">
                        {formatChatListTime(latest.createdAt)}, {formatTime(latest.createdAt)} ·{' '}
                        {group.length} update{group.length > 1 ? 's' : ''}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* --- SUB-TAB: POSTS --- */}
      {subTab === 'posts' && (
        <div className="px-3 space-y-3">
          <div className="flex items-center gap-2">
            <label className="flex-1 py-2.5 px-3 rounded-2xl dc-bg-primary text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition active:scale-95">
              <ImageIcon className="w-4 h-4" />
              New Photo Post
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleMediaPick(e, 'post', 'image')}
              />
            </label>
            <button
              type="button"
              onClick={() => openComposer('post', 'text')}
              className="py-2.5 px-4 rounded-2xl bg-[#f0f2f5] dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] text-xs font-semibold inline-flex items-center gap-1.5 transition active:scale-95"
            >
              <Type className="w-4 h-4 dc-text-primary" />
              Text Post
            </button>
          </div>

          {posts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
              <div className="w-14 h-14 rounded-2xl dc-bg-soft dc-text-primary flex items-center justify-center mb-3">
                <Grid className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef]">
                No posts yet
              </p>
              <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-1">
                Share a photo or thought privately with your friends.
              </p>
            </div>
          ) : (
            posts.map((post) => {
              const isOwn = post.ownerUid === me.uid;
              return (
                <article
                  key={post.id}
                  className="rounded-3xl bg-white dark:bg-[#1a252c] border border-[#e9edef] dark:border-[#24323a] shadow-sm overflow-hidden dc-card-hover"
                >
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={post.ownerPhoto} name={post.ownerName} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#111b21] dark:text-[#e9edef] truncate">
                          {post.ownerName}
                        </p>
                        <p className="text-[10px] text-[#667781] dark:text-[#8696a0]">
                          @{post.ownerUsername} · {formatChatListTime(post.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSaveTarget(post)}
                        title="Save to Highlight"
                        className="p-1.5 rounded-full text-[#667781] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <BookmarkPlus className="w-4 h-4" />
                      </button>
                      {isOwn && (
                        <button
                          type="button"
                          onClick={() => onDeleteStatus(post.id)}
                          title="Delete post"
                          className="p-1.5 rounded-full text-red-500 hover:bg-red-500/10"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {post.type === 'image' ? (
                    <img
                      src={post.content}
                      alt={post.caption || 'Post'}
                      onClick={() => openViewer(post)}
                      className="w-full max-h-80 object-cover cursor-pointer bg-black/5"
                    />
                  ) : (
                    <div
                      onClick={() => openViewer(post)}
                      style={{
                        background: `linear-gradient(135deg, ${getStatusColor(post.bgColor)}, #0f172a)`,
                      }}
                      className="px-6 py-10 text-center cursor-pointer"
                    >
                      <p className="text-white text-lg font-bold leading-snug break-words">
                        {post.content}
                      </p>
                    </div>
                  )}

                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <p className="text-xs text-[#111b21] dark:text-[#e9edef] flex-1 min-w-0 line-clamp-2">
                      {post.caption || ''}
                    </p>
                    {!isOwn ? (
                      <button
                        type="button"
                        onClick={() => openViewer(post)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full dc-bg-soft dc-text-dark text-[11px] font-semibold shrink-0 transition active:scale-95"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Reply
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openViewer(post)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f0f2f5] dark:bg-[#202c33] text-[11px] font-medium text-[#54656f] dark:text-[#aebac1] shrink-0"
                      >
                        <Eye className="w-3 h-3" />
                        Views
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* --- SUB-TAB: SHORTS --- */}
      {subTab === 'shorts' && (
        <div className="px-3 space-y-3">
          <label className="w-full py-2.5 px-4 rounded-2xl dc-bg-primary text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition active:scale-95">
            <Clapperboard className="w-4 h-4" />
            Upload Short Clip (under 550 KB)
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => handleMediaPick(e, 'short', 'video')}
            />
          </label>

          {shorts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
              <div className="w-14 h-14 rounded-2xl dc-bg-soft dc-text-primary flex items-center justify-center mb-3">
                <Clapperboard className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef]">
                No shorts yet
              </p>
              <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-1">
                Post short vertical clips privately for your friends.
              </p>
            </div>
          ) : (
            shorts.map((sh) => (
              <ShortReelCard
                key={sh.id}
                story={sh}
                isOwn={sh.ownerUid === me.uid}
                onOpen={() => openViewer(sh)}
                onSaveHighlight={() => setSaveTarget(sh)}
                onReply={(txt) => onReplyToStatus(sh, txt)}
                onDelete={() => onDeleteStatus(sh.id)}
              />
            ))
          )}
        </div>
      )}

      {/* Create Note / Story / Post / Short Modal */}
      {composerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex flex-col"
          style={{ backgroundColor: composerType === 'text' ? bgColor : '#0b141a' }}
        >
          <div className="flex items-center justify-between px-4 py-3 pt-safe text-white">
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="p-2 rounded-full bg-black/25 hover:bg-black/40"
            >
              <X className="w-5 h-5" />
            </button>
            <span className="text-xs font-semibold bg-black/25 px-3 py-1 rounded-full capitalize">
              New {composerKind} · Friends only
            </span>
            {composerType === 'text' && (
              <div className="flex items-center gap-1">
                {STATUS_COLORS.slice(0, 4).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setBgColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 rounded-full border-2 ${
                      bgColor === c ? 'border-white' : 'border-white/30'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handlePublish} className="flex-1 flex flex-col justify-center items-center px-6">
            {composerType === 'text' ? (
              <textarea
                autoFocus
                maxLength={composerKind === 'note' ? 80 : 280}
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                placeholder={
                  composerKind === 'note'
                    ? 'Share a quick thought…'
                    : composerKind === 'post'
                      ? 'Write your post…'
                      : 'Type a private story…'
                }
                className="w-full max-w-lg bg-transparent text-white placeholder-white/60 text-2xl sm:text-3xl font-semibold text-center resize-none focus:outline-none"
                rows={composerKind === 'note' ? 2 : 4}
              />
            ) : composerType === 'image' ? (
              <div className="flex flex-col items-center gap-4 w-full max-w-md">
                <img
                  src={mediaDataUrl}
                  alt="Preview"
                  className="max-h-[55vh] rounded-2xl object-contain shadow-2xl"
                />
                <input
                  type="text"
                  maxLength={200}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Add a caption…"
                  className="w-full px-4 py-2.5 rounded-full bg-white/15 text-white placeholder-white/60 text-sm focus:outline-none"
                />
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4 w-full max-w-md">
                <video
                  src={mediaDataUrl}
                  controls
                  className="max-h-[55vh] rounded-2xl shadow-2xl"
                />
                <input
                  type="text"
                  maxLength={200}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Add a caption…"
                  className="w-full px-4 py-2.5 rounded-full bg-white/15 text-white placeholder-white/60 text-sm focus:outline-none"
                />
              </div>
            )}

            {composerKind === 'note' && (
              <p className="mt-2 text-xs text-white/75">{textContent.length}/80</p>
            )}

            <button
              type="submit"
              disabled={posting}
              className="mt-8 inline-flex items-center gap-2 px-6 py-3 rounded-full dc-bg-primary text-white font-semibold text-sm shadow-xl disabled:opacity-60 transition active:scale-95"
            >
              <Send className="w-4 h-4" />
              {posting ? 'Sharing…' : `Share ${composerKind}`}
            </button>
          </form>
        </div>
      )}

      {/* Save to Highlight Modal */}
      {saveTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSaveTarget(null)}
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#111b21] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] p-5 pb-safe space-y-4 animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#111b21] dark:text-[#e9edef]">
                Save to Highlight
              </h3>
              <button
                type="button"
                onClick={() => setSaveTarget(null)}
                className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#667781]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {highlights.length > 0 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {highlights.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => addItemToHighlight(col.id, saveTarget)}
                    className="w-full px-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] flex items-center gap-2.5 text-left hover:opacity-90 transition"
                  >
                    <span
                      style={{ background: col.color }}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-sm"
                    >
                      {col.emoji}
                    </span>
                    <span className="flex-1 text-sm font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
                      {col.title}
                    </span>
                    <span className="text-[11px] text-[#8696a0]">{col.items.length}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-2.5 pt-2 border-t border-[#e9edef] dark:border-[#222d34]">
              <p className="text-xs font-semibold text-[#54656f] dark:text-[#8696a0]">
                Or create new
              </p>
              <input
                type="text"
                maxLength={18}
                value={newHighlightTitle}
                onChange={(e) => setNewHighlightTitle(e.target.value)}
                placeholder="Highlight name (e.g. Vibes)"
                className="w-full px-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none"
              />
              <div className="flex items-center justify-between gap-1 overflow-x-auto">
                {HIGHLIGHT_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setNewHighlightEmoji(em)}
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-base shrink-0 ${
                      newHighlightEmoji === em ? 'dc-bg-soft ring-2 dc-border-primary' : ''
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewHighlightColor(c)}
                    style={{ background: c }}
                    className={`w-6 h-6 rounded-full ${
                      newHighlightColor === c ? 'ring-2 ring-offset-2 ring-[#111b21] dark:ring-white dark:ring-offset-[#111b21]' : ''
                    }`}
                  />
                ))}
              </div>
              {highlightError && (
                <p className="text-xs text-red-500">{highlightError}</p>
              )}
              <button
                type="button"
                onClick={createHighlightAndSave}
                className="w-full py-2.5 rounded-xl dc-bg-primary text-white text-xs font-semibold transition active:scale-[0.99]"
              >
                Create & Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Highlight Viewer */}
      {viewingHighlight && (() => {
        const { col, index } = viewingHighlight;
        const item = col.items[index];
        if (!item) return null;
        return (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex flex-col justify-between"
            style={{ backgroundColor: item.type === 'text' ? item.bgColor : '#000' }}
          >
            <div className="p-4 pt-safe bg-gradient-to-b from-black/60 to-transparent">
              <div className="flex gap-1 mb-3">
                {col.items.map((it, idx) => (
                  <div key={it.id} className="flex-1 h-1 bg-white/30 rounded-full overflow-hidden">
                    <div
                      className={`h-full bg-white ${
                        idx < index ? 'w-full' : idx === index ? 'animate-status-progress' : 'w-0'
                      }`}
                    />
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between text-white">
                <div className="flex items-center gap-2.5">
                  <span
                    style={{ background: col.color }}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-sm"
                  >
                    {col.emoji}
                  </span>
                  <div>
                    <p className="text-sm font-bold">{col.title}</p>
                    <p className="text-[11px] text-white/75">{item.ownerName}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => removeHighlightItem(col.id, item.id)}
                    aria-label="Remove from highlight"
                    className="p-2 rounded-full bg-white/15 hover:bg-red-600/80 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingHighlight(null)}
                    className="p-2 rounded-full bg-white/15 hover:bg-white/25 transition"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

            <div
              onClick={() => {
                if (index + 1 < col.items.length) {
                  setViewingHighlight({ col, index: index + 1 });
                } else {
                  setViewingHighlight(null);
                }
              }}
              className="flex-1 flex flex-col items-center justify-center px-6 text-center cursor-pointer"
            >
              {item.type === 'text' ? (
                <p className="text-white text-2xl sm:text-4xl font-semibold max-w-xl break-words">
                  {item.content}
                </p>
              ) : item.type === 'image' ? (
                <img src={item.content} alt={item.caption || ''} className="max-h-[70vh] rounded-2xl object-contain" />
              ) : (
                <video src={item.content} controls autoPlay className="max-h-[70vh] rounded-2xl" />
              )}
              {item.caption && (
                <p className="mt-4 text-sm text-white bg-black/50 px-4 py-1.5 rounded-full">
                  {item.caption}
                </p>
              )}
            </div>
            <div className="h-10 pb-safe" />
          </div>
        );
      })()}

      {/* Fullscreen Status / Note / Post Viewer */}
      {viewing && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex flex-col justify-between"
          style={{
            backgroundColor: viewing.type === 'text' ? getStatusColor(viewing.bgColor) : '#000',
          }}
        >
          <div className="p-4 pt-safe bg-gradient-to-b from-black/60 to-transparent">
            <div className="h-1 bg-white/25 rounded-full overflow-hidden mb-3">
              <div className="h-full bg-white animate-status-progress" />
            </div>
            <div className="flex items-center justify-between text-white">
              <div className="flex items-center gap-3">
                <Avatar src={viewing.ownerPhoto} name={viewing.ownerName} size="sm" />
                <div>
                  <p className="text-sm font-semibold">{viewing.ownerName}</p>
                  <p className="text-[11px] text-white/75 capitalize">
                    {getStatusKind(viewing)} · {formatTime(viewing.createdAt)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSaveTarget(viewing)}
                  aria-label="Save to highlight"
                  className="p-2 rounded-full bg-white/15 hover:bg-white/25 transition"
                >
                  <BookmarkPlus className="w-4 h-4" />
                </button>
                {viewing.ownerUid === me.uid && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteStatus(viewing.id);
                      setViewing(null);
                    }}
                    aria-label="Delete"
                    className="p-2 rounded-full bg-white/15 hover:bg-red-600/80 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewing(null)}
                  className="p-2 rounded-full bg-white/15 hover:bg-white/25 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center px-6 text-center overflow-hidden">
            {viewing.type === 'text' ? (
              <p className="text-white text-2xl sm:text-4xl font-semibold max-w-xl leading-snug break-words">
                {viewing.content}
              </p>
            ) : viewing.type === 'image' ? (
              <img
                src={viewing.content}
                alt={viewing.caption || 'Update'}
                className="max-h-[70vh] rounded-xl object-contain"
              />
            ) : (
              <video src={viewing.content} controls autoPlay className="max-h-[70vh] rounded-xl" />
            )}
            {viewing.caption && (
              <p className="mt-4 text-sm text-white bg-black/50 px-4 py-1.5 rounded-full">
                {viewing.caption}
              </p>
            )}
          </div>

          <div className="p-4 pb-safe bg-gradient-to-t from-black/70 to-transparent">
            {viewing.ownerUid === me.uid ? (
              <div className="max-w-md mx-auto">
                <button
                  type="button"
                  onClick={() => setShowViewers((v) => !v)}
                  className="mx-auto flex items-center gap-2 text-white text-xs font-medium bg-white/15 px-4 py-2 rounded-full"
                >
                  <Eye className="w-4 h-4" />
                  {viewerList.length} view{viewerList.length === 1 ? '' : 's'}
                </button>
                {showViewers && (
                  <div className="mt-3 bg-[#111b21] border border-white/10 rounded-xl p-3 max-h-44 overflow-y-auto space-y-2">
                    {viewerList.length ? (
                      viewerList.map((v) => (
                        <div key={v.uid} className="flex items-center gap-2.5 text-white text-xs">
                          <Avatar src={v.photoURL} name={v.name} size="xs" />
                          <span className="flex-1 truncate font-medium">{v.name}</span>
                          <span className="text-white/50">{formatTime(v.viewedAt)}</span>
                        </div>
                      ))
                    ) : (
                      <p className="text-center text-xs text-white/60 py-2">No viewers yet</p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!replyText.trim()) return;
                  onReplyToStatus(viewing, replyText.trim());
                  setReplyText('');
                  setViewing(null);
                }}
                className="max-w-md mx-auto flex items-center gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Reply directly in chat…"
                  className="flex-1 px-4 py-2.5 rounded-full bg-white/20 text-white placeholder-white/70 text-sm backdrop-blur focus:outline-none"
                />
                <button
                  type="submit"
                  className="w-10 h-10 rounded-full dc-bg-primary text-white flex items-center justify-center shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
