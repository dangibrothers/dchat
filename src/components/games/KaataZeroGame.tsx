import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';

type Cell = 'X' | 'O' | null;
type Mode = 'hard' | 'easy' | '2p';

const WINS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function checkWinner(board: Cell[]): { winner: Cell; line: number[] | null } {
  for (const line of WINS) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  return { winner: null, line: null };
}

function minimax(board: Cell[], isMax: boolean): number {
  const { winner } = checkWinner(board);
  if (winner === 'O') return 10;
  if (winner === 'X') return -10;
  if (board.every(Boolean)) return 0;

  let best = isMax ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (!board[i]) {
      board[i] = isMax ? 'O' : 'X';
      const score = minimax(board, !isMax);
      board[i] = null;
      best = isMax ? Math.max(best, score) : Math.min(best, score);
    }
  }
  return best;
}

export const KaataZeroGame: React.FC<{ variant?: string }> = ({ variant }) => {
  const [mode, setMode] = useState<Mode>(
    variant === 'easy' ? 'easy' : variant === '2p' ? '2p' : 'hard'
  );
  const [board, setBoard] = useState<Cell[]>(Array(9).fill(null));
  const [turn, setTurn] = useState<'X' | 'O'>('X');
  const [scores, setScores] = useState({ X: 0, O: 0, D: 0 });

  const { winner, line } = checkWinner(board);
  const isDraw = !winner && board.every(Boolean);
  const finished = Boolean(winner || isDraw);

  const resetRound = () => {
    setBoard(Array(9).fill(null));
    setTurn('X');
  };

  useEffect(() => {
    if (finished || mode === '2p' || turn !== 'O') return;
    const timer = window.setTimeout(() => {
      const empties = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
      if (empties.length === 0) return;
      let move = empties[Math.floor(Math.random() * empties.length)];
      if (mode === 'hard') {
        let bestScore = -Infinity;
        const copy = [...board];
        for (const idx of empties) {
          copy[idx] = 'O';
          const score = minimax(copy, false);
          copy[idx] = null;
          if (score > bestScore) {
            bestScore = score;
            move = idx;
          }
        }
      }
      const next = [...board];
      next[move] = 'O';
      setBoard(next);
      const res = checkWinner(next);
      if (res.winner) {
        setScores((s) => ({ ...s, [res.winner as 'X' | 'O']: s[res.winner as 'X' | 'O'] + 1 }));
      } else if (next.every(Boolean)) {
        setScores((s) => ({ ...s, D: s.D + 1 }));
      } else {
        setTurn('X');
      }
    }, 340);
    return () => window.clearTimeout(timer);
  }, [board, turn, mode, finished]);

  const handlePlay = (idx: number) => {
    if (finished || board[idx] || (mode !== '2p' && turn !== 'X')) return;
    const next = [...board];
    next[idx] = turn;
    setBoard(next);
    const res = checkWinner(next);
    if (res.winner) {
      setScores((s) => ({ ...s, [res.winner as 'X' | 'O']: s[res.winner as 'X' | 'O'] + 1 }));
    } else if (next.every(Boolean)) {
      setScores((s) => ({ ...s, D: s.D + 1 }));
    } else {
      setTurn(turn === 'X' ? 'O' : 'X');
    }
  };

  return (
    <div className="flex flex-col items-center gap-4 w-full max-w-sm mx-auto px-4 py-3">
      {/* Mode selector */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white/10 w-full text-xs font-semibold">
        {([
          { id: 'hard', label: 'AI Hard' },
          { id: 'easy', label: 'AI Easy' },
          { id: '2p', label: '2 Player' },
        ] as const).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              setMode(m.id);
              resetRound();
            }}
            className={`py-1.5 rounded-xl transition ${
              mode === m.id ? 'bg-white text-[#0b141a] shadow' : 'text-white/80'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Scoreboard */}
      <div className="grid grid-cols-3 gap-2 w-full text-center text-xs">
        <div className="p-2 rounded-2xl bg-emerald-500/20 border border-emerald-400/30">
          <p className="text-emerald-200 font-semibold">❌ You (X)</p>
          <p className="text-xl font-black text-white">{scores.X}</p>
        </div>
        <div className="p-2 rounded-2xl bg-white/10 border border-white/15">
          <p className="text-white/70 font-semibold">Draw</p>
          <p className="text-xl font-black text-white">{scores.D}</p>
        </div>
        <div className="p-2 rounded-2xl bg-rose-500/20 border border-rose-400/30">
          <p className="text-rose-200 font-semibold">⭕ {mode === '2p' ? 'P2 (O)' : 'Bot (O)'}</p>
          <p className="text-xl font-black text-white">{scores.O}</p>
        </div>
      </div>

      {/* Status */}
      <p className="text-sm font-bold text-white">
        {winner
          ? `${winner === 'X' ? '❌ X Wins!' : '⭕ O Wins!'}`
          : isDraw
            ? "It's a Draw!"
            : `Turn: ${turn === 'X' ? '❌ X' : '⭕ O'}`}
      </p>

      {/* 3x3 Board */}
      <div className="grid grid-cols-3 gap-2.5 w-full max-w-[300px] aspect-square p-2.5 rounded-3xl bg-white/10 backdrop-blur border border-white/15 shadow-2xl">
        {board.map((val, idx) => {
          const isWinCell = line?.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => handlePlay(idx)}
              className={`rounded-2xl flex items-center justify-center text-4xl font-black transition active:scale-90 ${
                isWinCell
                  ? 'bg-amber-400 text-[#0b141a] scale-105 shadow-lg'
                  : 'bg-[#13212a] hover:bg-[#1a2c38] text-white border border-white/10'
              }`}
            >
              {val === 'X' && <span className={isWinCell ? 'text-[#0b141a]' : 'text-emerald-400'}>✕</span>}
              {val === 'O' && <span className={isWinCell ? 'text-[#0b141a]' : 'text-rose-400'}>◯</span>}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={resetRound}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full dc-bg-primary text-white text-xs font-bold shadow-lg active:scale-95 transition"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        New Round
      </button>
    </div>
  );
};
