export type ThemeId = 'emerald' | 'ocean' | 'sunset' | 'rose' | 'forest' | 'sky';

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
    swatch: 'linear-gradient(135deg, #075985 0%, #0ea5e9 100%)',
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
    swatch: 'linear-gradient(135deg, #9a3412 0%, #f97316 100%)',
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
    swatch: 'linear-gradient(135deg, #881337 0%, #e11d48 100%)',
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
    id: 'sky',
    name: 'Teal',
    primary: '#14b8a6',
    dark: '#0f766e',
    deep: '#115e59',
    soft: '#ccfbf1',
    softDark: 'rgba(20, 184, 166, 0.2)',
    bubbleOutLight: '#d0fbf4',
    bubbleOutDark: '#115e59',
    swatch: 'linear-gradient(135deg, #115e59 0%, #2dd4bf 100%)',
  },
];

const THEME_KEY = 'dchat_accent_theme';

export function getSavedThemeId(): ThemeId {
  try {
    const val = localStorage.getItem(THEME_KEY) as ThemeId | null;
    if (val && MESSENGER_THEMES.some((t) => t.id === val)) return val;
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
  // Keep mobile browser status bar synced to theme color
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.dark);
}
