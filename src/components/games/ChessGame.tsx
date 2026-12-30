import React, { useEffect, useState } from 'react';
import { RotateCcw, Undo2 } from 'lucide-react';

type Piece = string; // 'wP', 'bK', etc.
type Board = (Piece | null)[][];

const GLYPHS: Record<string, string> = {
  wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
};
const VAL: Record<string, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 100 };

function initialBoard(): Board {
  return [
    ['bR', 'bN', 'bB', 'bQ', 'bK', 'bB', 'bN', 'bR'],
    ['bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP'],
    Array(8).fill(null),
    Array(8).fill(null),
    Array(8).fill(null),
    Array(8).fill(null),
    ['wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP'],
    ['wR', 'wN', 'wB', 'wQ', 'wK', 'wB', 'wN', 'wR'],
  ];
}

function getPseudoMoves(board: Board, r: number, c: number): [number, number][] {
  const p = board[r][c];
  if (!p) return [];
  const color = p[0];
  const type = p[1];
  const moves: [number, number][] = [];
  const inBounds = (nr: number, nc: number) => nr >= 0 && nr < 8 && nc >= 0 && nc < 8;
  const canTake = (nr: number, nc: number) => inBounds(nr, nc) && (!board[nr][nc] || board[nr][nc]![0] !== color);

  const slide = (dirs: [number, number][]) => {
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        if (!board[nr][nc]) moves.push([nr, nc]);
        else {
          if (board[nr][nc]![0] !== color) moves.push([nr, nc]);
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  };

  if (type === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    if (inBounds(r + dir, c) && !board[r + dir][c]) {
      moves.push([r + dir, c]);
      if (r === startRow && !board[r + dir * 2][c]) moves.push([r + dir * 2, c]);
    }
    for (const dc of [-1, 1]) {
      if (inBounds(r + dir, c + dc) && board[r + dir][c + dc] && board[r + dir][c + dc]![0] !== color) {
        moves.push([r + dir, c + dc]);
      }
    }
  } else if (type === 'N') {
    for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
      if (canTake(r + dr, c + dc)) moves.push([r + dr, c + dc]);
    }
  } else if (type === 'B') {
    slide([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
  } else if (type === 'R') {
    slide([[-1, 0], [1, 0], [0, -1], [0, 1]]);
  } else if (type === 'Q') {
    slide([[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]]);
  } else if (type === 'K') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if ((dr || dc) && canTake(r + dr, c + dc)) moves.push([r + dr, c + dc]);
      }
    }
  }
  return moves;
}

function applyBoardMove(board: Board, fr: number, fc: number, tr: number, tc: number): Board {
  const next = board.map((row) => [...row]);
  let p = next[fr][fc];
  if (p === 'wP' && tr === 0) p = 'wQ';
  if (p === 'bP' && tr === 7) p = 'bQ';
  next[tr][tc] = p;
  next[fr][fc] = null;
  return next;
}

export const ChessGame: React.FC<{ variant?: string }> = ({ variant }) => {
  const [vsBot, setVsBot] = useState(variant !== '2p');
  const [board, setBoard] = useState<Board>(initialBoard);
  const [history, setHistory] = useState<Board[]>([]);
  const [turn, setTurn] = useState<'w' | 'b'>('w');
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [winner, setWinner] = useState<'w' | 'b' | null>(null);

  const moves = selected ? getPseudoMoves(board, selected[0], selected[1]) : [];
  const moveSet = new Set(moves.map(([r, c]) => `${r}_${c}`));

  const makeMove = (fr: number, fc: number, tr: number, tc: number) => {
    const taken = board[tr][tc];
    const next = applyBoardMove(board, fr, fc, tr, tc);
    setHistory((h) => [...h, board]);
    setBoard(next);
    setSelected(null);
    if (taken && taken[1] === 'K') {
      setWinner(turn);
      return;
    }
    setTurn(turn === 'w' ? 'b' : 'w');
  };

  // Smart greedy Bot (Black)
  useEffect(() => {
    if (!vsBot || turn !== 'b' || winner) return;
    const t = window.setTimeout(() => {
      const candidates: { fr: number; fc: number; tr: number; tc: number; score: number }[] = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if (board[r][c]?.[0] === 'b') {
            for (const [tr, tc] of getPseudoMoves(board, r, c)) {
              const target = board[tr][tc];
              const score = (target ? VAL[target[1]] * 10 : 0) + (tr * 0.1) + Math.random() * 0.4;
              candidates.push({ fr: r, fc: c, tr, tc, score });
            }
          }
        }
      }
      if (candidates.length === 0) {
        setWinner('w');
        return;
      }
      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      makeMove(best.fr, best.fc, best.tr, best.tc);
    }, 480);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, vsBot, winner]);

  const handleSquare = (r: number, c: number) => {
    if (winner || (vsBot && turn === 'b')) return;
    const p = board[r][c];
    if (selected && moveSet.has(`${r}_${c}`)) {
      makeMove(selected[0], selected[1], r, c);
      return;
    }
    if (p && p[0] === turn) setSelected([r, c]);
    else setSelected(null);
  };

  const reset = () => {
    setBoard(initialBoard());
    setHistory([]);
    setTurn('w');
    setSelected(null);
    setWinner(null);
  };

  const undo = () => {
    if (history.length === 0) return;
    const steps = vsBot && history.length >= 2 ? 2 : 1;
    const prev = history[history.length - steps];
    setBoard(prev);
    setHistory((h) => h.slice(0, h.length - steps));
    setSelected(null);
    setWinner(null);
    setTurn(steps === 2 ? 'w' : turn === 'w' ? 'b' : 'w');
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-sm mx-auto px-3 py-2 text-white">
      <div className="flex items-center justify-between w-full text-xs">
        <div className="flex p-0.5 rounded-xl bg-white/10 font-semibold">
          <button
            type="button"
            onClick={() => { setVsBot(true); reset(); }}
            className={`px-3 py-1 rounded-lg ${vsBot ? 'bg-white text-[#0b141a]' : 'text-white/75'}`}
          >
            vs AI
          </button>
          <button
            type="button"
            onClick={() => { setVsBot(false); reset(); }}
            className={`px-3 py-1 rounded-lg ${!vsBot ? 'bg-white text-[#0b141a]' : 'text-white/75'}`}
          >
            2 Player
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={undo} disabled={history.length === 0} className="p-1.5 rounded-lg bg-white/10 disabled:opacity-40" aria-label="Undo">
            <Undo2 className="w-4 h-4" />
          </button>
          <button type="button" onClick={reset} className="p-1.5 rounded-lg bg-white/10" aria-label="Reset">
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <p className="text-xs font-bold text-amber-200">
        {winner
          ? `🏆 ${winner === 'w' ? 'White Wins!' : 'Black Wins!'}`
          : `${turn === 'w' ? 'White' : 'Black'} to move`}
      </p>

      <div className="grid grid-cols-8 w-full max-w-[340px] aspect-square rounded-2xl overflow-hidden border-2 border-white/20 shadow-2xl">
        {board.map((row, r) =>
          row.map((p, c) => {
            const dark = (r + c) % 2 === 1;
            const sel = selected?.[0] === r && selected?.[1] === c;
            const target = moveSet.has(`${r}_${c}`);
            return (
              <button
                key={`${r}_${c}`}
                type="button"
                onClick={() => handleSquare(r, c)}
                className={`relative flex items-center justify-center text-2xl sm:text-3xl leading-none select-none transition ${
                  sel
                    ? 'bg-amber-400'
                    : dark
                      ? 'bg-[#4b7355]'
                      : 'bg-[#e6e8d2]'
                }`}
              >
                {target && !p && (
                  <span className="w-2.5 h-2.5 rounded-full bg-black/30 absolute" />
                )}
                {target && p && (
                  <span className="absolute inset-0 ring-4 ring-inset ring-rose-500/80" />
                )}
                {p && (
                  <span className={p[0] === 'w' ? 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]' : 'text-slate-900'}>
                    {GLYPHS[p]}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
