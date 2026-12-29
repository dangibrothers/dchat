import React from 'react';
import { MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';

interface InstallModalProps {
  isIos: boolean;
  onClose: () => void;
}

export const InstallModal: React.FC<InstallModalProps> = ({ isIos, onClose }) => (
  <div
    role="dialog"
    aria-modal="true"
    className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-4"
  >
    <div className="w-full max-w-sm bg-white dark:bg-[#111b21] rounded-2xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden animate-fade-up">
      <div className="px-5 py-4 bg-[#008069] dark:bg-[#202c33] text-white flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img src="/icon-192.png" alt="Dchat" className="w-8 h-8 rounded-lg" />
          <div>
            <h2 className="font-semibold text-sm">Install Dchat on your phone</h2>
            <p className="text-[11px] text-white/80">Works like a native app · Fullscreen</p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-white/15">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-4 text-sm text-[#111b21] dark:text-[#e9edef]">
        {isIos ? (
          <ol className="space-y-3 text-xs leading-relaxed">
            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#00a884]/15 text-[#00a884] font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <span>
                Tap the <Share className="inline w-3.5 h-3.5 text-[#00a884] mx-0.5" /> <strong>Share</strong> button in Safari at the bottom of your screen.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#00a884]/15 text-[#00a884] font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <span>
                Scroll down and tap <PlusSquare className="inline w-3.5 h-3.5 text-[#00a884] mx-0.5" /> <strong>Add to Home Screen</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#00a884]/15 text-[#00a884] font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <span>
                Tap <strong>Add</strong> — Dchat will appear on your home screen!
              </span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-3 text-xs leading-relaxed">
            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#00a884]/15 text-[#00a884] font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <span>
                Tap the <MoreVertical className="inline w-3.5 h-3.5 text-[#00a884]" /> <strong>Menu</strong> button in Chrome / Edge (top right corner).
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#00a884]/15 text-[#00a884] font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <span>
                Tap <Smartphone className="inline w-3.5 h-3.5 text-[#00a884] mx-0.5" /> <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#00a884]/15 text-[#00a884] font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <span>
                Confirm <strong>Install</strong> — Dchat launches fullscreen with its own app icon!
              </span>
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-[#00a884] hover:bg-[#008069] text-white text-xs font-semibold transition"
        >
          Got it
        </button>
      </div>
    </div>
  </div>
);
