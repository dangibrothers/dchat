import React, { useMemo, useState } from 'react';
import { Gamepad2, Search, X } from 'lucide-react';
import {
  GAME_CATEGORIES,
  GAMES_CATALOG,
  type GameCategory,
  type GameDef,
} from '../data/gamesCatalog';

interface GamesHubModalProps {
  onSelectGame: (game: GameDef) => void;
  onClose: () => void;
}

export const GamesHubModal: React.FC<GamesHubModalProps> = ({ onSelectGame, onClose }) => {
  const [category, setCategory] = useState<GameCategory>('all');
  const [query, setQuery] = useState('');

  const featured = useMemo(() => GAMES_CATALOG.filter((g) => g.featured), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAMES_CATALOG.filter((g) => {
      const catOk =
        category === 'all' ? true : category === 'featured' ? Boolean(g.featured) : g.category === category;
      const qOk = !q || g.name.toLowerCase().includes(q) || g.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [category, query]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[55] bg-[#f0f2f5] dark:bg-[#0b141a] flex flex-col overflow-hidden animate-fade-up"
    >
      {/* Header */}
      <header className="px-4 py-3.5 pt-safe dc-bg-gradient text-white flex items-center justify-between gap-3 shrink-0 shadow-md">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center">
            <Gamepad2 className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-base font-extrabold leading-tight">Dchat Games</h2>
            <p className="text-[11px] text-white/85">{GAMES_CATALOG.length}+ playable games</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close games"
          className="p-2 rounded-full hover:bg-white/15 transition"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Search & Category Pills */}
      <div className="px-3 py-2.5 bg-white dark:bg-[#111b21] border-b border-[#e9edef] dark:border-[#222d34] space-y-2.5 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-[#8696a0] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Ludo, Chess, Callbreak, Minus, 2048…"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] placeholder-[#8696a0] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {GAME_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                category === c.id
                  ? 'dc-bg-primary text-white shadow-sm'
                  : 'bg-[#f0f2f5] dark:bg-[#202c33] text-[#54656f] dark:text-[#aebac1]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Catalog */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-5 pb-safe">
        {category === 'all' && !query.trim() && (
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#54656f] dark:text-[#8696a0] px-1">
              Top Classics
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {featured.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectGame(g)}
                  style={{ background: g.gradient }}
                  className="p-4 rounded-3xl text-white text-left shadow-lg flex flex-col justify-between min-h-[112px] dc-card-hover active:scale-95 transition"
                >
                  <span className="text-3xl">{g.emoji}</span>
                  <div>
                    <p className="font-extrabold text-sm leading-tight">{g.name}</p>
                    <p className="text-[10px] text-white/85 mt-0.5">{g.players}</p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#54656f] dark:text-[#8696a0]">
              All Games ({filtered.length})
            </h3>
          </div>

          {filtered.length === 0 ? (
            <p className="text-center text-sm text-[#667781] dark:text-[#8696a0] py-12">
              No games found for "{query}".
            </p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5">
              {filtered.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectGame(g)}
                  className="p-3 rounded-2xl bg-white dark:bg-[#1a252c] border border-[#e9edef] dark:border-[#24323a] shadow-sm flex flex-col items-center text-center gap-1.5 dc-card-hover active:scale-95 transition"
                >
                  <span
                    style={{ background: g.gradient }}
                    className="w-11 h-11 rounded-2xl flex items-center justify-center text-2xl shadow"
                  >
                    {g.emoji}
                  </span>
                  <p className="text-[11px] font-bold text-[#111b21] dark:text-[#e9edef] leading-tight line-clamp-2">
                    {g.name}
                  </p>
                  <span className="text-[9px] text-[#667781] dark:text-[#8696a0] capitalize">
                    {g.category}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
