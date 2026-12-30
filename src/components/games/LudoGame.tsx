import React, { useEffect, useState } from 'react';
import { Dices, RotateCcw } from 'lucide-react';

type Color = 'red' | 'green' | 'yellow' | 'blue';
const COLORS: Color[] = ['red', 'green', 'yellow', 'blue'];
const COLOR_HEX: Record<Color, string> = {
  red: '#ef4444',
  green: '#22c55e',
  yellow: '#eab308',
  blue: '#3b82f6',
};
const COLOR_LABEL: Record<Color, string> = {
  red: 'You (Red)',
  green: 'Green',
  yellow: 'Yellow',
  blue: 'Blue',
};

// Classic fast Ludo track: 0..27 shared ring, 28..31 home lane, 32 = HOME!
const FINISH = 32;
const START_OFFSET: Record<Color, number> = { red: 0, green: 7, yellow: 14, blue: 21 };
const SAFE_CELLS = new Set([0, 7, 14, 21]);

// Each token stores progress: -1 = yard, 0..27 = main ring steps, 28..31 = home stretch, 32 = finished
type TokenState = [number, number, number, number];
type BoardTokens = Record<Color, TokenState>;

function globalPos(color: Color, steps: number): number | null {
  if (steps < 0 || steps >= 28) return null;
  return (START_OFFSET[color] + steps) % 28;
}

const initialTokens = (): BoardTokens => ({
  red: [-1, -1, -1, -1],
  green: [-1, -1, -1, -1],
  yellow: [-1, -1, -1, -1],
  blue: [-1, -1, -1, -1],
});

export const LudoGame: React.FC<{ variant?: string }> = ({ variant }) => {
  const [humanPlayers, setHumanPlayers] = useState<number>(variant === '2p' ? 2 : 1);
  const [tokens, setTokens] = useState<BoardTokens>(initialTokens);
  const [turnIdx, setTurnIdx] = useState<number>(0);
  const [dice, setDice] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);
  const [winner, setWinner] = useState<Color | null>(null);
  const [message, setMessage] = useState('Tap Roll Dice — get 6 to unlock a token!');

  const activeColor = COLORS[turnIdx];
  const isBotTurn = turnIdx >= humanPlayers;

  const canMove = (color: Color, steps: number, roll: number) => {
    if (steps === FINISH) return false;
    if (steps === -1) return roll === 6;
    return steps + roll <= FINISH;
  };

  const applyMove = (color: Color, tokenIdx: number, roll: number) => {
    const next: BoardTokens = {
      red: [...tokens.red] as TokenState,
      green: [...tokens.green] as TokenState,
      yellow: [...tokens.yellow] as TokenState,
      blue: [...tokens.blue] as TokenState,
    };
    const prevSteps = next[color][tokenIdx];
    const nextSteps = prevSteps === -1 ? 0 : prevSteps + roll;
    next[color][tokenIdx] = nextSteps;

    let captured = false;
    const gPos = globalPos(color, nextSteps);
    if (gPos !== null && !SAFE_CELLS.has(gPos)) {
      for (const other of COLORS) {
        if (other === color) continue;
        next[other] = next[other].map((s) => {
          if (globalPos(other, s) === gPos) {
            captured = true;
            return -1;
          }
          return s;
        }) as TokenState;
      }
    }

    setTokens(next);

    if (next[color].every((s) => s === FINISH)) {
      setWinner(color);
      setMessage(`🏆 ${COLOR_LABEL[color]} WINS LUDO!`);
      setDice(null);
      return;
    }

    const extraTurn = roll === 6 || captured || nextSteps === FINISH;
    if (captured) {
      setMessage(`${COLOR_LABEL[color]} captured a token! Extra roll! 🔥`);
    } else if (nextSteps === FINISH) {
      setMessage(`${COLOR_LABEL[color]} brought a token HOME! Extra roll! 🏠`);
    } else if (roll === 6) {
      setMessage(`${COLOR_LABEL[color]} rolled 6 — roll again!`);
    } else {
      setMessage(`${COLOR_LABEL[COLORS[(turnIdx + 1) % 4]]}'s turn`);
    }

    setDice(null);
    if (!extraTurn) {
      setTurnIdx((turnIdx + 1) % 4);
    }
  };

  const rollDice = () => {
    if (rolling || dice !== null || winner) return;
    setRolling(true);
    window.setTimeout(() => {
      const value = Math.floor(Math.random() * 6) + 1;
      setDice(value);
      setRolling(false);
      const movable = tokens[activeColor]
        .map((s, i) => (canMove(activeColor, s, value) ? i : -1))
        .filter((i) => i >= 0);

      if (movable.length === 0) {
        setMessage(`${COLOR_LABEL[activeColor]} rolled ${value} — no move.`);
        window.setTimeout(() => {
          setDice(null);
          setTurnIdx((t) => (t + 1) % 4);
        }, 650);
      } else if (movable.length === 1 && !isBotTurn) {
        setMessage(`${COLOR_LABEL[activeColor]} rolled ${value} — tap token ${movable[0] + 1}`);
      } else {
        setMessage(`${COLOR_LABEL[activeColor]} rolled ${value} — choose a highlighted token`);
      }
    }, 320);
  };

  // Bot turn automation
  useEffect(() => {
    if (!isBotTurn || winner) return;
    if (dice === null && !rolling) {
      const t = window.setTimeout(() => rollDice(), 650);
      return () => window.clearTimeout(t);
    }
    if (dice !== null && !rolling) {
      const movable = tokens[activeColor]
        .map((s, i) => (canMove(activeColor, s, dice) ? i : -1))
        .filter((i) => i >= 0);
      if (movable.length > 0) {
        const t = window.setTimeout(() => {
          // Prefer unlocking or advancing furthest token
          const best = movable.sort((a, b) => tokens[activeColor][b] - tokens[activeColor][a])[0];
          applyMove(activeColor, best, dice);
        }, 550);
        return () => window.clearTimeout(t);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBotTurn, dice, rolling, winner, turnIdx]);

  const reset = () => {
    setTokens(initialTokens());
    setTurnIdx(0);
    setDice(null);
    setWinner(null);
    setRolling(false);
    setMessage('Tap Roll Dice — get 6 to unlock a token!');
  };

  // Render ring progress map for crisp visual Ludo layout
  const ringSlots = Array.from({ length: 28 }, (_, idx) => {
    const occupants: { color: Color; tokenIdx: number }[] = [];
    for (const c of COLORS) {
      tokens[c].forEach((s, ti) => {
        if (globalPos(c, s) === idx) occupants.push({ color: c, tokenIdx: ti });
      });
    }
    return { idx, occupants, isSafe: SAFE_CELLS.has(idx) };
  });

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-md mx-auto px-3 py-2">
      {/* Player mode toggle */}
      <div className="flex items-center justify-between w-full text-xs">
        <div className="flex p-0.5 rounded-xl bg-white/10 font-semibold">
          {[1, 2, 4].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => { setHumanPlayers(n); reset(); }}
              className={`px-2.5 py-1 rounded-lg ${humanPlayers === n ? 'bg-white text-[#0b141a]' : 'text-white/75'}`}
            >
              {n === 1 ? 'vs Bots' : `${n}P`}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 text-white"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset
        </button>
      </div>

      <p className="text-xs font-semibold text-amber-200 text-center min-h-[18px]">{message}</p>

      {/* 4 Player Yards & Tokens */}
      <div className="grid grid-cols-2 gap-2.5 w-full">
        {COLORS.map((c) => {
          const isTurn = activeColor === c && !winner;
          const finishedCount = tokens[c].filter((s) => s === FINISH).length;
          return (
            <div
              key={c}
              style={{
                borderColor: isTurn ? COLOR_HEX[c] : 'rgba(255,255,255,0.12)',
                boxShadow: isTurn ? `0 0 18px -4px ${COLOR_HEX[c]}` : 'none',
              }}
              className="rounded-2xl p-2.5 bg-[#12212b] border-2 transition"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span style={{ background: COLOR_HEX[c] }} className="w-2.5 h-2.5 rounded-full" />
                  {COLOR_LABEL[c]}
                </span>
                <span className="text-[10px] font-bold text-white/75">🏠 {finishedCount}/4</span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {tokens[c].map((steps, ti) => {
                  const movable = isTurn && !isBotTurn && dice !== null && canMove(c, steps, dice);
                  const pct = steps < 0 ? 0 : Math.round((steps / FINISH) * 100);
                  return (
                    <button
                      key={ti}
                      type="button"
                      disabled={!movable}
                      onClick={() => movable && dice !== null && applyMove(c, ti, dice)}
                      style={{
                        background:
                          steps === FINISH
                            ? COLOR_HEX[c]
                            : steps < 0
                              ? 'rgba(255,255,255,0.08)'
                              : `${COLOR_HEX[c]}33`,
                        borderColor: movable ? '#fff' : COLOR_HEX[c],
                      }}
                      className={`h-11 rounded-xl border-2 flex flex-col items-center justify-center text-[10px] font-bold text-white transition ${
                        movable ? 'animate-pulse scale-105 cursor-pointer shadow-lg' : 'opacity-85'
                      }`}
                    >
                      <span>{steps === FINISH ? '🏠' : steps < 0 ? 'OUT' : `${steps}`}</span>
                      {steps >= 0 && steps < FINISH && (
                        <span className="text-[8px] opacity-80">{pct}%</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Shared Ludo Ring Track */}
      <div className="w-full p-2 rounded-2xl bg-[#0e1a22] border border-white/10">
        <p className="text-[10px] text-white/55 font-semibold mb-1.5 text-center">
          Ludo Ring Track (⭐ Safe Zones · Capture sends opponent home!)
        </p>
        <div className="grid grid-cols-7 gap-1">
          {ringSlots.map(({ idx, occupants, isSafe }) => (
            <div
              key={idx}
              className={`h-7 rounded-lg flex items-center justify-center gap-0.5 text-[9px] font-bold relative ${
                isSafe ? 'bg-amber-400/20 border border-amber-300/40' : 'bg-white/5 border border-white/10'
              }`}
            >
              {isSafe && occupants.length === 0 && <span className="text-amber-300 text-[10px]">★</span>}
              {occupants.map((o, k) => (
                <span
                  key={k}
                  style={{ background: COLOR_HEX[o.color] }}
                  className="w-3 h-3 rounded-full border border-white shadow"
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Dice control */}
      <button
        type="button"
        onClick={rollDice}
        disabled={rolling || dice !== null || isBotTurn || Boolean(winner)}
        style={{ background: COLOR_HEX[activeColor] }}
        className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-white font-extrabold text-sm shadow-xl disabled:opacity-50 active:scale-95 transition"
      >
        <Dices className={`w-5 h-5 ${rolling ? 'animate-spin' : ''}`} />
        <span>
          {winner
            ? `${COLOR_LABEL[winner]} Won!`
            : isBotTurn
              ? `${COLOR_LABEL[activeColor]} playing…`
              : dice !== null
                ? `Rolled ${dice} — Pick token`
                : `Roll Dice (${COLOR_LABEL[activeColor]})`}
        </span>
      </button>
    </div>
  );
};
