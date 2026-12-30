export type GameCategory = 'all' | 'featured' | 'board' | 'cards' | 'puzzle' | 'arcade' | 'word';

export type GameEngine =
  | 'ludo'
  | 'kaata-zero'
  | 'snake-ladder'
  | 'callbreak'
  | 'minus'
  | 'chess'
  | '2048'
  | 'memory'
  | 'connect4'
  | 'mines'
  | 'whack'
  | 'simon'
  | 'word'
  | 'math'
  | 'rps'
  | 'reaction'
  | 'number-guess'
  | 'slide15';

export interface GameDef {
  id: string;
  name: string;
  emoji: string;
  category: Exclude<GameCategory, 'all' | 'featured'>;
  featured?: boolean;
  engine: GameEngine;
  gradient: string;
  players: string;
  variant?: string;
}

const GRADS = [
  'linear-gradient(135deg, #00a884, #025144)',
  'linear-gradient(135deg, #2563eb, #1e3a8a)',
  'linear-gradient(135deg, #e11d48, #881337)',
  'linear-gradient(135deg, #f97316, #9a3412)',
  'linear-gradient(135deg, #7c3aed, #3b0764)',
  'linear-gradient(135deg, #0891b2, #164e63)',
  'linear-gradient(135deg, #db2777, #831843)',
  'linear-gradient(135deg, #ca8a04, #713f12)',
  'linear-gradient(135deg, #16a34a, #14532d)',
  'linear-gradient(135deg, #4f46e5, #312e81)',
];

const FEATURED_GAMES: GameDef[] = [
  { id: 'ludo', name: 'Ludo Classic', emoji: '🎲', category: 'board', featured: true, engine: 'ludo', gradient: 'linear-gradient(135deg, #ef4444, #f59e0b)', players: '2–4P / Bot' },
  { id: 'kaata-zero', name: 'Kaata Zero', emoji: '⭕', category: 'board', featured: true, engine: 'kaata-zero', gradient: 'linear-gradient(135deg, #00a884, #0284c7)', players: '1–2P / AI' },
  { id: 'snake-ladder', name: 'Snake & Ladder', emoji: '🐍', category: 'board', featured: true, engine: 'snake-ladder', gradient: 'linear-gradient(135deg, #16a34a, #84cc16)', players: '2P / Bot' },
  { id: 'callbreak', name: 'Callbreak', emoji: '♠️', category: 'cards', featured: true, engine: 'callbreak', gradient: 'linear-gradient(135deg, #1e293b, #475569)', players: '4P / Bots' },
  { id: 'minus', name: 'Minus Cards', emoji: '🃏', category: 'cards', featured: true, engine: 'minus', gradient: 'linear-gradient(135deg, #e11d48, #be123c)', players: '4P / Bots' },
  { id: 'chess', name: 'Chess Master', emoji: '♟️', category: 'board', featured: true, engine: 'chess', gradient: 'linear-gradient(135deg, #4f46e5, #1e1b4b)', players: '1–2P / AI' },
];

type SeedSpec = [string, string, string, Exclude<GameCategory, 'all' | 'featured'>, GameEngine, string?];

const EXTRA_SEEDS: SeedSpec[] = [
  // Board & Strategy (18)
  ['connect4-classic', 'Connect 4', '🔴', 'board', 'connect4', 'classic'],
  ['connect4-neon', 'Neon Drop 4', '🔵', 'board', 'connect4', 'neon'],
  ['connect4-gold', 'Gold Discs', '🟡', 'board', 'connect4', 'gold'],
  ['ludo-express', 'Ludo Express', '🎯', 'board', 'ludo', 'express'],
  ['ludo-royal', 'Royal Ludo', '👑', 'board', 'ludo', 'royal'],
  ['ludo-night', 'Night Ludo', '🌙', 'board', 'ludo', 'night'],
  ['xo-pro', 'XO Pro Duel', '❌', 'board', 'kaata-zero', 'hard'],
  ['xo-kids', 'XO Easy Fun', '✨', 'board', 'kaata-zero', 'easy'],
  ['xo-friend', 'XO Pass & Play', '🤝', 'board', 'kaata-zero', '2p'],
  ['saanp-seedhi', 'Saanp Seedhi', '🪜', 'board', 'snake-ladder', 'classic'],
  ['jungle-climb', 'Jungle Climb', '🌴', 'board', 'snake-ladder', 'jungle'],
  ['ladder-rush', 'Ladder Rush', '⚡', 'board', 'snake-ladder', 'rush'],
  ['chess-blitz', 'Chess Blitz', '⏱️', 'board', 'chess', 'blitz'],
  ['chess-duo', 'Chess 2 Player', '🤍', 'board', 'chess', '2p'],
  ['chess-royal', 'Grandmaster Chess', '🏆', 'board', 'chess', 'pro'],
  ['checkers-grid', 'Drop Tactics', '⬛', 'board', 'connect4', 'tactics'],
  ['reversi-disc', 'Disc Flip', '⚪', 'board', 'connect4', 'flip'],
  ['four-row', 'Four In Row', '🟣', 'board', 'connect4', 'row'],

  // Cards & Lucky (18)
  ['callbreak-pro', 'Callbreak Pro', '♣️', 'cards', 'callbreak', 'pro'],
  ['callbreak-royal', 'Spade King', '🂡', 'cards', 'callbreak', 'royal'],
  ['callbreak-night', 'Club Callbreak', '🎴', 'cards', 'callbreak', 'night'],
  ['minus-quick', 'Quick Minus', '➖', 'cards', 'minus', 'quick'],
  ['minus-joker', 'Low Sum Cards', '🎭', 'cards', 'minus', 'low'],
  ['minus-classic', 'Classic Minus', '♥️', 'cards', 'minus', 'classic'],
  ['teen-toss', 'High Low Guess', '⬆️', 'cards', 'number-guess', 'highlow'],
  ['card-flip', 'Card Pairs', '♦️', 'cards', 'memory', 'cards'],
  ['ace-match', 'Ace Memory', '🃁', 'cards', 'memory', 'ace'],
  ['rps-cards', 'Trump Duel', '⚔️', 'cards', 'rps', 'trump'],
  ['lucky-rps', 'Lucky Hand', '🤞', 'cards', 'rps', 'lucky'],
  ['odd-even', 'Odd or Even', '🎲', 'cards', 'rps', 'oddeven'],
  ['hand-cricket', 'Hand Cricket', '🏏', 'cards', 'rps', 'cricket'],
  ['toss-master', 'Coin Toss Pro', '🪙', 'cards', 'rps', 'toss'],
  ['deck-math', 'Card Counter', '🧮', 'cards', 'math', 'cards'],
  ['hearts-match', 'Suite Match', '💗', 'cards', 'memory', 'suits'],
  ['spade-sprint', 'Trump Sprint', '⚡', 'cards', 'callbreak', 'sprint'],
  ['dealer-num', 'Dealer Guess', '🎩', 'cards', 'number-guess', 'dealer'],

  // Puzzle & Brain (24)
  ['2048-classic', '2048 Classic', '🔢', 'puzzle', '2048', 'classic'],
  ['2048-neon', 'Neon 2048', '💎', 'puzzle', '2048', 'neon'],
  ['1024-mini', '1024 Sprint', '🚀', 'puzzle', '2048', 'sprint'],
  ['power-merge', 'Power Merge', '🔋', 'puzzle', '2048', 'merge'],
  ['tile-slide', '15 Puzzle', '🧩', 'puzzle', 'slide15', 'numbers'],
  ['slide-pro', 'Slide Master', '🔲', 'puzzle', 'slide15', 'pro'],
  ['grid-order', 'Grid Order', '📐', 'puzzle', 'slide15', 'grid'],
  ['mines-classic', 'Minesweeper', '💣', 'puzzle', 'mines', 'classic'],
  ['mines-mini', 'Mini Defuse', '🧨', 'puzzle', 'mines', 'mini'],
  ['mines-pro', 'Bomb Hunter', '🕵️', 'puzzle', 'mines', 'pro'],
  ['safe-grid', 'Safe Tiles', '🛡️', 'puzzle', 'mines', 'safe'],
  ['mem-emoji', 'Emoji Match', '😎', 'puzzle', 'memory', 'emoji'],
  ['mem-animals', 'Animal Match', '🦁', 'puzzle', 'memory', 'animals'],
  ['mem-fruits', 'Fruit Pairs', '🍓', 'puzzle', 'memory', 'fruits'],
  ['mem-space', 'Space Memory', '🪐', 'puzzle', 'memory', 'space'],
  ['mem-flags', 'Travel Match', '✈️', 'puzzle', 'memory', 'travel'],
  ['mem-food', 'Foodie Flip', '🍕', 'puzzle', 'memory', 'food'],
  ['mem-sport', 'Sports Flip', '⚽', 'puzzle', 'memory', 'sports'],
  ['mem-gems', 'Gem Finder', '💠', 'puzzle', 'memory', 'gems'],
  ['simon-classic', 'Simon Says', '🟢', 'puzzle', 'simon', 'classic'],
  ['simon-fast', 'Color Echo', '🌈', 'puzzle', 'simon', 'fast'],
  ['simon-night', 'Glow Beat', '🎵', 'puzzle', 'simon', 'glow'],
  ['logic-math', 'Brain Math', '🧠', 'puzzle', 'math', 'brain'],
  ['iq-num', 'Secret Code', '🔐', 'puzzle', 'number-guess', 'code'],

  // Arcade & Reflex (22)
  ['whack-mole', 'Whack-a-Mole', '🐹', 'arcade', 'whack', 'mole'],
  ['bug-zap', 'Bug Zapper', '🪲', 'arcade', 'whack', 'bug'],
  ['star-tap', 'Star Catcher', '⭐', 'arcade', 'whack', 'star'],
  ['balloon-pop', 'Balloon Pop', '🎈', 'arcade', 'whack', 'balloon'],
  ['ghost-bonk', 'Ghost Tap', '👻', 'arcade', 'whack', 'ghost'],
  ['coin-grab', 'Coin Rush', '💰', 'arcade', 'whack', 'coin'],
  ['meteor-tap', 'Meteor Tap', '☄️', 'arcade', 'whack', 'meteor'],
  ['fish-tap', 'Splash Tap', '🐠', 'arcade', 'whack', 'fish'],
  ['ninja-hit', 'Target Blitz', '🎯', 'arcade', 'whack', 'target'],
  ['rocket-tap', 'Rocket Tap', '🛸', 'arcade', 'whack', 'rocket'],
  ['react-flash', 'Flash Reflex', '⚡', 'arcade', 'reaction', 'flash'],
  ['react-green', 'Green Light', '🟩', 'arcade', 'reaction', 'green'],
  ['react-duel', 'Quick Draw', '🤠', 'arcade', 'reaction', 'duel'],
  ['react-sprint', 'Speed Check', '🏎️', 'arcade', 'reaction', 'sprint'],
  ['react-beat', 'Tap Beat', '🥁', 'arcade', 'reaction', 'beat'],
  ['react-laser', 'Laser Trigger', '🔴', 'arcade', 'reaction', 'laser'],
  ['rps-turbo', 'Turbo RPS', '✌️', 'arcade', 'rps', 'turbo'],
  ['math-turbo', 'Math Dash', '🏃', 'arcade', 'math', 'dash'],
  ['simon-arcade', 'Light Panic', '💡', 'arcade', 'simon', 'panic'],
  ['mine-rush', 'Mine Dash', '💥', 'arcade', 'mines', 'rush'],
  ['merge-dash', 'Merge Blitz', '🔥', 'arcade', '2048', 'blitz'],
  ['num-race', 'Digit Sprint', '🎰', 'arcade', 'number-guess', 'sprint'],

  // Word, Quiz & Casual (20)
  ['word-mix', 'Word Scramble', '🔤', 'word', 'word', 'general'],
  ['word-cricket', 'Cricket Words', '🏏', 'word', 'word', 'cricket'],
  ['word-india', 'India Cities', '🇮🇳', 'word', 'word', 'cities'],
  ['word-animals', 'Wild Words', '🐯', 'word', 'word', 'animals'],
  ['word-food', 'Snack Spell', '🍔', 'word', 'word', 'food'],
  ['word-tech', 'Tech Spell', '💻', 'word', 'word', 'tech'],
  ['word-nature', 'Nature Quiz', '🌿', 'word', 'word', 'nature'],
  ['word-space', 'Galaxy Words', '🚀', 'word', 'word', 'space'],
  ['word-sports', 'Sports Spell', '🏀', 'word', 'word', 'sports'],
  ['word-colors', 'Color Words', '🎨', 'word', 'word', 'colors'],
  ['math-plus', 'Quick Plus', '➕', 'word', 'math', 'plus'],
  ['math-minus', 'Quick Minus', '➖', 'word', 'math', 'minus'],
  ['math-times', 'Table Hero', '✖️', 'word', 'math', 'times'],
  ['math-mix', 'Math Master', '📊', 'word', 'math', 'mix'],
  ['math-duel', 'Calc Duel', '🏆', 'word', 'math', 'duel'],
  ['guess-100', 'Guess 1–100', '❓', 'word', 'number-guess', '100'],
  ['guess-50', 'Guess 1–50', '🎯', 'word', 'number-guess', '50'],
  ['guess-500', 'Mega Guess', '🌟', 'word', 'number-guess', '500'],
  ['rps-classic', 'Stone Paper', '✊', 'word', 'rps', 'classic'],
  ['memory-word', 'Icon Recall', '🔔', 'word', 'memory', 'icons'],
];

const EXTRA_GAMES: GameDef[] = EXTRA_SEEDS.map(([id, name, emoji, category, engine, variant], idx) => ({
  id,
  name,
  emoji,
  category,
  engine,
  variant,
  gradient: GRADS[(idx + 1) % GRADS.length],
  players:
    engine === 'ludo' || engine === 'snake-ladder' || engine === 'kaata-zero' || engine === 'chess' || engine === 'connect4'
      ? '1–2P / AI'
      : engine === 'callbreak' || engine === 'minus'
        ? '4P / Bots'
        : 'Solo / Invite',
}));

export const GAMES_CATALOG: GameDef[] = [...FEATURED_GAMES, ...EXTRA_GAMES]; // 108 games

export const GAME_CATEGORIES: { id: GameCategory; label: string }[] = [
  { id: 'all', label: 'All (108)' },
  { id: 'featured', label: 'Popular' },
  { id: 'board', label: 'Board' },
  { id: 'cards', label: 'Cards' },
  { id: 'puzzle', label: 'Puzzle' },
  { id: 'arcade', label: 'Arcade' },
  { id: 'word', label: 'Word & Quiz' },
];
