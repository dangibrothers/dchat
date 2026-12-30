import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';

type Suit = '♠' | '♥' | '♦' | '♣';
interface Card {
  suit: Suit;
  rank: number; // 1..13 (A=1, J/Q/K=11/12/13)
  id: string;
}

const SUITS: Suit[] = ['♠', '♥', '♦', '♣'];
const cardPts = (c: Card) => (c.rank > 10 ? 10 : c.rank);
const rankText = (r: number) =>
  r === 1 ? 'A' : r === 11 ? 'J' : r === 12 ? 'Q' : r === 13 ? 'K' : String(r);
const handSum = (hand: Card[]) => hand.reduce((s, c) => s + cardPts(c), 0);
const BOT_NAMES = ['Aarav', 'Neha', 'Vikram'];

function freshDeck(): Card[] {
  const d: Card[] = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= 13; rank++) d.push({ suit, rank, id: `${suit}${rank}_${Math.random().toString(36).slice(2, 6)}` });
  }
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

export const MinusGame: React.FC = () => {
  const initState = () => {
    const deck = freshDeck();
    return {
      deck: deck.slice(21),
      hands: [deck.slice(0, 5), deck.slice(5, 10), deck.slice(10, 15), deck.slice(15, 20)],
      discard: deck[20],
    };
  };

  const [state, setState] = useState(initState);
  const [selected, setSelected] = useState<string[]>([]);
  const [totals, setTotals] = useState([0, 0, 0, 0]);
  const [roundOver, setRoundOver] = useState(false);
  const [msg, setMsg] = useState('Drop highest card(s) & draw low cards. Call SHOW when your sum is lowest!');

  const mySum = handSum(state.hands[0]);

  const toggleCard = (card: Card) => {
    if (roundOver) return;
    setSelected((prev) => {
      if (prev.includes(card.id)) return prev.filter((id) => id !== card.id);
      if (prev.length === 0) return [card.id];
      const first = state.hands[0].find((c) => c.id === prev[0]);
      if (first && first.rank === card.rank) return [...prev, card.id];
      return [card.id];
    });
  };

  const doTurn = (drawSource: 'deck' | 'discard') => {
    if (roundOver || selected.length === 0) {
      setMsg('Select 1 card (or matching pair) to drop first!');
      return;
    }
    const deck = [...state.deck];
    const dropped = state.hands[0].filter((c) => selected.includes(c.id));
    let newHand = state.hands[0].filter((c) => !selected.includes(c.id));
    let nextDiscard = state.discard;

    const drawn = drawSource === 'discard' ? state.discard : deck.pop();
    if (!drawn) {
      callShow();
      return;
    }
    newHand.push(drawn);
    nextDiscard = dropped[dropped.length - 1];

    // Quick smart bot turns (drop highest single card, draw from deck)
    const nextHands = [newHand, ...state.hands.slice(1).map((h) => {
      const sorted = [...h].sort((a, b) => cardPts(b) - cardPts(a));
      const drop = sorted.shift()!;
      const pick = deck.length > 0 && cardPts(nextDiscard) > 4 ? deck.pop()! : nextDiscard;
      nextDiscard = drop;
      return [...sorted, pick];
    })];

    setSelected([]);
    setState({ deck, hands: nextHands, discard: nextDiscard });
    setMsg(`Dropped ${dropped.map((c) => rankText(c.rank)).join('+')} · Your sum: ${handSum(newHand)}`);
  };

  const callShow = () => {
    const sums = state.hands.map(handSum);
    const min = Math.min(...sums);
    const myWon = sums[0] === min;
    setTotals((prev) => prev.map((t, i) => t + (i === 0 && myWon ? 0 : sums[i])));
    setRoundOver(true);
    setSelected([]);
    setMsg(
      myWon
        ? `🎉 MINUS WIN! Lowest sum (${sums[0]})! Bots: ${sums.slice(1).join(', ')}`
        : `Oops! Someone had lower (${min}). Your sum: ${sums[0]}`
    );
  };

  const nextRound = () => {
    setState(initState());
    setSelected([]);
    setRoundOver(false);
    setMsg('Drop matching/high cards and call SHOW when low!');
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-md mx-auto px-3 py-2 text-white">
      <div className="grid grid-cols-4 gap-1.5 w-full text-center text-[10px]">
        {['You', ...BOT_NAMES].map((n, i) => (
          <div key={n} className={`p-2 rounded-xl border ${i === 0 ? 'bg-rose-500/25 border-rose-400' : 'bg-white/10 border-white/10'}`}>
            <p className="font-bold truncate">{n}</p>
            <p className="text-white/80">Total: <b>{totals[i]}</b></p>
            {roundOver && <p className="text-amber-300 font-bold">Sum: {handSum(state.hands[i])}</p>}
          </div>
        ))}
      </div>

      <p className="text-xs font-semibold text-amber-200 text-center min-h-[30px]">{msg}</p>

      {/* Deck & Discard */}
      <div className="flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={() => doTurn('deck')}
          disabled={roundOver}
          className="w-20 h-28 rounded-2xl bg-gradient-to-br from-rose-600 to-rose-900 border-2 border-white/30 shadow-xl flex flex-col items-center justify-center text-xs font-black active:scale-95 transition disabled:opacity-50"
        >
          <span className="text-lg">🂠</span>
          <span>Draw</span>
          <span className="text-[10px] opacity-75">({state.deck.length})</span>
        </button>

        <button
          type="button"
          onClick={() => doTurn('discard')}
          disabled={roundOver}
          className="w-20 h-28 rounded-2xl bg-white shadow-xl flex flex-col items-center justify-center font-black active:scale-95 transition disabled:opacity-50"
        >
          <span className={`text-xl ${state.discard.suit === '♥' || state.discard.suit === '♦' ? 'text-red-600' : 'text-slate-900'}`}>
            {rankText(state.discard.rank)}
          </span>
          <span className={`text-2xl ${state.discard.suit === '♥' || state.discard.suit === '♦' ? 'text-red-600' : 'text-slate-900'}`}>
            {state.discard.suit}
          </span>
          <span className="text-[9px] text-slate-500 mt-1">Take</span>
        </button>
      </div>

      {/* My Hand */}
      <div className="w-full space-y-2">
        <div className="flex items-center justify-between text-xs px-1">
          <span className="font-bold">Your Hand · Sum: <span className="text-amber-300">{mySum}</span></span>
          <span className="text-[10px] text-white/60">Tap same rank to pair drop</span>
        </div>
        <div className="flex justify-center gap-2">
          {state.hands[0].map((c) => {
            const sel = selected.includes(c.id);
            const red = c.suit === '♥' || c.suit === '♦';
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleCard(c)}
                className={`w-13 h-20 w-12 h-18 rounded-xl bg-white shadow-lg flex flex-col items-center justify-center font-black py-2 transition ${
                  sel ? '-translate-y-2 ring-3 ring-amber-400 scale-105' : 'hover:-translate-y-1'
                }`}
              >
                <span className={`text-base leading-none ${red ? 'text-red-600' : 'text-slate-900'}`}>
                  {rankText(c.rank)}
                </span>
                <span className={`text-lg leading-none ${red ? 'text-red-600' : 'text-slate-900'}`}>
                  {c.suit}
                </span>
                <span className="text-[9px] text-slate-400 mt-0.5">{cardPts(c)}pt</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {!roundOver ? (
          <button
            type="button"
            onClick={callShow}
            className="px-6 py-2.5 rounded-full bg-amber-400 text-[#0b141a] font-black text-sm shadow-lg active:scale-95 transition"
          >
            CALL SHOW / MINUS ({mySum})
          </button>
        ) : (
          <button
            type="button"
            onClick={nextRound}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full dc-bg-primary text-white font-bold text-sm shadow-lg active:scale-95 transition"
          >
            <RotateCcw className="w-4 h-4" />
            Next Round
          </button>
        )}
      </div>
    </div>
  );
};
