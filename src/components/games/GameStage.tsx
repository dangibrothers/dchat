import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Mic, MicOff, Send, Share2, X } from 'lucide-react';
import type { GameDef } from '../../data/gamesCatalog';
import type { ChatThread } from '../../types';
import { LudoGame } from './LudoGame';
import { KaataZeroGame } from './KaataZeroGame';
import { SnakeLadderGame } from './SnakeLadderGame';
import { CallbreakGame } from './CallbreakGame';
import { MinusGame } from './MinusGame';
import { ChessGame } from './ChessGame';
import { QuickGameRenderer } from './QuickGames';

const REACTION_EMOJIS = ['😂', '🔥', '👏', '😮', '😍', '💀', '🎉', '😡'];

interface FloatingReaction {
  id: number;
  emoji: string;
  leftPct: number;
}

interface GameStageProps {
  game: GameDef;
  threads: ChatThread[];
  onInviteToThread: (thread: ChatThread, game: GameDef) => void;
  onShareToRoom?: (game: GameDef) => void;
  onBack: () => void;
  onCloseAll: () => void;
}

export const GameStage: React.FC<GameStageProps> = ({
  game,
  threads,
  onInviteToThread,
  onShareToRoom,
  onBack,
  onCloseAll,
}) => {
  const [micOn, setMicOn] = useState(false);
  const [micError, setMicError] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [sentNotice, setSentNotice] = useState('');
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const nextIdRef = useRef(1);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  const toggleMic = async () => {
    setMicError('');
    if (micOn) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setMicOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setMicOn(true);
    } catch {
      setMicError('Allow microphone access to use voice.');
    }
  };

  const triggerReaction = (emoji: string) => {
    const id = nextIdRef.current++;
    const leftPct = 15 + Math.random() * 70;
    setReactions((prev) => [...prev.slice(-14), { id, emoji, leftPct }]);
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 1500);
  };

  const renderGame = () => {
    switch (game.engine) {
      case 'ludo': return <LudoGame variant={game.variant} />;
      case 'kaata-zero': return <KaataZeroGame variant={game.variant} />;
      case 'snake-ladder': return <SnakeLadderGame variant={game.variant} />;
      case 'callbreak': return <CallbreakGame />;
      case 'minus': return <MinusGame />;
      case 'chess': return <ChessGame variant={game.variant} />;
      default: return <QuickGameRenderer game={game} />;
    }
  };

  return (
    <div className="fixed inset-0 z-[65] bg-[#0b141a] text-white flex flex-col overflow-hidden">
      {/* Top In-Game Bar */}
      <header className="px-3 py-2.5 pt-safe bg-black/40 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to games"
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-lg shrink-0">{game.emoji}</span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold leading-tight truncate">{game.name}</h2>
            <p className="text-[10px] text-white/65 truncate">{game.players}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleMic}
            aria-label={micOn ? 'Mute mic' : 'Turn on mic'}
            title={micOn ? 'Mic On' : 'Mic Off'}
            className={`p-2 rounded-full transition active:scale-90 ${
              micOn ? 'bg-emerald-500 text-white animate-pulse shadow-lg' : 'bg-white/10 text-white/85'
            }`}
          >
            {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full dc-bg-primary text-white text-xs font-bold shadow active:scale-95 transition"
          >
            <Share2 className="w-3.5 h-3.5" />
            Invite
          </button>

          <button
            type="button"
            onClick={onCloseAll}
            aria-label="Close game"
            className="p-2 rounded-full bg-white/10 hover:bg-white/20"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {(micError || sentNotice) && (
        <div className="px-4 py-1.5 bg-white/10 text-center text-[11px] font-semibold text-amber-200 shrink-0">
          {micError || sentNotice}
        </div>
      )}

      {/* Main Game Area */}
      <div className="flex-1 overflow-y-auto flex items-center justify-center py-3 relative">
        {renderGame()}

        {/* Floating Emoji Reaction Burst */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
          {reactions.map((r) => (
            <span
              key={r.id}
              style={{ left: `${r.leftPct}%` }}
              className="dc-float-reaction absolute bottom-2 text-3xl select-none"
            >
              {r.emoji}
            </span>
          ))}
        </div>
      </div>

      {/* Bottom Floating Reaction Emoji Bar */}
      <div className="px-3 py-2.5 pb-safe bg-black/45 backdrop-blur-md border-t border-white/10 flex items-center justify-between gap-1 overflow-x-auto no-scrollbar shrink-0">
        {REACTION_EMOJIS.map((em) => (
          <button
            key={em}
            type="button"
            onClick={() => triggerReaction(em)}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/25 text-xl flex items-center justify-center shrink-0 transition active:scale-125"
          >
            {em}
          </button>
        ))}
      </div>

      {/* In-Game Invite Sheet */}
      {inviteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setInviteOpen(false)}
          className="fixed inset-0 z-[75] bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#111b21] border border-white/15 rounded-t-3xl sm:rounded-3xl p-5 pb-safe space-y-3 animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Invite to {game.name}</h3>
              <button type="button" onClick={() => setInviteOpen(false)} className="p-1.5 rounded-full bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>

            {onShareToRoom && (
              <button
                type="button"
                onClick={() => {
                  onShareToRoom(game);
                  setInviteOpen(false);
                  setSentNotice(`Invite posted in Chatroom for ${game.name}!`);
                  window.setTimeout(() => setSentNotice(''), 2500);
                }}
                className="w-full py-2.5 px-3 rounded-xl dc-bg-primary text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <Send className="w-3.5 h-3.5" />
                Post Invite in Current Chatroom
              </button>
            )}

            <div className="max-h-56 overflow-y-auto space-y-1.5">
              {threads.filter((t) => !t.hidden).length === 0 ? (
                <p className="text-xs text-white/60 text-center py-4">
                  Add friends first to send game invites in chat.
                </p>
              ) : (
                threads
                  .filter((t) => !t.hidden)
                  .map((t) => (
                    <button
                      key={t.chatId}
                      type="button"
                      onClick={() => {
                        onInviteToThread(t, game);
                        setInviteOpen(false);
                        setSentNotice(`Invited ${t.name} to play ${game.name}!`);
                        window.setTimeout(() => setSentNotice(''), 2500);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-between text-xs font-semibold"
                    >
                      <span className="truncate">{t.name}</span>
                      <span className="px-2.5 py-1 rounded-full dc-bg-primary text-white text-[10px]">Send</span>
                    </button>
                  ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
