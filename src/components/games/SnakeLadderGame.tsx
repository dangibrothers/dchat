import React, { useEffect, useState } from 'react';
import { Dices, RotateCcw } from 'lucide-react';

const LADDERS: Record<number, number> = {
  4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92,
};
const SNAKES: Record<number, number> = {
  27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41,
};

function boardNumbers(): number[] {
  const rows: number[] = [];
  for (let r = 9; r >= 0; r--) {
    const start = r * 10 + 1;
    const row = Array.from({ length: 10 }, (_, i) => start + i);
    if (r % 2 === 1) row.reverse();
    rows.push(...row);
  }
  return rows;
}

const CELLS = boardNumbers();

export const SnakeLadderGame: React.FC<{ variant?: string }> = ({ variant }) => {
  const [vsBot, setVsBot] = useState(variant !== '2p');
  const [pos, setPos] = useState<[number, number]>([1, 1]);
  const [turn, setTurn] = useState<0 | 1>(0);
  const [dice, setDice] = useState<number>(6);
  const [rolling, setRolling] = useState(false);
  const [message, setMessage] = useState('Roll dice to climb to 100!');
  const [winner, setWinner] = useState<0 | 1 | null>(null);

  const rollDice = (playerIdx: 0 | 1) => {
    if (rolling || winner !== null || playerIdx !== turn) return;
    setRolling(true);
    window.setTimeout(() => {
      const value = Math.floor(Math.random() * 6) + 1;
      setDice(value);
      setPos((prev) => {
        const next: [number, number] = [...prev];
        let target = next[playerIdx] + value;
        const name = playerIdx === 0 ? 'You' : vsBot ? 'Bot' : 'Player 2';
        if (target > 100) {
          setMessage(`${name} rolled ${value} — need exact number to hit 100.`);
        } else if (LADDERS[target]) {
          const dest = LADDERS[target];
          next[playerIdx] = dest;
          setMessage(`${name} rolled ${value}! Ladder ${target} → ${dest} 🪜`);
        } else if (SNAKES[target]) {
          const dest = SNAKES[target];
          next[playerIdx] = dest;
          setMessage(`${name} rolled ${value}! Snake ${target} → ${dest} 🐍`);
        } else {
          next[playerIdx] = target;
          setMessage(`${name} rolled ${value} → square ${target}`);
        }
        if (next[playerIdx] === 100) {
          setWinner(playerIdx);
          setMessage(`🏆 ${name} reached 100 and WON!`);
        }
        return next;
      });
      setTurn((t) => (value === 6 ? t : ((1 - t) as 0 | 1)));
      setRolling(false);
    }, 360);
  };

  useEffect(() => {
    if (!vsBot || turn !== 1 || winner !== null || rolling) return;
    const t = window.setTimeout(() => rollDice(1), 800);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, vsBot, winner, rolling]);

  const reset = () => {
    setPos([1, 1]);
    setTurn(0);
    setDice(6);
    setWinner(null);
    setRolling(false);
    setMessage('Roll dice to climb to 100!');
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-md mx-auto px-3 py-2">
      <div className="flex items-center justify-between w-full gap-2 text-xs">
        <div className="flex p-0.5 rounded-xl bg-white/10 font-semibold">
          <button
            type="button"
            onClick={() => { setVsBot(true); reset(); }}
            className={`px-3 py-1 rounded-lg ${vsBot ? 'bg-white text-[#0b141a]' : 'text-white/75'}`}
          >
            vs Bot
          </button>
          <button
            type="button"
            onClick={() => { setVsBot(false); reset(); }}
            className={`px-3 py-1 rounded-lg ${!vsBot ? 'bg-white text-[#0b141a]' : 'text-white/75'}`}
          >
            2 Player
          </button>
        </div>
        <div className="flex items-center gap-2 font-bold text-white">
          <span className="px-2 py-1 rounded-lg bg-emerald-500/25">🟢 {pos[0]}</span>
          <span className="px-2 py-1 rounded-lg bg-rose-500/25">🔴 {pos[1]}</span>
        </div>
      </div>

      <p className="text-xs font-semibold text-amber-200 text-center min-h-[18px]">{message}</p>

      {/* 10x10 Board */}
      <div className="grid grid-cols-10 gap-[2px] w-full max-w-[360px] aspect-square p-1.5 rounded-2xl bg-[#102027] border border-white/15 shadow-2xl">
        {CELLS.map((num) => {
          const isLadder = Boolean(LADDERS[num]);
          const isSnake = Boolean(SNAKES[num]);
          const p0 = pos[0] === num;
          const p1 = pos[1] === num;
          const alt = (Math.floor((num - 1) / 10) + num) % 2 === 0;
          return (
            <div
              key={num}
              className={`relative rounded-[4px] flex flex-col items-center justify-center text-[8px] sm:text-[9px] font-bold leading-none select-none ${
                num === 100
                  ? 'bg-amber-400 text-[#0b141a]'
                  : isLadder
                    ? 'bg-emerald-600/80 text-white'
                    : isSnake
                      ? 'bg-rose-600/75 text-white'
                      : alt
                        ? 'bg-[#1f3742] text-white/70'
                        : 'bg-[#264552] text-white/70'
              }`}
            >
              <span>{num}</span>
              {isLadder && <span className="text-[7px] leading-none">↑{LADDERS[num]}</span>}
              {isSnake && <span className="text-[7px] leading-none">↓{SNAKES[num]}</span>}
              {(p0 || p1) && (
                <div className="absolute inset-0 flex items-center justify-center gap-0.5 pointer-events-none">
                  {p0 && <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-emerald-300 border border-[#0b141a] shadow" />}
                  {p1 && <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-rose-300 border border-[#0b141a] shadow" />}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Dice & Controls */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => rollDice(turn)}
          disabled={rolling || winner !== null || (vsBot && turn === 1)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full dc-bg-primary text-white font-bold text-sm shadow-lg disabled:opacity-50 active:scale-95 transition"
        >
          <Dices className={`w-5 h-5 ${rolling ? 'animate-spin' : ''}`} />
          <span>{rolling ? 'Rolling…' : `Roll (${dice})`}</span>
        </button>
        <button
          type="button"
          onClick={reset}
          className="p-2.5 rounded-full bg-white/15 text-white hover:bg-white/25 transition"
          aria-label="Restart game"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
