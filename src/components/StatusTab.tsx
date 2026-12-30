import React, { useMemo, useState } from 'react';
import {
  Eye,
  Image as ImageIcon,
  Plus,
  Send,
  Trash2,
  Type,
  Video,
  X,
} from 'lucide-react';
import type { Contact, StatusStory, StatusViewer, UserProfile } from '../types';
import { fetchStatusViewers } from '../services/relayService';
import { formatChatListTime, formatTime, STATUS_COLORS } from '../utils/format';
import { readFileAsDataUrl, stripImageExif } from '../utils/stripExif';
import { Avatar } from './Avatar';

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

function resolveBgColor(raw?: string): string {
  if (!raw) return '#008069';
  const idx = raw.indexOf(':');
  const val = idx >= 0 ? raw.slice(idx + 1) : raw;
  return /^#[0-9a-fA-F]{3,8}$/.test(val) ? val : '#008069';
}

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
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<'text' | 'image' | 'video'>('text');
  const [textContent, setTextContent] = useState('');
  const [caption, setCaption] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_COLORS[0]);
  const [mediaDataUrl, setMediaDataUrl] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');

  const [viewing, setViewing] = useState<StatusStory | null>(null);
  const [viewerList, setViewerList] = useState<StatusViewer[]>([]);
  const [replyText, setReplyText] = useState('');
  const [showViewers, setShowViewers] = useState(false);

  const myStatuses = useMemo(
    () => statuses.filter((s) => s.ownerUid === me.uid),
    [statuses, me.uid]
  );

  const friendGroups = useMemo(() => {
    const map = new Map<string, StatusStory[]>();
    statuses
      .filter((s) => s.ownerUid !== me.uid)
      .forEach((s) => {
        const list = map.get(s.ownerUid) || [];
        list.push(s);
        map.set(s.ownerUid, list);
      });
    return Array.from(map.values()).map((items) =>
      items.sort((a, b) => a.createdAt - b.createdAt)
    );
  }, [statuses, me.uid]);

  const handleMediaPick = async (e: React.ChangeEvent<HTMLInputElement>, type: 'image' | 'video') => {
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
          setError('Please pick a short video under 550 KB for Status.');
          return;
        }
        const dataUrl = await readFileAsDataUrl(file, 550_000);
        setMediaDataUrl(dataUrl);
      }
      setComposerType(type);
      setComposerOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load status media.');
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const content = composerType === 'text' ? textContent.trim() : mediaDataUrl;
    if (!content) {
      setError('Please enter text or choose media for your status.');
      return;
    }
    setPosting(true);
    try {
      await onPostStatus({
        type: composerType,
        content,
        caption: caption.trim(),
        bgColor,
      });
      setComposerOpen(false);
      setTextContent('');
      setCaption('');
      setMediaDataUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post status.');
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

  return (
    <div className="flex flex-col h-full overflow-y-auto pb-20">
      {/* My Status Card */}
      <div className="px-4 py-3.5 flex items-center gap-3 border-b border-[#e9edef] dark:border-[#222d34]">
        <button
          type="button"
          onClick={() => {
            if (myStatuses.length > 0) {
              openViewer(myStatuses[0]);
            } else {
              setComposerType('text');
              setMediaDataUrl('');
              setComposerOpen(true);
            }
          }}
          className="relative shrink-0"
        >
          <Avatar
            src={me.photoURL}
            name={me.displayName}
            size="md"
            ring={myStatuses.length > 0 ? 'unseen' : 'none'}
          />
          {myStatuses.length === 0 && (
            <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full dc-bg-primary text-white flex items-center justify-center border-2 border-white dark:border-[#111b21]">
              <Plus className="w-3 h-3" />
            </span>
          )}
        </button>

        <div
          className="flex-1 min-w-0 cursor-pointer"
          onClick={() => {
            if (myStatuses.length > 0) openViewer(myStatuses[0]);
            else {
              setComposerType('text');
              setMediaDataUrl('');
              setComposerOpen(true);
            }
          }}
        >
          <p className="text-sm font-bold text-[#111b21] dark:text-[#e9edef]">My Status</p>
          <p className="text-xs text-[#667781] dark:text-[#8696a0] truncate">
            {myStatuses.length > 0
              ? `${myStatuses.length} active · expires in 24h`
              : 'Tap to add a status update'}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setComposerType('text');
              setMediaDataUrl('');
              setComposerOpen(true);
            }}
            aria-label="New text status"
            title="Text status"
            className="p-2 rounded-full dc-text-dark hover:bg-black/5 dark:hover:bg-white/10 transition"
          >
            <Type className="w-4 h-4" />
          </button>
          <label
            aria-label="New photo status"
            title="Photo status"
            className="p-2 rounded-full dc-text-dark hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
          >
            <ImageIcon className="w-4 h-4" />
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleMediaPick(e, 'image')}
            />
          </label>
          <label
            aria-label="New video status"
            title="Video status"
            className="p-2 rounded-full dc-text-dark hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
          >
            <Video className="w-4 h-4" />
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => handleMediaPick(e, 'video')}
            />
          </label>
        </div>
      </div>

      {error && (
        <div role="alert" className="mx-4 mt-3 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-xl px-3 py-2">
          {error}
        </div>
      )}

      {/* Friends' Status Updates */}
      <div className="px-4 pt-3.5 pb-1">
        <p className="text-[11px] font-bold text-[#54656f] dark:text-[#8696a0] uppercase tracking-wider">
          Recent updates ({friends.filter((f) => !f.blocked).length} friends)
        </p>
      </div>

      {friendGroups.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div className="w-16 h-16 rounded-2xl dc-bg-soft dc-text-primary flex items-center justify-center mb-4">
            <Eye className="w-7 h-7" />
          </div>
          <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef]">
            No status updates yet
          </p>
          <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-1 max-w-xs">
            Status updates are visible only to accepted friends and auto-delete after 24 hours.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#e9edef]/70 dark:divide-[#222d34]/70">
          {friendGroups.map((group) => {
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

      {/* Create Status Modal */}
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
            <span className="text-xs font-medium bg-black/25 px-3 py-1 rounded-full">
              Friends only · 24h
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
                maxLength={280}
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                placeholder="Type a status…"
                className="w-full max-w-lg bg-transparent text-white placeholder-white/60 text-2xl sm:text-3xl font-semibold text-center resize-none focus:outline-none"
                rows={4}
              />
            ) : composerType === 'image' ? (
              <div className="flex flex-col items-center gap-4 w-full max-w-md">
                <img
                  src={mediaDataUrl}
                  alt="Status preview"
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

            <button
              type="submit"
              disabled={posting}
              className="mt-8 inline-flex items-center gap-2 px-6 py-3 rounded-full dc-bg-primary text-white font-semibold text-sm shadow-xl disabled:opacity-60 transition active:scale-95"
            >
              <Send className="w-4 h-4" />
              {posting ? 'Posting…' : 'Post Status'}
            </button>
          </form>
        </div>
      )}

      {/* Fullscreen Status Viewer */}
      {viewing && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex flex-col justify-between"
          style={{
            backgroundColor: viewing.type === 'text' ? resolveBgColor(viewing.bgColor) : '#000',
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
                  <p className="text-[11px] text-white/75">{formatTime(viewing.createdAt)}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {viewing.ownerUid === me.uid && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteStatus(viewing.id);
                      setViewing(null);
                    }}
                    aria-label="Delete status"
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
                alt={viewing.caption || 'Status'}
                className="max-h-[70vh] rounded-xl object-contain"
              />
            ) : (
              <video
                src={viewing.content}
                controls
                autoPlay
                className="max-h-[70vh] rounded-xl"
              />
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
                  placeholder="Reply to status…"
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
