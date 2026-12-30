import React, { useState } from 'react';
import { Check, Image as ImageIcon, RotateCcw, Upload, X } from 'lucide-react';
import { stripImageExif } from '../utils/stripExif';
import {
  getWallpaperStyle,
  resetChatWallpaper,
  saveChatWallpaper,
  WALLPAPER_PRESETS,
  type ChatWallpaperConfig,
} from '../utils/wallpapers';

interface WallpaperModalProps {
  chatId: string;
  current: ChatWallpaperConfig;
  isDark: boolean;
  onChange: (cfg: ChatWallpaperConfig) => void;
  onClose: () => void;
}

export const WallpaperModal: React.FC<WallpaperModalProps> = ({
  chatId,
  current,
  isDark,
  onChange,
  onClose,
}) => {
  const [draft, setDraft] = useState<ChatWallpaperConfig>(current);
  const [scope, setScope] = useState<'chat' | 'all'>('chat');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const previewInfo = getWallpaperStyle(draft, isDark);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const { dataUrl } = await stripImageExif(file, {
        maxDimension: 1280,
        quality: 0.72,
      });
      setDraft({ type: 'image', dataUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image.');
    } finally {
      setBusy(false);
    }
  };

  const handleApply = () => {
    setError('');
    try {
      saveChatWallpaper(chatId, draft, scope);
      onChange(draft);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save wallpaper.');
    }
  };

  const handleReset = () => {
    resetChatWallpaper(chatId, scope);
    const def: ChatWallpaperConfig = { type: 'preset', presetId: 'default' };
    setDraft(def);
    onChange(def);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#111b21] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden animate-fade-up"
      >
        <div className="px-5 py-4 dc-bg-gradient text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
              <ImageIcon className="w-4 h-4" />
            </span>
            <div>
              <h2 className="font-semibold text-base leading-tight">Chat Wallpaper</h2>
              <p className="text-[11px] text-white/80">Choose a background or photo</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallpaper picker"
            className="p-1.5 rounded-full hover:bg-white/15 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 pb-safe max-h-[82vh] overflow-y-auto">
          {/* Live mini preview */}
          <div
            style={previewInfo.style}
            className={`rounded-2xl p-3.5 space-y-2 border border-[#e9edef] dark:border-[#222d34] shadow-inner ${
              previewInfo.useDefaultClass ? 'chat-wallpaper-light dark:chat-wallpaper-dark' : ''
            }`}
          >
            <div className="flex justify-start">
              <span className="px-3 py-1.5 rounded-2xl rounded-tl-sm bg-white dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] text-xs shadow-sm">
                Hey! How does this look?
              </span>
            </div>
            <div className="flex justify-end">
              <span className="px-3 py-1.5 rounded-2xl rounded-tr-sm dc-bubble-out text-[#111b21] dark:text-[#e9edef] text-xs shadow-sm">
                Super clean!
              </span>
            </div>
          </div>

          {/* Preset Grid */}
          <div className="grid grid-cols-4 gap-2.5">
            {WALLPAPER_PRESETS.map((p) => {
              const active = draft.type === 'preset' && (draft.presetId || 'default') === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setDraft({ type: 'preset', presetId: p.id })}
                  className="flex flex-col items-center gap-1 group"
                >
                  <span
                    style={{ background: isDark ? p.swatchDark : p.swatchLight }}
                    className={`w-full h-14 rounded-2xl flex items-center justify-center shadow-sm border border-black/10 dark:border-white/10 transition group-hover:scale-[1.03] group-active:scale-95 ${
                      active
                        ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#111b21] dc-border-primary'
                        : ''
                    }`}
                  >
                    {active && (
                      <span className="w-6 h-6 rounded-full dc-bg-primary text-white flex items-center justify-center shadow">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    )}
                  </span>
                  <span
                    className={`text-[10px] truncate w-full text-center ${
                      active
                        ? 'dc-text-dark font-semibold'
                        : 'text-[#667781] dark:text-[#8696a0] font-medium'
                    }`}
                  >
                    {p.name}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Upload custom photo */}
          <label className="w-full py-2.5 px-4 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] hover:opacity-90 flex items-center justify-center gap-2 text-xs font-semibold text-[#111b21] dark:text-[#e9edef] cursor-pointer transition active:scale-[0.99]">
            <Upload className="w-4 h-4 dc-text-primary" />
            <span>{busy ? 'Preparing photo…' : draft.type === 'image' ? 'Change photo' : 'Choose photo from device'}</span>
            <input type="file" accept="image/*" className="hidden" onChange={handleUpload} />
          </label>

          {/* Scope selector */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[#54656f] dark:text-[#8696a0] font-medium">Apply to</span>
            <div className="flex items-center gap-1 bg-[#f0f2f5] dark:bg-[#202c33] p-0.5 rounded-full">
              {([
                { id: 'chat', label: 'This chat' },
                { id: 'all', label: 'All chats' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`px-3 py-1 rounded-full font-semibold transition ${
                    scope === opt.id
                      ? 'dc-bg-primary text-white shadow-sm'
                      : 'text-[#667781] dark:text-[#8696a0]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div role="alert" className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleReset}
              className="px-3.5 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-xs font-semibold text-[#54656f] dark:text-[#aebac1] inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={busy}
              className="flex-1 py-2.5 rounded-xl dc-bg-primary text-white text-sm font-semibold disabled:opacity-60 transition active:scale-[0.99]"
            >
              Set Wallpaper
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
