import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { GameDef } from '../../data/gamesCatalog';

const MEMORY_SETS: Record<string, string[]> = {
  emoji: ['😎', '🤩', '🥳', '😂', '😍', '🤯', '🥶', '😇'],
  animals: ['🦁', '🐯', '🐼', '🦊', '🐸', '🐵', '🦄', '🐨'],
  fruits: ['🍓', '🍍', '🍉', '🍇', '🥭', '🍒', '🥝', '🍑'],
  space: ['🚀', '🪐', '🌙', '⭐', '☄️', '👽', '🛸', '🌌'],
  travel: ['✈️', '🏝️', '🗽', '🏔️', '🚗', '🚢', '🗼', '🏕️'],
  food: ['🍕', '🍔', '🌮', '🍩', '🍜', '🍟', '🍦', '🍿'],
  sports: ['⚽', '🏀', '🏏', '🎾', '🏐', '🏆', '🥇', '🎯'],
  gems: ['💎', '💠', '🔮', '✨', '👑', '💜', '💙', '💚'],
  cards: ['♠️', '♥️', '♦️', '♣️', '🃏', '🂡', '🎴', '🎲'],
  icons: ['🔔', '💡', '🎵', '🔥', '⚡', '🌈', '🍀', '❤️'],
};

const WORD_BANKS: Record<string, string[]> = {
  general: ['PLANET', 'ROCKET', 'FRIEND', 'BRIDGE', 'SILVER', 'GARDEN', 'MUSIC'],
  cricket: ['WICKET', 'BOWLER', 'STUMPS', 'KEEPER', 'CREASE', 'YORKER', 'BATTER'],
  cities: ['JAIPUR', 'MUMBAI', 'INDORE', 'SURAT', 'BHOPAL', 'UDAIPUR', 'SHIMLA'],
  animals: ['TIGER', 'MONKEY', 'DOLPHIN', 'FALCON', 'PYTHON', 'PANTHER', 'JAGUAR'],
  food: ['SAMOSA', 'BURGER', 'NOODLE', 'MANGO', 'PANEER', 'WAFFLE', 'COOKIE'],
  tech: ['SERVER', 'ROUTER', 'PYTHON', 'MOBILE', 'CAMERA', 'SIGNAL', 'CHROME'],
  nature: ['FOREST', 'VALLEY', 'RIVER', 'CANYON', 'MEADOW', 'BREEZE', 'ISLAND'],
  space: ['GALAXY', 'NEBULA', 'METEOR', 'SATURN', 'ORBIT', 'COMET', 'PULSAR'],
  sports: ['HOCKEY', 'SOCCER', 'TENNIS', 'SPRINT', 'ARCHER', 'BOXING', 'ROWING'],
  colors: ['INDIGO', 'VIOLET', 'PURPLE', 'SILVER', 'GOLDEN', 'CRIMSON', 'ORANGE'],
};

const shuffle = <T,>(arr: T[]): T[] => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

// 1. 2048 Sliding Merge
const Game2048: React.FC = () => {
  const addRandom = (g: number[]) => {
    const empties = g.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
    if (empties.length === 0) return g;
    const next = [...g];
    next[empties[Math.floor(Math.random() * empties.length)]] = Math.random() < 0.85 ? 2 : 4;
    return next;
  };
  const fresh = () => addRandom(addRandom(Array(16).fill(0)));
  const [grid, setGrid] = useState<number[]>(fresh);
  const [score, setScore] = useState(0);

  const slideLine = (line: number[]) => {
    const nz = line.filter((x) => x !== 0);
    let gained = 0;
    for (let i = 0; i < nz.length - 1; i++) {
      if (nz[i] === nz[i + 1]) {
        nz[i] *= 2;
        gained += nz[i];
        nz.splice(i + 1, 1);
      }
    }
    while (nz.length < 4) nz.push(0);
    return { line: nz, gained };
  };

  const move = (dir: 'left' | 'right' | 'up' | 'down') => {
    let next = [...grid];
    let totalGained = 0;
    for (let i = 0; i < 4; i++) {
      const idxs = dir === 'left' || dir === 'right'
        ? [i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 3]
        : [i, i + 4, i + 8, i + 12];
      if (dir === 'right' || dir === 'down') idxs.reverse();
      const { line, gained } = slideLine(idxs.map((k) => next[k]));
      totalGained += gained;
      idxs.forEach((k, p) => (next[k] = line[p]));
    }
    if (next.join(',') !== grid.join(',')) {
      setScore((s) => s + totalGained);
      setGrid(addRandom(next));
    }
  };

  const tileBg = (v: number) =>
    v === 0 ? 'bg-white/10 text-transparent' :
    v <= 4 ? 'bg-slate-200 text-slate-900' :
    v <= 16 ? 'bg-amber-300 text-slate-900' :
    v <= 64 ? 'bg-orange-500 text-white' :
    v <= 256 ? 'bg-rose-500 text-white' :
    'bg-emerald-500 text-white';

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-xs mx-auto text-white">
      <div className="flex items-center justify-between w-full text-xs">
        <span className="px-3 py-1 rounded-full bg-white/10 font-bold">Score: {score}</span>
        <button type="button" onClick={() => { setGrid(fresh()); setScore(0); }} className="p-1.5 rounded-full bg-white/10"><RotateCcw className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-4 gap-2 w-full aspect-square p-2 rounded-2xl bg-[#102027] border border-white/15">
        {grid.map((v, i) => (
          <div key={i} className={`rounded-xl flex items-center justify-center text-lg font-black transition ${tileBg(v)}`}>
            {v || '.'}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2 w-40">
        <div />
        <button type="button" onClick={() => move('up')} className="py-2 rounded-xl bg-white/15 font-bold active:scale-90">↑</button>
        <div />
        <button type="button" onClick={() => move('left')} className="py-2 rounded-xl bg-white/15 font-bold active:scale-90">←</button>
        <button type="button" onClick={() => move('down')} className="py-2 rounded-xl bg-white/15 font-bold active:scale-90">↓</button>
        <button type="button" onClick={() => move('right')} className="py-2 rounded-xl bg-white/15 font-bold active:scale-90">→</button>
      </div>
    </div>
  );
};

// 2. Memory Match
const MemoryGame: React.FC<{ variant?: string }> = ({ variant }) => {
  const pool = MEMORY_SETS[variant || 'emoji'] || MEMORY_SETS.emoji;
  const makeDeck = () => shuffle([...pool, ...pool]).map((icon, idx) => ({ id: idx, icon, matched: false }));
  const [deck, setDeck] = useState(makeDeck);
  const [flipped, setFlipped] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);

  const flip = (idx: number) => {
    if (flipped.length === 2 || flipped.includes(idx) || deck[idx].matched) return;
    const next = [...flipped, idx];
    setFlipped(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      const [a, b] = next;
      if (deck[a].icon === deck[b].icon) {
        window.setTimeout(() => {
          setDeck((d) => d.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c)));
          setFlipped([]);
        }, 300);
      } else {
        window.setTimeout(() => setFlipped([]), 650);
      }
    }
  };

  const won = deck.every((c) => c.matched);
  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-xs mx-auto text-white">
      <div className="flex items-center justify-between w-full text-xs">
        <span className="px-3 py-1 rounded-full bg-white/10 font-bold">{won ? `🎉 Won in ${moves}!` : `Moves: ${moves}`}</span>
        <button type="button" onClick={() => { setDeck(makeDeck()); setFlipped([]); setMoves(0); }} className="p-1.5 rounded-full bg-white/10"><RotateCcw className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-4 gap-2 w-full">
        {deck.map((c, idx) => {
          const open = c.matched || flipped.includes(idx);
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => flip(idx)}
              className={`aspect-square rounded-2xl text-2xl flex items-center justify-center transition active:scale-90 ${
                c.matched ? 'bg-emerald-500/35 border border-emerald-400' : open ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25'
              }`}
            >
              {open ? c.icon : '❓'}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// 3. Connect 4
const Connect4Game: React.FC = () => {
  const ROWS = 6, COLS = 7;
  const [board, setBoard] = useState<(0 | 1 | 2)[][]>(() => Array.from({ length: ROWS }, () => Array(COLS).fill(0)));
  const [turn, setTurn] = useState<1 | 2>(1);
  const [winner, setWinner] = useState<0 | 1 | 2>(0);

  const checkWin = (b: (0 | 1 | 2)[][], p: 1 | 2) => {
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (b[r][c] !== p) continue;
        for (const [dr, dc] of dirs) {
          let cnt = 0;
          for (let k = 0; k < 4; k++) {
            const nr = r + dr * k, nc = c + dc * k;
            if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && b[nr][nc] === p) cnt++;
          }
          if (cnt === 4) return true;
        }
      }
    }
    return false;
  };

  const drop = (col: number) => {
    if (winner) return;
    const next = board.map((r) => [...r]);
    for (let r = ROWS - 1; r >= 0; r--) {
      if (next[r][col] === 0) {
        next[r][col] = turn;
        setBoard(next);
        if (checkWin(next, turn)) setWinner(turn);
        else setTurn(turn === 1 ? 2 : 1);
        return;
      }
    }
  };

  const reset = () => {
    setBoard(Array.from({ length: ROWS }, () => Array(COLS).fill(0)));
    setTurn(1);
    setWinner(0);
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-sm mx-auto text-white">
      <div className="flex items-center justify-between w-full text-xs">
        <span className="font-bold text-amber-200">
          {winner ? `🏆 ${winner === 1 ? 'Red' : 'Yellow'} Wins!` : `Turn: ${turn === 1 ? '🔴 Red' : '🟡 Yellow'}`}
        </span>
        <button type="button" onClick={reset} className="p-1.5 rounded-full bg-white/10"><RotateCcw className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1.5 p-2 rounded-2xl bg-blue-700/80 border border-white/20 w-full max-w-[330px]">
        {board.map((row, r) =>
          row.map((cell, c) => (
            <button
              key={`${r}_${c}`}
              type="button"
              onClick={() => drop(c)}
              className={`aspect-square rounded-full transition active:scale-90 ${
                cell === 1 ? 'bg-rose-500 shadow-inner' : cell === 2 ? 'bg-amber-300 shadow-inner' : 'bg-[#0b141a]/80 hover:bg-[#1a2c38]'
              }`}
            />
          ))
        )}
      </div>
    </div>
  );
};

// 4. Mini Minesweeper (6x6, 6 mines)
const MinesGame: React.FC = () => {
  const N = 36, MINES = 6;
  const fresh = () => {
    const mines = new Set<number>();
    while (mines.size < MINES) mines.add(Math.floor(Math.random() * N));
    return { mines, revealed: new Set<number>(), boom: false };
  };
  const [state, setState] = useState(fresh);
  const adj = (idx: number) => {
    const r = Math.floor(idx / 6), c = idx % 6;
    let cnt = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < 6 && nc >= 0 && nc < 6 && state.mines.has(nr * 6 + nc)) cnt++;
    }
    return cnt;
  };
  const tap = (idx: number) => {
    if (state.boom || state.revealed.has(idx)) return;
    if (state.mines.has(idx)) {
      setState((s) => ({ ...s, boom: true, revealed: new Set([...s.revealed, idx]) }));
      return;
    }
    setState((s) => ({ ...s, revealed: new Set([...s.revealed, idx]) }));
  };
  const won = !state.boom && state.revealed.size === N - MINES;
  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-xs mx-auto text-white">
      <div className="flex items-center justify-between w-full text-xs">
        <span className="font-bold text-amber-200">{state.boom ? '💥 Boom!' : won ? '🎉 Cleared!' : `Safe left: ${N - MINES - state.revealed.size}`}</span>
        <button type="button" onClick={() => setState(fresh())} className="p-1.5 rounded-full bg-white/10"><RotateCcw className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-6 gap-1.5 w-full">
        {Array.from({ length: N }, (_, i) => {
          const rev = state.revealed.has(i) || (state.boom && state.mines.has(i));
          const mine = state.mines.has(i);
          return (
            <button
              key={i}
              type="button"
              onClick={() => tap(i)}
              className={`aspect-square rounded-lg font-black text-xs flex items-center justify-center transition ${
                rev ? (mine ? 'bg-red-600' : 'bg-[#1a2c38] text-emerald-300') : 'bg-white/20 hover:bg-white/30'
              }`}
            >
              {rev ? (mine ? '💣' : adj(i) || '') : ''}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// 5. Whack-a-Mole / Reflex Tap
const WhackGame: React.FC<{ emoji: string }> = ({ emoji }) => {
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    if (timeLeft <= 0) return;
    const tick = window.setInterval(() => setTimeLeft((t) => Math.max(0, t - 1)), 1000);
    const jump = window.setInterval(() => setActive(Math.floor(Math.random() * 9)), 680);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(jump);
    };
  }, [timeLeft]);

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-xs mx-auto text-white">
      <div className="flex items-center justify-between w-full text-xs">
        <span className="px-3 py-1 rounded-full bg-white/10 font-bold">Score: {score}</span>
        <span className="px-3 py-1 rounded-full bg-amber-500/25 font-bold">{timeLeft > 0 ? `${timeLeft}s` : 'Ready'}</span>
      </div>
      <div className="grid grid-cols-3 gap-2.5 w-full">
        {Array.from({ length: 9 }, (_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => {
              if (timeLeft > 0 && i === active) {
                setScore((s) => s + 1);
                setActive(-1);
              }
            }}
            className={`aspect-square rounded-2xl text-3xl flex items-center justify-center transition active:scale-90 ${
              timeLeft > 0 && i === active ? 'dc-bg-primary scale-105 shadow-lg' : 'bg-white/10'
            }`}
          >
            {timeLeft > 0 && i === active ? emoji : '·'}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => { setScore(0); setTimeLeft(20); setActive(Math.floor(Math.random() * 9)); }} className="px-5 py-2 rounded-full dc-bg-primary font-bold text-xs shadow">
        {timeLeft > 0 ? 'Restart' : 'Start 20s Rush'}
      </button>
    </div>
  );
};

// 6. Simon Color Sequence
const SimonGame: React.FC = () => {
  const colors = ['#ef4444', '#22c55e', '#3b82f6', '#eab308'];
  const [seq, setSeq] = useState<number[]>([]);
  const [input, setInput] = useState<number[]>([]);
  const [lit, setLit] = useState(-1);
  const [msg, setMsg] = useState('Tap Start to play!');

  const playSeq = (s: number[]) => {
    setMsg(`Level ${s.length} — Watch closely`);
    s.forEach((c, idx) => {
      window.setTimeout(() => setLit(c), idx * 550 + 200);
      window.setTimeout(() => setLit(-1), idx * 550 + 500);
    });
    window.setTimeout(() => setMsg('Your turn — repeat!'), s.length * 550 + 260);
  };

  const start = () => {
    const first = [Math.floor(Math.random() * 4)];
    setSeq(first);
    setInput([]);
    playSeq(first);
  };

  const press = (idx: number) => {
    if (seq.length === 0) return;
    setLit(idx);
    window.setTimeout(() => setLit(-1), 160);
    const next = [...input, idx];
    if (seq[next.length - 1] !== idx) {
      setMsg(`Wrong! Reached Level ${seq.length}. Tap Start.`);
      setSeq([]);
      setInput([]);
      return;
    }
    if (next.length === seq.length) {
      const grown = [...seq, Math.floor(Math.random() * 4)];
      setSeq(grown);
      setInput([]);
      window.setTimeout(() => playSeq(grown), 500);
    } else {
      setInput(next);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-xs mx-auto text-white">
      <p className="text-xs font-bold text-amber-200">{msg}</p>
      <div className="grid grid-cols-2 gap-3 w-56">
        {colors.map((c, i) => (
          <button
            key={c}
            type="button"
            onClick={() => press(i)}
            style={{ background: c, opacity: lit === i ? 1 : 0.45 }}
            className="aspect-square rounded-3xl shadow-xl transition active:scale-95"
          />
        ))}
      </div>
      <button type="button" onClick={start} className="px-5 py-2 rounded-full dc-bg-primary text-xs font-bold">Start / Reset</button>
    </div>
  );
};

// 7. Word Scramble
const WordGame: React.FC<{ variant?: string }> = ({ variant }) => {
  const bank = WORD_BANKS[variant || 'general'] || WORD_BANKS.general;
  const pick = () => {
    const w = bank[Math.floor(Math.random() * bank.length)];
    return { w, scrambled: shuffle(w.split('')).join('') };
  };
  const [cur, setCur] = useState(pick);
  const [guess, setGuess] = useState('');
  const [score, setScore] = useState(0);
  const [msg, setMsg] = useState('Unscramble the word!');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (guess.trim().toUpperCase() === cur.w) {
      setScore((s) => s + 1);
      setMsg(`Correct! It was ${cur.w} 🎉`);
      setCur(pick());
      setGuess('');
    } else {
      setMsg('Try again!');
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col items-center gap-3 w-full max-w-xs mx-auto text-white text-center">
      <span className="px-3 py-1 rounded-full bg-white/10 text-xs font-bold">Score: {score}</span>
      <p className="text-3xl font-black tracking-[0.25em] text-amber-300 py-3">{cur.scrambled}</p>
      <p className="text-xs text-white/75">{msg}</p>
      <input
        type="text"
        value={guess}
        onChange={(e) => setGuess(e.target.value.toUpperCase())}
        placeholder="Type answer…"
        className="w-full px-4 py-2.5 rounded-xl bg-white/15 text-white text-center font-bold uppercase focus:outline-none"
      />
      <div className="flex gap-2 w-full">
        <button type="submit" className="flex-1 py-2.5 rounded-xl dc-bg-primary font-bold text-xs">Check</button>
        <button type="button" onClick={() => { setCur(pick()); setGuess(''); setMsg('New word!'); }} className="px-4 py-2.5 rounded-xl bg-white/15 text-xs font-bold">Skip</button>
      </div>
    </form>
  );
};

// 8. Math Speed Quiz
const MathGame: React.FC = () => {
  const makeQ = () => {
    const a = Math.floor(Math.random() * 20) + 2;
    const b = Math.floor(Math.random() * 12) + 2;
    const op = ['+', '-', '×'][Math.floor(Math.random() * 3)];
    const ans = op === '+' ? a + b : op === '-' ? a - b : a * b;
    const opts = shuffle([ans, ans + 2, ans - 1, ans + 4]);
    return { text: `${a} ${op} ${b} = ?`, ans, opts };
  };
  const [q, setQ] = useState(makeQ);
  const [score, setScore] = useState(0);
  const [msg, setMsg] = useState('Pick the right answer!');
  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-xs mx-auto text-white text-center">
      <span className="px-3 py-1 rounded-full bg-white/10 text-xs font-bold">Streak: {score}</span>
      <p className="text-3xl font-black py-3">{q.text}</p>
      <p className="text-xs text-amber-200">{msg}</p>
      <div className="grid grid-cols-2 gap-2.5 w-full">
        {q.opts.map((o) => (
          <button
            key={o}
            type="button"
            onClick={() => {
              if (o === q.ans) {
                setScore((s) => s + 1);
                setMsg('Correct! 🔥');
              } else {
                setScore(0);
                setMsg(`Oops! Answer was ${q.ans}`);
              }
              setQ(makeQ());
            }}
            className="py-3 rounded-2xl bg-white/15 hover:bg-white/25 font-black text-lg active:scale-95 transition"
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
};

// 9. Rock Paper Scissors / Toss
const RpsGame: React.FC = () => {
  const choices = [
    { id: 0, label: 'Rock', emoji: '✊' },
    { id: 1, label: 'Paper', emoji: '✋' },
    { id: 2, label: 'Scissors', emoji: '✌️' },
  ];
  const [scores, setScores] = useState({ you: 0, bot: 0 });
  const [msg, setMsg] = useState('Pick your move!');
  const play = (me: number) => {
    const bot = Math.floor(Math.random() * 3);
    if (me === bot) setMsg(`Draw! Both picked ${choices[me].emoji}`);
    else if ((me + 2) % 3 === bot) {
      setScores((s) => ({ ...s, you: s.you + 1 }));
      setMsg(`You WIN! ${choices[me].emoji} beats ${choices[bot].emoji} 🎉`);
    } else {
      setScores((s) => ({ ...s, bot: s.bot + 1 }));
      setMsg(`Bot wins! ${choices[bot].emoji} beats ${choices[me].emoji}`);
    }
  };
  return (
    <div className="flex flex-col items-center gap-4 w-full max-w-xs mx-auto text-white text-center">
      <div className="flex gap-4 text-xs font-bold">
        <span className="px-3 py-1 rounded-full bg-emerald-500/25">You: {scores.you}</span>
        <span className="px-3 py-1 rounded-full bg-rose-500/25">Bot: {scores.bot}</span>
      </div>
      <p className="text-sm font-bold text-amber-200">{msg}</p>
      <div className="grid grid-cols-3 gap-3 w-full">
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => play(c.id)}
            className="py-5 rounded-2xl bg-white/15 hover:bg-white/25 flex flex-col items-center gap-1 active:scale-90 transition"
          >
            <span className="text-3xl">{c.emoji}</span>
            <span className="text-[11px] font-bold">{c.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

// 10. Reaction Speed Test
const ReactionGame: React.FC = () => {
  const [phase, setPhase] = useState<'idle' | 'wait' | 'go' | 'done'>('idle');
  const [ms, setMs] = useState<number | null>(null);
  const startRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const begin = () => {
    setPhase('wait');
    setMs(null);
    timerRef.current = window.setTimeout(() => {
      startRef.current = performance.now();
      setPhase('go');
    }, 1200 + Math.random() * 2000);
  };
  const tap = () => {
    if (phase === 'idle' || phase === 'done') begin();
    else if (phase === 'wait') {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      setPhase('idle');
      setMs(-1);
    } else if (phase === 'go') {
      setMs(Math.round(performance.now() - startRef.current));
      setPhase('done');
    }
  };
  return (
    <button
      type="button"
      onClick={tap}
      className={`w-full max-w-xs h-52 rounded-3xl font-black text-xl text-white shadow-2xl transition flex flex-col items-center justify-center gap-2 ${
        phase === 'go' ? 'bg-emerald-500' : phase === 'wait' ? 'bg-rose-600' : 'dc-bg-gradient'
      }`}
    >
      <span>
        {phase === 'idle'
          ? ms === -1 ? 'Too early! Tap to retry' : 'Tap to Start'
          : phase === 'wait'
            ? 'Wait for GREEN…'
            : phase === 'go'
              ? 'TAP NOW!'
              : `${ms} ms ⚡`}
      </span>
      {phase === 'done' && <span className="text-xs opacity-80">Tap to play again</span>}
    </button>
  );
};

// 11. Number Guess
const NumberGuessGame: React.FC<{ variant?: string }> = ({ variant }) => {
  const max = variant === '500' ? 500 : variant === '50' ? 50 : 100;
  const [target, setTarget] = useState(() => Math.floor(Math.random() * max) + 1);
  const [val, setVal] = useState('');
  const [tries, setTries] = useState(0);
  const [msg, setMsg] = useState(`Guess a number between 1 and ${max}`);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(val);
    if (!n) return;
    setTries((t) => t + 1);
    if (n === target) setMsg(`🎉 Correct! It was ${target} in ${tries + 1} tries!`);
    else setMsg(n < target ? 'Too low! Try higher ↑' : 'Too high! Try lower ↓');
    setVal('');
  };
  return (
    <form onSubmit={submit} className="flex flex-col items-center gap-3 w-full max-w-xs mx-auto text-white text-center">
      <p className="text-sm font-bold text-amber-200">{msg}</p>
      <input
        type="number"
        min={1}
        max={max}
        value={val}
        onChange={(e) => setVal(e.target.value)}
        placeholder={`1 – ${max}`}
        className="w-full px-4 py-3 rounded-xl bg-white/15 text-center text-xl font-black focus:outline-none"
      />
      <div className="flex gap-2 w-full">
        <button type="submit" className="flex-1 py-2.5 rounded-xl dc-bg-primary text-xs font-bold">Guess</button>
        <button type="button" onClick={() => { setTarget(Math.floor(Math.random() * max) + 1); setTries(0); setMsg(`New number 1–${max}!`); }} className="px-4 py-2.5 rounded-xl bg-white/15 text-xs font-bold">New</button>
      </div>
    </form>
  );
};

// 12. Sliding 15-Puzzle (compact 3x3 for fast mobile play)
const Slide15Game: React.FC = () => {
  const solved = [1, 2, 3, 4, 5, 6, 7, 8, 0];
  const make = () => {
    const arr = shuffle(solved);
    return arr;
  };
  const [tiles, setTiles] = useState(make);
  const tap = (idx: number) => {
    const z = tiles.indexOf(0);
    const sameRow = Math.floor(idx / 3) === Math.floor(z / 3) && Math.abs(idx - z) === 1;
    const sameCol = idx % 3 === z % 3 && Math.abs(idx - z) === 3;
    if (sameRow || sameCol) {
      const next = [...tiles];
      [next[idx], next[z]] = [next[z], next[idx]];
      setTiles(next);
    }
  };
  const done = tiles.every((v, i) => v === solved[i]);
  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-xs mx-auto text-white">
      <div className="flex items-center justify-between w-full text-xs">
        <span className="font-bold text-amber-200">{done ? '🎉 Solved!' : 'Order 1 → 8'}</span>
        <button type="button" onClick={() => setTiles(make())} className="p-1.5 rounded-full bg-white/10"><RotateCcw className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-3 gap-2 w-56">
        {tiles.map((v, i) => (
          <button
            key={i}
            type="button"
            onClick={() => tap(i)}
            className={`aspect-square rounded-2xl text-2xl font-black transition active:scale-90 ${
              v === 0 ? 'bg-transparent' : 'dc-bg-gradient shadow-lg'
            }`}
          >
            {v || ''}
          </button>
        ))}
      </div>
    </div>
  );
};

export const QuickGameRenderer: React.FC<{ game: GameDef }> = ({ game }) => {
  switch (game.engine) {
    case '2048': return <Game2048 />;
    case 'memory': return <MemoryGame variant={game.variant} />;
    case 'connect4': return <Connect4Game />;
    case 'mines': return <MinesGame />;
    case 'whack': return <WhackGame emoji={game.emoji} />;
    case 'simon': return <SimonGame />;
    case 'word': return <WordGame variant={game.variant} />;
    case 'math': return <MathGame />;
    case 'rps': return <RpsGame />;
    case 'reaction': return <ReactionGame />;
    case 'number-guess': return <NumberGuessGame variant={game.variant} />;
    case 'slide15': return <Slide15Game />;
    default: return <Game2048 />;
  }
};
