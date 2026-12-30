import React, { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Gamepad2,
  Mic,
  MicOff,
  Plus,
  Send,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { db } from '../firebase';
import { GAMES_CATALOG, type GameDef } from '../data/gamesCatalog';
import { sendFriendRequest } from '../services/relayService';
import type { Contact, UserProfile } from '../types';
import { formatTime } from '../utils/format';
import { Avatar } from './Avatar';

interface ChatRoom {
  id: string;
  name: string;
  emoji: string;
  description?: string;
  createdBy: string;
  createdByName: string;
  createdAt: number;
}

interface RoomMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderUsername: string;
  senderPhoto?: string;
  text: string;
  gameId?: string;
  gameName?: string;
  reaction?: string;
  createdAt: number;
}

const DEFAULT_ROOMS: Omit<ChatRoom, 'createdBy' | 'createdByName' | 'createdAt'>[] = [
  { id: 'general-hangout', name: 'General Hangout', emoji: '🌍', description: 'Meet new people & make friends' },
  { id: 'gaming-lounge', name: 'Gaming Lounge', emoji: '🎮', description: 'Find Ludo, Chess & Callbreak partners' },
  { id: 'ludo-and-cards', name: 'Ludo & Cards', emoji: '🎲', description: 'Ludo, Snake & Ladder, Callbreak & Minus' },
  { id: 'music-chill', name: 'Music & Chill', emoji: '🎧', description: 'Relax, chat & share good vibes' },
];

const REACTION_EMOJIS = ['😂', '🔥', '👏', '❤️', '😮', '🎉'];

interface ChatroomsModalProps {
  me: UserProfile;
  friends: Contact[];
  onPlayGame: (game: GameDef, roomId?: string) => void;
  onClose: () => void;
}

export const ChatroomsModal: React.FC<ChatroomsModalProps> = ({
  me,
  friends,
  onPlayGame,
  onClose,
}) => {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [text, setText] = useState('');
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomEmoji, setNewRoomEmoji] = useState('💬');
  const [newRoomDesc, setNewRoomDesc] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [micOn, setMicOn] = useState(false);
  const [gamePickerOpen, setGamePickerOpen] = useState(false);
  const [floatingEmojis, setFloatingEmojis] = useState<{ id: number; emoji: string; left: number }[]>([]);
  const micStreamRef = useRef<MediaStream | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const nextReactId = useRef(1);

  const friendIds = new Set(friends.map((f) => f.uid));

  useEffect(() => {
    const q = query(collection(db, 'chatRooms'), orderBy('createdAt', 'desc'), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => setRooms(snap.docs.map((d) => ({ ...(d.data() as ChatRoom), id: d.id }))),
      () => setRooms([])
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!activeRoom) {
      setMessages([]);
      return;
    }
    const q = query(
      collection(db, 'chatRooms', activeRoom.id, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(120)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as Omit<RoomMessage, 'id'>), id: d.id }));
        setMessages(list);
      },
      () => setError('Could not load messages in this room.')
    );
    return () => unsub();
  }, [activeRoom]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    return () => {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 2500);
  };

  const ensureAndOpenRoom = async (preset: Omit<ChatRoom, 'createdBy' | 'createdByName' | 'createdAt'>) => {
    setError('');
    const cached = rooms.find((r) => r.id === preset.id);
    if (cached) {
      setActiveRoom(cached);
      return;
    }
    const ref = doc(db, 'chatRooms', preset.id);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        setActiveRoom({ ...(snap.data() as ChatRoom), id: snap.id });
        return;
      }
      const room: ChatRoom = {
        ...preset,
        description: preset.description || '',
        createdBy: me.uid,
        createdByName: me.displayName,
        createdAt: Date.now(),
      };
      await setDoc(ref, room);
      setActiveRoom(room);
    } catch {
      const fallbackSnap = await getDoc(ref).catch(() => null);
      if (fallbackSnap?.exists()) {
        setActiveRoom({ ...(fallbackSnap.data() as ChatRoom), id: fallbackSnap.id });
      } else {
        setError('Could not open room right now. Please try again.');
      }
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = newRoomName.trim().slice(0, 40);
    if (cleanName.length < 2) {
      setError('Room name must be at least 2 characters.');
      return;
    }
    const base = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'room';
    const slug = `${base}-${Date.now().toString(36)}`.replace(/[^a-z0-9-]/g, '');
    const room: ChatRoom = {
      id: slug,
      name: cleanName,
      emoji: newRoomEmoji.trim() || '💬',
      description: newRoomDesc.trim().slice(0, 120),
      createdBy: me.uid,
      createdByName: me.displayName,
      createdAt: Date.now(),
    };
    try {
      await setDoc(doc(db, 'chatRooms', room.id), room);
      setCreatingOpen(false);
      setNewRoomName('');
      setNewRoomDesc('');
      setActiveRoom(room);
    } catch {
      setError('Could not create room right now. Please try again.');
    }
  };

  const sendRoomMessage = async (payload: { text: string; gameId?: string; gameName?: string; reaction?: string }) => {
    if (!activeRoom) return;
    setError('');
    const safePhoto =
      me.photoURL && me.photoURL.startsWith('https://') && me.photoURL.length <= 2048
        ? me.photoURL
        : '';
    try {
      await addDoc(collection(db, 'chatRooms', activeRoom.id, 'messages'), {
        senderUid: me.uid,
        senderName: me.displayName,
        senderUsername: me.username,
        senderPhoto: safePhoto,
        text: payload.text.slice(0, 500),
        gameId: payload.gameId || '',
        gameName: payload.gameName || '',
        reaction: payload.reaction || '',
        createdAt: Date.now(),
      });
    } catch {
      setError('Could not send message right now.');
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setText('');
    await sendRoomMessage({ text: trimmed });
  };

  const handleSendReaction = async (emoji: string) => {
    const id = nextReactId.current++;
    setFloatingEmojis((prev) => [...prev.slice(-10), { id, emoji, left: 15 + Math.random() * 70 }]);
    window.setTimeout(() => setFloatingEmojis((prev) => prev.filter((r) => r.id !== id)), 1400);
    await sendRoomMessage({ text: emoji, reaction: emoji });
  };

  const handleAddFriend = async (msg: RoomMessage) => {
    if (msg.senderUid === me.uid) return;
    if (friendIds.has(msg.senderUid)) {
      flash(`Already friends with @${msg.senderUsername}`);
      return;
    }
    try {
      await sendFriendRequest(me, {
        uid: msg.senderUid,
        username: msg.senderUsername,
        displayName: msg.senderName,
        photoURL: msg.senderPhoto || '',
      });
      flash(`Friend request sent to @${msg.senderUsername}!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send request.');
    }
  };

  const toggleMic = async () => {
    setError('');
    if (micOn) {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      setMicOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      setMicOn(true);
      flash('Mic active');
    } catch {
      setError('Allow microphone permission to turn on mic.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[55] bg-[#f0f2f5] dark:bg-[#0b141a] flex flex-col overflow-hidden animate-fade-up"
    >
      {/* Header */}
      <header className="px-3.5 py-3 pt-safe dc-bg-gradient text-white flex items-center justify-between gap-2 shrink-0 shadow-md">
        <div className="flex items-center gap-2.5 min-w-0">
          {activeRoom ? (
            <button
              type="button"
              onClick={() => setActiveRoom(null)}
              className="p-1.5 rounded-full hover:bg-white/15 shrink-0"
              aria-label="Back to rooms"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <span className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-base font-extrabold leading-tight truncate">
              {activeRoom ? `${activeRoom.emoji} ${activeRoom.name}` : 'Chatrooms'}
            </h2>
            <p className="text-[11px] text-white/85 truncate">
              {activeRoom ? 'Meet people · Add friends · Play games' : 'Join rooms & make new friends'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeRoom && (
            <>
              <button
                type="button"
                onClick={toggleMic}
                aria-label="Toggle mic"
                className={`p-2 rounded-full transition ${
                  micOn ? 'bg-emerald-400 text-[#0b141a] animate-pulse' : 'hover:bg-white/15'
                }`}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setGamePickerOpen(true)}
                aria-label="Invite to game"
                className="p-2 rounded-full hover:bg-white/15"
              >
                <Gamepad2 className="w-4 h-4" />
              </button>
            </>
          )}
          {!activeRoom && (
            <button
              type="button"
              onClick={() => setCreatingOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chatrooms"
            className="p-2 rounded-full hover:bg-white/15"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {(notice || error) && (
        <div
          className={`px-4 py-2 text-xs font-semibold text-center shrink-0 ${
            error
              ? 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400'
              : 'dc-bg-soft dc-text-dark'
          }`}
        >
          {error || notice}
        </div>
      )}

      {/* Rooms Directory */}
      {!activeRoom ? (
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4 pb-safe">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {DEFAULT_ROOMS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => ensureAndOpenRoom(r)}
                className="p-4 rounded-2xl bg-white dark:bg-[#1a252c] border border-[#e9edef] dark:border-[#24323a] shadow-sm flex items-center gap-3 text-left dc-card-hover active:scale-[0.99] transition"
              >
                <span className="w-12 h-12 rounded-2xl dc-bg-soft text-2xl flex items-center justify-center shrink-0">
                  {r.emoji}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-sm text-[#111b21] dark:text-[#e9edef] truncate">
                    {r.name}
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696a0] truncate">
                    {r.description}
                  </p>
                </div>
              </button>
            ))}
          </div>

          {rooms.filter((r) => !DEFAULT_ROOMS.some((d) => d.id === r.id)).length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#54656f] dark:text-[#8696a0] px-1">
                Community Rooms
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {rooms
                  .filter((r) => !DEFAULT_ROOMS.some((d) => d.id === r.id))
                  .map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setActiveRoom(r)}
                      className="p-3.5 rounded-2xl bg-white dark:bg-[#1a252c] border border-[#e9edef] dark:border-[#24323a] flex items-center gap-3 text-left dc-card-hover"
                    >
                      <span className="w-10 h-10 rounded-xl dc-bg-soft text-xl flex items-center justify-center shrink-0">
                        {r.emoji}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#111b21] dark:text-[#e9edef] truncate">
                          {r.name}
                        </p>
                        <p className="text-[11px] text-[#667781] dark:text-[#8696a0] truncate">
                          {r.description || `By ${r.createdByName}`}
                        </p>
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Active Room Live Chat */
        <div className="flex-1 flex flex-col overflow-hidden relative">
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 chat-wallpaper-light dark:chat-wallpaper-dark">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <span className="text-4xl mb-2">{activeRoom.emoji}</span>
                <p className="text-sm font-bold text-[#111b21] dark:text-[#e9edef]">
                  Say hi in {activeRoom.name}!
                </p>
                <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-1">
                  Tap + Add on anyone&apos;s message to become friends.
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const isMe = m.senderUid === me.uid;
                const isFriend = friendIds.has(m.senderUid);
                const gameObj = m.gameId ? GAMES_CATALOG.find((g) => g.id === m.gameId) : undefined;
                return (
                  <div key={m.id} className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}>
                    {!isMe && <Avatar src={m.senderPhoto} name={m.senderName} size="xs" />}
                    <div
                      className={`max-w-[80%] rounded-2xl px-3 py-2 shadow-sm text-sm animate-msg-pop ${
                        isMe
                          ? 'dc-bubble-out text-[#111b21] dark:text-[#e9edef] rounded-br-sm'
                          : 'bg-white dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] rounded-bl-sm'
                      }`}
                    >
                      {!isMe && (
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span className="text-[11px] font-bold dc-text-dark truncate">
                            {m.senderName}{' '}
                            <span className="font-normal opacity-70">@{m.senderUsername}</span>
                          </span>
                          {!isFriend && (
                            <button
                              type="button"
                              onClick={() => handleAddFriend(m)}
                              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full dc-bg-primary text-white text-[9px] font-bold shrink-0"
                            >
                              <UserPlus className="w-2.5 h-2.5" />
                              Add
                            </button>
                          )}
                        </div>
                      )}

                      {gameObj ? (
                        <div className="p-2 rounded-xl bg-black/5 dark:bg-white/10 flex items-center gap-2.5 my-0.5">
                          <span className="text-2xl">{gameObj.emoji}</span>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold truncate">{gameObj.name}</p>
                            <p className="text-[10px] opacity-75">Game invite</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onPlayGame(gameObj, activeRoom.id)}
                            className="px-2.5 py-1 rounded-full dc-bg-primary text-white text-[10px] font-bold shrink-0"
                          >
                            Play
                          </button>
                        </div>
                      ) : (
                        <p className={m.reaction ? 'text-2xl leading-none py-0.5' : 'break-words whitespace-pre-wrap'}>
                          {m.text}
                        </p>
                      )}
                      <p className="text-[9px] text-[#667781] dark:text-[#8696a0] text-right mt-0.5">
                        {formatTime(m.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Floating reaction burst */}
          <div className="pointer-events-none absolute inset-x-0 bottom-24 h-44 overflow-hidden">
            {floatingEmojis.map((f) => (
              <span
                key={f.id}
                style={{ left: `${f.left}%` }}
                className="dc-float-reaction absolute bottom-0 text-3xl"
              >
                {f.emoji}
              </span>
            ))}
          </div>

          {/* Quick Reactions Bar */}
          <div className="px-3 py-1.5 bg-white/90 dark:bg-[#111b21]/90 border-t border-[#e9edef] dark:border-[#222d34] flex items-center justify-between gap-1 shrink-0">
            {REACTION_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => handleSendReaction(em)}
                className="w-9 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-lg transition active:scale-125"
              >
                {em}
              </button>
            ))}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={handleSendText}
            className="px-3 py-2 pb-safe bg-[#f0f2f5] dark:bg-[#202c33] flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              maxLength={500}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Message everyone in room…"
              className="flex-1 px-4 py-2.5 rounded-full bg-white dark:bg-[#2a3942] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!text.trim()}
              aria-label="Send message"
              className="w-10 h-10 rounded-full dc-bg-primary text-white flex items-center justify-center shrink-0 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Create Room Modal */}
      {creatingOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setCreatingOpen(false)}
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateRoom}
            className="w-full max-w-sm bg-white dark:bg-[#111b21] rounded-3xl p-5 space-y-3 shadow-2xl border border-[#e9edef] dark:border-[#222d34]"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[#111b21] dark:text-[#e9edef]">Create Chatroom</h3>
              <button type="button" onClick={() => setCreatingOpen(false)} className="p-1 text-[#8696a0]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={4}
                value={newRoomEmoji}
                onChange={(e) => setNewRoomEmoji(e.target.value)}
                className="w-14 px-2 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-center text-xl focus:outline-none"
              />
              <input
                type="text"
                required
                maxLength={40}
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder="Room name"
                className="flex-1 px-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none"
              />
            </div>
            <input
              type="text"
              maxLength={120}
              value={newRoomDesc}
              onChange={(e) => setNewRoomDesc(e.target.value)}
              placeholder="Short topic (optional)"
              className="w-full px-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl dc-bg-primary text-white text-sm font-bold"
            >
              Create & Join
            </button>
          </form>
        </div>
      )}

      {/* Share Game Invite into Room */}
      {gamePickerOpen && activeRoom && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setGamePickerOpen(false)}
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#111b21] rounded-t-3xl sm:rounded-3xl p-5 pb-safe space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[#111b21] dark:text-[#e9edef]">Invite Room to Play</h3>
              <button type="button" onClick={() => setGamePickerOpen(false)} className="p-1 text-[#8696a0]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {GAMES_CATALOG.slice(0, 6).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={async () => {
                    setGamePickerOpen(false);
                    await sendRoomMessage({
                      text: `Join me to play ${g.name}!`,
                      gameId: g.id,
                      gameName: g.name,
                    });
                    onPlayGame(g, activeRoom.id);
                  }}
                  style={{ background: g.gradient }}
                  className="p-3 rounded-2xl text-white text-left font-bold text-xs flex items-center gap-2 shadow active:scale-95 transition"
                >
                  <span className="text-xl">{g.emoji}</span>
                  <span className="truncate">{g.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
