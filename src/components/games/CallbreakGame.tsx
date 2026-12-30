import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';

type Suit = '♠' | '♥' | '♦' | '♣';
interface Card {
  suit: Suit;
  rank: number; // 2..14 (14 = A)
  id: string;
}

const SUITS: Suit[] = ['♠', '♥', '♦', '♣'];
const RANK_LABEL = (r: number) =>
  r === 14 ? 'A' : r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : String(r);
const NAMES = ['You', 'Ravi (Bot)', 'Maya (Bot)', 'Kabir (Bot)'];

function makeDeck(): Card[] {
  const d: Card[] = [];
  for (const suit of SUITS) {
    for (let rank = 2; rank <= 14; rank++) {
      d.push({ suit, rank, id: `${suit}${rank}` });
    }
  }
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

function sortHand(hand: Card[]): Card[] {
  return [...hand].sort((a, b) => {
    const sa = SUITS.indexOf(a.suit);
    const sb = SUITS.indexOf(b.suit);
    return sa !== sb ? sa - sb : b.rank - a.rank;
  });
}

function estimateBid(hand: Card[]): number {
  let pts = 0;
  for (const c of hand) {
    if (c.suit === '♠' && c.rank >= 10) pts += 1;
    else if (c.rank === 14) pts += 0.9;
    else if (c.rank === 13) pts += 0.55;
    else if (c.suit === '♠') pts += 0.35;
  }
  return Math.max(1, Math.min(8, Math.round(pts)));
}

function pickLegalCards(hand: Card[], trick: { card: Card; player: number }[]): Card[] {
  if (trick.length === 0) return hand;
  const leadSuit = trick[0].card.suit;
  const follow = hand.filter((c) => c.suit === leadSuit);
  if (follow.length > 0) return follow;
  const spades = hand.filter((c) => c.suit === '♠');
  return spades.length > 0 ? spades : hand;
}

function trickWinner(trick: { card: Card; player: number }[]): number {
  const leadSuit = trick[0].card.suit;
  let win = trick[0];
  for (const entry of trick.slice(1)) {
    const c = entry.card;
    const w = win.card;
    if (c.suit === '♠' && w.suit !== '♠') win = entry;
    else if (c.suit === w.suit && c.rank > w.rank) win = entry;
    else if (c.suit === leadSuit && w.suit !== '♠' && w.suit !== leadSuit) win = entry;
  }
  return win.player;
}

export const CallbreakGame: React.FC = () => {
  const [phase, setPhase] = useState<'bid' | 'play' | 'round-end'>('bid');
  const [hands, setHands] = useState<Card[][]>([[], [], [], []]);
  const [bids, setBids] = useState<number[]>([2, 2, 2, 2]);
  const [won, setWon] = useState<number[]>([0, 0, 0, 0]);
  const [totals, setTotals] = useState<number[]>([0, 0, 0, 0]);
  const [round, setRound] = useState(1);
  const [turn, setTurn] = useState(0);
  const [trick, setTrick] = useState<{ card: Card; player: number }[]>([]);
  const [msg, setMsg] = useState('Place your bid (Spades ♠ is Trump!)');

  const dealRound = (nextRound: number) => {
    const deck = makeDeck();
    const h = [0, 1, 2, 3].map((i) => sortHand(deck.slice(i * 13, (i + 1) * 13)));
    setHands(h);
    setBids([2, estimateBid(h[1]), estimateBid(h[2]), estimateBid(h[3])]);
    setWon([0, 0, 0, 0]);
    setTrick([]);
    setTurn(0);
    setRound(nextRound);
    setPhase('bid');
    setMsg(`Round ${nextRound}/5 — Choose your bid (Spades ♠ trump)`);
  };

  useEffect(() => {
    dealRound(1);
  }, []);

  const playCard = (playerIdx: number, card: Card) => {
    const nextHands = hands.map((h, i) => (i === playerIdx ? h.filter((c) => c.id !== card.id) : h));
    const nextTrick = [...trick, { card, player: playerIdx }];
    setHands(nextHands);
    setTrick(nextTrick);

    if (nextTrick.length === 4) {
      const winner = trickWinner(nextTrick);
      const nextWon = won.map((w, i) => (i === winner ? w + 1 : w));
      setWon(nextWon);
      setMsg(`${NAMES[winner]} wins trick!`);
      window.setTimeout(() => {
        setTrick([]);
        if (nextHands[0].length === 0) {
          setTotals((prev) =>
            prev.map((t, i) =>
              Number((t + (nextWon[i] >= bids[i] ? bids[i] + (nextWon[i] - bids[i]) * 0.1 : -bids[i])).toFixed(1))
            )
          );
          setPhase('round-end');
          setMsg(`Round ${round} complete!`);
        } else {
          setTurn(winner);
          setMsg(`${NAMES[winner]} leads next trick`);
        }
      }, 900);
    } else {
      setTurn((playerIdx + 1) % 4);
    }
  };

  // Bot turn
  useEffect(() => {
    if (phase !== 'play' || turn === 0 || trick.length >= 4) return;
    const t = window.setTimeout(() => {
      const legal = pickLegalCards(hands[turn], trick);
      if (legal.length === 0) return;
      const chosen = [...legal].sort((a, b) => b.rank - a.rank)[0];
      playCard(turn, chosen);
    }, 520);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, turn, trick.length]);

  const legalMyCards = phase === 'play' && turn === 0 && trick.length < 4
    ? new Set(pickLegalCards(hands[0], trick).map((c) => c.id))
    : new Set<string>();

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-lg mx-auto px-3 py-2 text-white">
      {/* Score Strip */}
      <div className="grid grid-cols-4 gap-1.5 w-full text-center text-[10px]">
        {NAMES.map((n, i) => (
          <div
            key={n}
            className={`p-2 rounded-xl border ${
              turn === i && phase === 'play'
                ? 'bg-emerald-500/25 border-emerald-400'
                : 'bg-white/10 border-white/10'
            }`}
          >
            <p className="font-bold truncate">{n.split(' ')[0]}</p>
            <p className="text-white/80">
              {won[i]}/{bids[i]} · <b>{totals[i]}</b>
            </p>
          </div>
        ))}
      </div>

      <p className="text-xs font-semibold text-amber-200 text-center">{msg}</p>

      {phase === 'bid' && (
        <div className="w-full p-4 rounded-2xl bg-white/10 border border-white/15 space-y-3 text-center">
          <p className="text-xs font-bold">Select Your Call (Tricks to Win)</p>
          <div className="grid grid-cols-4 gap-2">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => {
                  setBids((prev) => [b, prev[1], prev[2], prev[3]]);
                  setPhase('play');
                  setMsg('Your turn — lead any card!');
                }}
                className="py-2 rounded-xl dc-bg-primary text-white font-black text-sm shadow active:scale-95 transition"
              >
                {b}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Table Trick Area */}
      {phase !== 'bid' && (
        <div className="w-full min-h-[108px] rounded-3xl bg-[#0d3b2e] border-2 border-emerald-500/30 shadow-inner p-3 flex items-center justify-center gap-2.5 flex-wrap">
          {trick.length === 0 ? (
            <span className="text-xs text-white/50 font-medium">Round {round} · ♠ Spades Trump</span>
          ) : (
            trick.map((entry) => {
              const red = entry.card.suit === '♥' || entry.card.suit === '♦';
              return (
                <div key={entry.card.id} className="flex flex-col items-center gap-1">
                  <div className="w-12 h-16 rounded-xl bg-white shadow-lg flex flex-col items-center justify-center font-black">
                    <span className={`text-sm leading-none ${red ? 'text-red-600' : 'text-slate-900'}`}>
                      {RANK_LABEL(entry.card.rank)}
                    </span>
                    <span className={`text-base leading-none ${red ? 'text-red-600' : 'text-slate-900'}`}>
                      {entry.card.suit}
                    </span>
                  </div>
                  <span className="text-[9px] text-white/80 font-semibold">
                    {NAMES[entry.player].split(' ')[0]}
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* My Hand */}
      {phase !== 'round-end' && (
        <div className="w-full">
          <p className="text-[10px] text-white/60 font-semibold mb-1.5 text-center">
            Your Hand ({hands[0].length} cards)
          </p>
          <div className="flex flex-wrap justify-center gap-1.5">
            {hands[0].map((c) => {
              const red = c.suit === '♥' || c.suit === '♦';
              const playable = legalMyCards.has(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={!playable}
                  onClick={() => playable && playCard(0, c)}
                  className={`w-10 h-14 sm:w-11 sm:h-16 rounded-xl bg-white shadow-md flex flex-col items-center justify-center font-black transition ${
                    playable
                      ? 'hover:-translate-y-1 active:scale-90 ring-2 ring-emerald-400 cursor-pointer'
                      : phase === 'bid'
                        ? 'opacity-95'
                        : 'opacity-40'
                  }`}
                >
                  <span className={`text-xs leading-none ${red ? 'text-red-600' : 'text-slate-900'}`}>
                    {RANK_LABEL(c.rank)}
                  </span>
                  <span className={`text-sm leading-none ${red ? 'text-red-600' : 'text-slate-900'}`}>
                    {c.suit}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {phase === 'round-end' && (
        <button
          type="button"
          onClick={() => {
            if (round >= 5) {
              setTotals([0, 0, 0, 0]);
              dealRound(1);
            } else {
              dealRound(round + 1);
            }
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full dc-bg-primary text-white text-xs font-bold shadow-lg active:scale-95 transition"
        >
          <RotateCcw className="w-4 h-4" />
          {round >= 5 ? 'New 5-Round Match' : `Play Round ${round + 1}`}
        </button>
      )}
    </div>
  );
};
