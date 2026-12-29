export type ThemeId =
  | 'emerald'
  | 'ocean'
  | 'cobalt'
  | 'teal'
  | 'forest'
  | 'amber'
  | 'sunset'
  | 'crimson'
  | 'rose'
  | 'slate';

export interface ThemeSpec {
  id: ThemeId;
  name: string;
  primary: string;
  dark: string;
  deep: string;
  soft: string;
  softDark: string;
  bubbleOutLight: string;
  bubbleOutDark: string;
  swatch: string;
}

export const MESSENGER_THEMES: ThemeSpec[] = [
  {
    id: 'emerald',
    name: 'Emerald',
    primary: '#00a884',
    dark: '#008069',
    deep: '#025144',
    soft: '#e7f8f3',
    softDark: 'rgba(0, 168, 132, 0.2)',
    bubbleOutLight: '#d9fdd3',
    bubbleOutDark: '#005c4b',
    swatch: 'linear-gradient(135deg, #025144 0%, #00a884 100%)',
  },
  {
    id: 'ocean',
    name: 'Ocean',
    primary: '#0ea5e9',
    dark: '#0284c7',
    deep: '#075985',
    soft: '#e0f2fe',
    softDark: 'rgba(14, 165, 233, 0.2)',
    bubbleOutLight: '#d8f1ff',
    bubbleOutDark: '#0b4a6f',
    swatch: 'linear-gradient(135deg, #075985 0%, #38bdf8 100%)',
  },
  {
    id: 'cobalt',
    name: 'Cobalt',
    primary: '#2563eb',
    dark: '#1d4ed8',
    deep: '#1e3a8a',
    soft: '#dbeafe',
    softDark: 'rgba(37, 99, 235, 0.22)',
    bubbleOutLight: '#dbeafe',
    bubbleOutDark: '#1e3a8a',
    swatch: 'linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)',
  },
  {
    id: 'teal',
    name: 'Teal',
    primary: '#0d9488',
    dark: '#0f766e',
    deep: '#115e59',
    soft: '#ccfbf1',
    softDark: 'rgba(13, 148, 136, 0.22)',
    bubbleOutLight: '#ccf7f0',
    bubbleOutDark: '#115e59',
    swatch: 'linear-gradient(135deg, #115e59 0%, #2dd4bf 100%)',
  },
  {
    id: 'forest',
    name: 'Forest',
    primary: '#16a34a',
    dark: '#15803d',
    deep: '#14532d',
    soft: '#dcfce7',
    softDark: 'rgba(22, 163, 74, 0.2)',
    bubbleOutLight: '#d7f9e2',
    bubbleOutDark: '#14532d',
    swatch: 'linear-gradient(135deg, #14532d 0%, #22c55e 100%)',
  },
  {
    id: 'amber',
    name: 'Amber',
    primary: '#d97706',
    dark: '#b45309',
    deep: '#78350f',
    soft: '#fef3c7',
    softDark: 'rgba(217, 119, 6, 0.22)',
    bubbleOutLight: '#fef0c7',
    bubbleOutDark: '#78350f',
    swatch: 'linear-gradient(135deg, #78350f 0%, #f59e0b 100%)',
  },
  {
    id: 'sunset',
    name: 'Sunset',
    primary: '#f97316',
    dark: '#ea580c',
    deep: '#9a3412',
    soft: '#ffedd5',
    softDark: 'rgba(249, 115, 22, 0.2)',
    bubbleOutLight: '#ffebd6',
    bubbleOutDark: '#7c2d12',
    swatch: 'linear-gradient(135deg, #9a3412 0%, #fb923c 100%)',
  },
  {
    id: 'crimson',
    name: 'Crimson',
    primary: '#dc2626',
    dark: '#b91c1c',
    deep: '#7f1d1d',
    soft: '#fee2e2',
    softDark: 'rgba(220, 38, 38, 0.22)',
    bubbleOutLight: '#fee2e2',
    bubbleOutDark: '#7f1d1d',
    swatch: 'linear-gradient(135deg, #7f1d1d 0%, #ef4444 100%)',
  },
  {
    id: 'rose',
    name: 'Rose',
    primary: '#e11d48',
    dark: '#be123c',
    deep: '#881337',
    soft: '#ffe4e6',
    softDark: 'rgba(225, 29, 72, 0.2)',
    bubbleOutLight: '#ffe0e8',
    bubbleOutDark: '#6b1230',
    swatch: 'linear-gradient(135deg, #881337 0%, #f43f5e 100%)',
  },
  {
    id: 'slate',
    name: 'Slate',
    primary: '#475569',
    dark: '#334155',
    deep: '#0f172a',
    soft: '#e2e8f0',
    softDark: 'rgba(100, 116, 139, 0.26)',
    bubbleOutLight: '#e2e8f0',
    bubbleOutDark: '#1e293b',
    swatch: 'linear-gradient(135deg, #0f172a 0%, #64748b 100%)',
  },
];

const THEME_KEY = 'dchat_accent_theme';

export function getSavedThemeId(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === 'sky') return 'teal';
    if (raw && MESSENGER_THEMES.some((t) => t.id === raw)) return raw as ThemeId;
  } catch {
    // ignore
  }
  return 'emerald';
}

export function applyTheme(themeId: ThemeId): void {
  const theme = MESSENGER_THEMES.find((t) => t.id === themeId) || MESSENGER_THEMES[0];
  const root = document.documentElement;
  root.style.setProperty('--dc-primary', theme.primary);
  root.style.setProperty('--dc-dark', theme.dark);
  root.style.setProperty('--dc-deep', theme.deep);
  root.style.setProperty('--dc-soft', theme.soft);
  root.style.setProperty('--dc-soft-dark', theme.softDark);
  root.style.setProperty('--dc-bubble-out-light', theme.bubbleOutLight);
  root.style.setProperty('--dc-bubble-out-dark', theme.bubbleOutDark);
  try {
    localStorage.setItem(THEME_KEY, theme.id);
  } catch {
    // ignore
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.dark);
}
