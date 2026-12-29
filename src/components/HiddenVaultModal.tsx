import React, { useEffect, useState } from 'react';
import { Delete, Eye, EyeOff, Lock, ShieldCheck, Unlock, X } from 'lucide-react';
import type { ChatThread } from '../types';
import { formatChatListTime } from '../utils/format';
import { Avatar } from './Avatar';

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`dchat_vault:${text}`));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getVaultPinKey(uid: string): string {
  return `dchat_vault_pin_${uid}`;
}

export function hasVaultPin(uid: string): boolean {
  try {
    return Boolean(localStorage.getItem(getVaultPinKey(uid)));
  } catch {
    return false;
  }
}

interface HiddenVaultModalProps {
  uid: string;
  hiddenThreads: ChatThread[];
  /** 'unlock' opens the vault to view hidden chats; 'setup' forces setting a new PIN; 'hide-confirm' unlocks/sets PIN then hides a chat */
  mode?: 'unlock' | 'setup' | 'change';
  onOpenChat: (chatId: string) => void;
  onUnhideChat: (chatId: string) => void;
  onPinReady?: () => void;
  onClose: () => void;
}

export const HiddenVaultModal: React.FC<HiddenVaultModalProps> = ({
  uid,
  hiddenThreads,
  mode = 'unlock',
  onOpenChat,
  onUnhideChat,
  onPinReady,
  onClose,
}) => {
  const existingHash = (() => {
    try {
      return localStorage.getItem(getVaultPinKey(uid)) || '';
    } catch {
      return '';
    }
  })();

  const [step, setStep] = useState<'verify' | 'create' | 'confirm' | 'vault'>(() => {
    if (mode === 'setup' || !existingHash) return 'create';
    if (mode === 'change') return 'verify';
    return 'verify';
  });

  const [digits, setDigits] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState('');
  const [shaking, setShaking] = useState(false);

  const triggerShake = (msg: string) => {
    setError(msg);
    setShaking(true);
    setDigits('');
    if (navigator.vibrate) navigator.vibrate([70, 50, 70]);
    window.setTimeout(() => setShaking(false), 450);
  };

  useEffect(() => {
    if (digits.length !== 4) return;
    let cancelled = false;

    const handleComplete = async () => {
      if (step === 'verify') {
        const hash = await sha256(digits);
        if (cancelled) return;
        if (hash === existingHash) {
          setError('');
          setDigits('');
          if (mode === 'change') {
            setStep('create');
          } else {
            onPinReady?.();
            setStep('vault');
          }
        } else {
          triggerShake('Wrong PIN. Try again.');
        }
      } else if (step === 'create') {
        setFirstPin(digits);
        setDigits('');
        setError('');
        setStep('confirm');
      } else if (step === 'confirm') {
        if (digits === firstPin) {
          const hash = await sha256(digits);
          try {
            localStorage.setItem(getVaultPinKey(uid), hash);
          } catch {
            // ignore storage restriction
          }
          setError('');
          setDigits('');
          if (onPinReady) {
            onPinReady();
            onClose();
          } else {
            setStep('vault');
          }
        } else {
          setStep('create');
          setFirstPin('');
          triggerShake('PINs did not match. Start over.');
        }
      }
    };

    const t = window.setTimeout(handleComplete, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [digits, step, existingHash, firstPin, uid, mode, onPinReady, onClose]);

  const pressDigit = (d: string) => {
    if (digits.length >= 4) return;
    setError('');
    setDigits((prev) => prev + d);
  };

  const title =
    step === 'verify'
      ? mode === 'change'
        ? 'Enter current PIN'
        : 'Unlock Hidden Chats'
      : step === 'create'
        ? 'Create 4-digit Vault PIN'
        : step === 'confirm'
          ? 'Confirm your PIN'
          : 'Hidden Chats';

  const subtitle =
    step === 'verify'
      ? 'Enter your private 4-digit PIN to continue'
      : step === 'create'
        ? 'Protect hidden conversations on this device'
        : step === 'confirm'
          ? 'Re-enter the same 4 digits to lock your vault'
          : `${hiddenThreads.length} locked chat${hiddenThreads.length === 1 ? '' : 's'} · stored locally`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm bg-white dark:bg-[#111b21] rounded-3xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden animate-fade-up">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#025144] to-[#008069] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center">
              {step === 'vault' ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="font-semibold text-sm leading-tight">{title}</h2>
              <p className="text-[11px] text-white/80">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close vault"
            className="p-1.5 rounded-full hover:bg-white/15 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Vault List View */}
        {step === 'vault' ? (
          <div className="p-4 space-y-3 max-h-[65vh] overflow-y-auto">
            {hiddenThreads.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#00a884]/12 text-[#00a884] flex items-center justify-center">
                  <EyeOff className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef]">
                  No hidden chats yet
                </p>
                <p className="text-xs text-[#667781] dark:text-[#8696a0] max-w-[240px] mx-auto">
                  Open any chat, tap the top-right <strong>⋮</strong> menu, and choose <strong>Hide Chat</strong>.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#e9edef]/70 dark:divide-[#222d34]/70">
                {hiddenThreads.map((t) => (
                  <div key={t.chatId} className="py-2.5 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        onOpenChat(t.chatId);
                        onClose();
                      }}
                      className="flex-1 flex items-center gap-3 min-w-0 text-left hover:opacity-90"
                    >
                      <Avatar src={t.photoURL} name={t.name} size="md" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef] truncate">
                            {t.name}
                          </p>
                          <span className="text-[10px] text-[#667781] dark:text-[#8696a0] tabular-nums shrink-0">
                            {formatChatListTime(t.lastMessageTime)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs text-[#667781] dark:text-[#8696a0] truncate">
                            {t.lastMessageText || 'Hidden conversation'}
                          </p>
                          {t.unreadCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#00a884] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                              {t.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUnhideChat(t.chatId)}
                      title="Unhide chat"
                      aria-label="Unhide chat"
                      className="p-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-[#008069] dark:text-[#00a884] hover:bg-[#00a884]/15 transition shrink-0"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-[#e9edef] dark:border-[#222d34] flex items-center justify-between text-[11px] text-[#667781] dark:text-[#8696a0]">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#00a884]" />
                PIN hashed locally
              </span>
              <button
                type="button"
                onClick={() => {
                  setDigits('');
                  setError('');
                  setStep('create');
                }}
                className="font-semibold text-[#008069] dark:text-[#00a884] hover:underline"
              >
                Change PIN
              </button>
            </div>
          </div>
        ) : (
          /* Sleek Numeric PIN Pad */
          <div className="p-6 flex flex-col items-center">
            <div className={`flex items-center gap-4 mb-3 ${shaking ? 'animate-shake' : ''}`}>
              {[0, 1, 2, 3].map((idx) => (
                <span
                  key={idx}
                  className={`w-4 h-4 rounded-full transition-all duration-150 ${
                    idx < digits.length
                      ? 'bg-[#00a884] scale-110 shadow-sm'
                      : 'bg-[#dfe5e7] dark:bg-[#2a3942]'
                  }`}
                />
              ))}
            </div>

            <div className="h-5 mb-3">
              {error && (
                <p role="alert" className="text-xs font-medium text-red-500">
                  {error}
                </p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 w-full max-w-[240px]">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => pressDigit(d)}
                  className="h-14 rounded-2xl bg-[#f0f2f5] dark:bg-[#202c33] hover:bg-[#00a884]/15 active:scale-95 text-lg font-semibold text-[#111b21] dark:text-[#e9edef] transition"
                >
                  {d}
                </button>
              ))}
              <div />
              <button
                type="button"
                onClick={() => pressDigit('0')}
                className="h-14 rounded-2xl bg-[#f0f2f5] dark:bg-[#202c33] hover:bg-[#00a884]/15 active:scale-95 text-lg font-semibold text-[#111b21] dark:text-[#e9edef] transition"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => setDigits((prev) => prev.slice(0, -1))}
                aria-label="Backspace"
                className="h-14 rounded-2xl bg-[#f0f2f5] dark:bg-[#202c33] hover:bg-red-50 dark:hover:bg-red-950/30 active:scale-95 flex items-center justify-center text-[#54656f] dark:text-[#aebac1] transition"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
