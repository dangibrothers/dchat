import type React from 'react';

export interface WallpaperPreset {
  id: string;
  name: string;
  lightStyle: React.CSSProperties;
  darkStyle: React.CSSProperties;
  swatchLight: string;
  swatchDark: string;
}

export interface ChatWallpaperConfig {
  type: 'preset' | 'image';
  presetId?: string;
  dataUrl?: string;
}

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  {
    id: 'default',
    name: 'Default',
    lightStyle: {},
    darkStyle: {},
    swatchLight: 'linear-gradient(135deg, #ece6dc 0%, #dfefe9 100%)',
    swatchDark: 'linear-gradient(135deg, #0b141a 0%, #102a27 100%)',
  },
  {
    id: 'pattern',
    name: 'Pattern',
    lightStyle: {
      backgroundColor: '#e9edea',
      backgroundImage:
        'repeating-linear-gradient(45deg, color-mix(in srgb, var(--dc-primary) 9%, transparent) 0 2px, transparent 2px 18px), repeating-linear-gradient(-45deg, color-mix(in srgb, var(--dc-dark) 7%, transparent) 0 2px, transparent 2px 18px)',
    },
    darkStyle: {
      backgroundColor: '#0c151b',
      backgroundImage:
        'repeating-linear-gradient(45deg, color-mix(in srgb, var(--dc-primary) 11%, transparent) 0 2px, transparent 2px 18px), repeating-linear-gradient(-45deg, rgba(255,255,255,0.03) 0 2px, transparent 2px 18px)',
    },
    swatchLight: 'repeating-linear-gradient(45deg, #d7ebe3 0 6px, #e9edea 6px 12px)',
    swatchDark: 'repeating-linear-gradient(45deg, #16302d 0 6px, #0c151b 6px 12px)',
  },
  {
    id: 'mint',
    name: 'Mint Glow',
    lightStyle: {
      backgroundImage: 'linear-gradient(160deg, #d4f5e9 0%, #e6faf6 50%, #cde9f7 100%)',
    },
    darkStyle: {
      backgroundImage: 'linear-gradient(160deg, #082420 0%, #0b1f29 55%, #09131c 100%)',
    },
    swatchLight: 'linear-gradient(135deg, #a7f3d0 0%, #bae6fd 100%)',
    swatchDark: 'linear-gradient(135deg, #064e3b 0%, #0c4a6e 100%)',
  },
  {
    id: 'ocean',
    name: 'Ocean',
    lightStyle: {
      backgroundImage: 'linear-gradient(160deg, #cfe8ff 0%, #e0f2fe 50%, #e2e8ff 100%)',
    },
    darkStyle: {
      backgroundImage: 'linear-gradient(160deg, #0a1f3d 0%, #0d2238 55%, #11162f 100%)',
    },
    swatchLight: 'linear-gradient(135deg, #7dd3fc 0%, #a5b4fc 100%)',
    swatchDark: 'linear-gradient(135deg, #0c4a6e 0%, #312e81 100%)',
  },
  {
    id: 'sunset',
    name: 'Sunset',
    lightStyle: {
      backgroundImage: 'linear-gradient(160deg, #ffe4cc 0%, #ffd6e0 52%, #f9e6ff 100%)',
    },
    darkStyle: {
      backgroundImage: 'linear-gradient(160deg, #331919 0%, #2a1426 52%, #191326 100%)',
    },
    swatchLight: 'linear-gradient(135deg, #fdba74 0%, #f9a8d4 100%)',
    swatchDark: 'linear-gradient(135deg, #7c2d12 0%, #831843 100%)',
  },
  {
    id: 'lavender',
    name: 'Lavender',
    lightStyle: {
      backgroundImage: 'linear-gradient(160deg, #ede9fe 0%, #f3e8ff 50%, #fce7f3 100%)',
    },
    darkStyle: {
      backgroundImage: 'linear-gradient(160deg, #1f1636 0%, #241432 50%, #1a1122 100%)',
    },
    swatchLight: 'linear-gradient(135deg, #c4b5fd 0%, #f5d0fe 100%)',
    swatchDark: 'linear-gradient(135deg, #4c1d95 0%, #701a75 100%)',
  },
  {
    id: 'night',
    name: 'Night Sky',
    lightStyle: {
      backgroundColor: '#1e293b',
      backgroundImage:
        'radial-gradient(circle at 20% 20%, rgba(255,255,255,0.22) 1px, transparent 1.5px), radial-gradient(circle at 75% 35%, rgba(255,255,255,0.18) 1px, transparent 1.5px), linear-gradient(180deg, #1e293b 0%, #0f172a 100%)',
      backgroundSize: '110px 110px, 140px 140px, 100% 100%',
    },
    darkStyle: {
      backgroundColor: '#070b14',
      backgroundImage:
        'radial-gradient(circle at 20% 20%, rgba(255,255,255,0.28) 1px, transparent 1.5px), radial-gradient(circle at 75% 35%, rgba(255,255,255,0.2) 1px, transparent 1.5px), linear-gradient(180deg, #0b132b 0%, #050811 100%)',
      backgroundSize: '110px 110px, 140px 140px, 100% 100%',
    },
    swatchLight: 'linear-gradient(135deg, #334155 0%, #0f172a 100%)',
    swatchDark: 'linear-gradient(135deg, #1e1b4b 0%, #020617 100%)',
  },
  {
    id: 'solid',
    name: 'Minimal',
    lightStyle: { backgroundColor: '#f3f4f6', backgroundImage: 'none' },
    darkStyle: { backgroundColor: '#0f171d', backgroundImage: 'none' },
    swatchLight: '#e5e7eb',
    swatchDark: '#162129',
  },
];

const GLOBAL_KEY = 'dchat_wallpaper_global';
const chatKey = (chatId: string) => `dchat_wallpaper_chat_${chatId}`;

export function loadChatWallpaper(chatId: string): ChatWallpaperConfig {
  try {
    const perChat = localStorage.getItem(chatKey(chatId));
    if (perChat) return JSON.parse(perChat) as ChatWallpaperConfig;
    const global = localStorage.getItem(GLOBAL_KEY);
    if (global) return JSON.parse(global) as ChatWallpaperConfig;
  } catch {
    // ignore storage errors
  }
  return { type: 'preset', presetId: 'default' };
}

export function saveChatWallpaper(
  chatId: string,
  config: ChatWallpaperConfig,
  scope: 'chat' | 'all'
): void {
  try {
    const serialized = JSON.stringify(config);
    if (scope === 'all') {
      localStorage.setItem(GLOBAL_KEY, serialized);
      localStorage.removeItem(chatKey(chatId));
    } else {
      localStorage.setItem(chatKey(chatId), serialized);
    }
  } catch {
    throw new Error('Could not save wallpaper (image may be too large for device storage).');
  }
}

export function resetChatWallpaper(chatId: string, scope: 'chat' | 'all'): void {
  try {
    if (scope === 'all') {
      localStorage.removeItem(GLOBAL_KEY);
    }
    localStorage.removeItem(chatKey(chatId));
  } catch {
    // ignore
  }
}

export function getWallpaperStyle(
  config: ChatWallpaperConfig,
  isDark: boolean
): { style: React.CSSProperties; useDefaultClass: boolean; isCustomImage: boolean } {
  if (config.type === 'image' && config.dataUrl) {
    return {
      useDefaultClass: false,
      isCustomImage: true,
      style: {
        backgroundImage: `linear-gradient(${isDark ? 'rgba(11,20,26,0.45), rgba(11,20,26,0.45)' : 'rgba(255,255,255,0.18), rgba(255,255,255,0.18)'}), url("${config.dataUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      },
    };
  }
  const preset = WALLPAPER_PRESETS.find((p) => p.id === (config.presetId || 'default'));
  if (!preset || preset.id === 'default') {
    return { useDefaultClass: true, isCustomImage: false, style: {} };
  }
  return {
    useDefaultClass: false,
    isCustomImage: false,
    style: isDark ? preset.darkStyle : preset.lightStyle,
  };
}
