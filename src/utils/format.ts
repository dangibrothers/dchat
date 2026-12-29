import type { DisappearingTimer } from '../types';

export function formatTime(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatChatListTime(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return formatTime(ts);

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatLastSeen(online?: boolean, lastSeen?: number): string {
  if (online) return 'online';
  if (!lastSeen) return 'offline';
  const diffSec = Math.max(0, Math.floor((Date.now() - lastSeen) / 1000));
  if (diffSec < 60) return 'last seen just now';
  if (diffSec < 3600) return `last seen ${Math.floor(diffSec / 60)}m ago`;
  const d = new Date(lastSeen);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return `last seen today at ${formatTime(lastSeen)}`;
  }
  return `last seen ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${formatTime(lastSeen)}`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const DISAPPEARING_OPTIONS: Array<{ value: DisappearingTimer; label: string }> = [
  { value: 0, label: 'Off' },
  { value: 30, label: '30 seconds' },
  { value: 300, label: '5 minutes' },
  { value: 3600, label: '1 hour' },
  { value: 86400, label: '24 hours' },
  { value: 604800, label: '7 days' },
];

export function formatTimerLabel(timer: DisappearingTimer): string {
  return DISAPPEARING_OPTIONS.find((o) => o.value === timer)?.label || 'Off';
}

export function getInitials(name?: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_COLORS = [
  '#008069',
  '#025144',
  '#0b7a75',
  '#1f6f8b',
  '#2c5f2d',
  '#3b6978',
  '#5c6f68',
  '#7c5233',
];

export function getAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function getPairId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

export function getDayDividerLabel(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * Synthesizes a clean incoming call ringtone using Web Audio API (no external audio files needed).
 */
export class RingtonePlayer {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;

  start() {
    this.stop();
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      const playBurst = () => {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        [523.25, 659.25].forEach((freq, i) => {
          if (!this.ctx) return;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + i * 0.16);
          gain.gain.setValueAtTime(0.001, now + i * 0.16);
          gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.16 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.42);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now + i * 0.16);
          osc.stop(now + i * 0.16 + 0.45);
        });
      };
      playBurst();
      this.timer = window.setInterval(playBurst, 2200);
    } catch {
      // Autoplay policies may block audio until user gesture
    }
  }

  stop() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
export const STATUS_COLORS = [
  '#008069',
  '#0b3c49',
  '#1f6f8b',
  '#2c5f2d',
  '#5d4037',
  '#37474f',
  '#8c3b4a',
  '#025144',
];
