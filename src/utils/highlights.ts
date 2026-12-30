import type { StatusStory } from '../types';

export type StatusKind = 'story' | 'note' | 'post' | 'short';

export interface HighlightItem {
  id: string;
  type: 'text' | 'image' | 'video';
  content: string;
  caption?: string;
  bgColor: string;
  ownerName: string;
  ownerPhoto?: string;
  savedAt: number;
}

export interface HighlightCollection {
  id: string;
  title: string;
  emoji: string;
  color: string;
  items: HighlightItem[];
  createdAt: number;
}

export function getStatusKind(story: Pick<StatusStory, 'type' | 'bgColor'>): StatusKind {
  const bg = story.bgColor || '';
  if (bg.startsWith('note:')) return 'note';
  if (bg.startsWith('post:')) return 'post';
  if (bg.startsWith('short:')) return 'short';
  return 'story';
}

export function getStatusColor(bgColor?: string): string {
  const bg = bgColor || '';
  const colonIdx = bg.indexOf(':');
  const raw = colonIdx >= 0 ? bg.slice(colonIdx + 1) : bg;
  return raw && /^#[0-9a-fA-F]{3,8}$/.test(raw) ? raw : '#008069';
}

export function encodeBgColor(kind: StatusKind, hex: string): string {
  const cleanHex = /^#[0-9a-fA-F]{3,8}$/.test(hex) ? hex : '#008069';
  if (kind === 'story') return cleanHex;
  return `${kind}:${cleanHex}`.slice(0, 32);
}

const highlightsKey = (uid: string) => `dchat_highlights_${uid}`;

export function loadHighlights(uid: string): HighlightCollection[] {
  try {
    const raw = localStorage.getItem(highlightsKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HighlightCollection[]) : [];
  } catch {
    return [];
  }
}

export function saveHighlights(uid: string, list: HighlightCollection[]): void {
  try {
    localStorage.setItem(highlightsKey(uid), JSON.stringify(list));
  } catch {
    throw new Error('Device storage is full. Remove an older highlight item to save more.');
  }
}

export const HIGHLIGHT_EMOJIS = ['✨', '❤️', '🔥', '🌴', '💼', '🎧', '📸', '⭐'];
export const HIGHLIGHT_COLORS = ['#00a884', '#2563eb', '#e11d48', '#f97316', '#7c3aed', '#0d9488'];
