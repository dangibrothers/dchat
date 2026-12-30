import React, { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Send, Trash2, X } from 'lucide-react';
import { formatDuration, formatFileSize } from '../utils/format';

function pickSupportedAudioMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/aac',
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m));
}

// Track active playing voice note globally so starting a new one pauses the previous one
let activeAudioEl: HTMLAudioElement | null = null;

interface VoiceRecorderProps {
  onSend: (blob: Blob, durationSec: number, waveform: number[], mimeType: string) => void;
  onCancel: () => void;
}

export const VoiceRecorder: React.FC<VoiceRecorderProps> = ({ onSend, onCancel }) => {
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [bars, setBars] = useState<number[]>(() => Array(24).fill(16));
  const [error, setError] = useState('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const elapsedMsRef = useRef(0);
  const resumeAtRef = useRef<number>(Date.now());
  const waveRef = useRef<number[]>([]);
  const timerRef = useRef<number | null>(null);
  const animRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const canceledRef = useRef(false);
  const pausedRef = useRef(false);
  const sentRef = useRef(false);

  useEffect(() => {
    let active = true;
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
          setError('Voice recording is not supported in this browser.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const mimeType = pickSupportedAudioMime();
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);
        recorderRef.current = recorder;
        chunksRef.current = [];
        elapsedMsRef.current = 0;
        resumeAtRef.current = Date.now();

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
        };
        recorder.start(200);

        // Live animated waveform analyzer (gracefully degrades if AudioContext is blocked)
        try {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const audioCtx = new AudioCtx();
          audioCtxRef.current = audioCtx;
          if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
          }
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const dataArr = new Uint8Array(analyser.frequencyBinCount);

          let tick = 0;
          const sample = () => {
            if (!active) return;
            if (!pausedRef.current) {
              tick += 1;
              if (tick % 3 === 0) {
                analyser.getByteFrequencyData(dataArr);
                const avg = dataArr.reduce((a, b) => a + b, 0) / dataArr.length;
                const level = Math.max(12, Math.min(100, Math.round((avg / 120) * 100)));
                waveRef.current.push(level);
                setBars((prev) => [...prev.slice(1), level]);
              }
            }
            animRef.current = requestAnimationFrame(sample);
          };
          sample();
        } catch {
          // Fallback gentle pulse bars if WebAudio is unavailable
        }

        timerRef.current = window.setInterval(() => {
          if (pausedRef.current) return;
          const total = elapsedMsRef.current + (Date.now() - resumeAtRef.current);
          setSeconds(Math.floor(total / 1000));
        }, 200);
      } catch {
        setError('Microphone permission denied.');
      }
    };
    start();

    return () => {
      active = false;
      canceledRef.current = true;
      if (timerRef.current) clearInterval(timerRef.current);
      if (animRef.current) cancelAnimationFrame(animRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive' && !sentRef.current) {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec || rec.state === 'inactive') return;
    try {
      if (!pausedRef.current && rec.state === 'recording' && typeof rec.pause === 'function') {
        rec.pause();
        elapsedMsRef.current += Date.now() - resumeAtRef.current;
        pausedRef.current = true;
        setPaused(true);
      } else if (pausedRef.current && rec.state === 'paused' && typeof rec.resume === 'function') {
        rec.resume();
        resumeAtRef.current = Date.now();
        pausedRef.current = false;
        setPaused(false);
      }
    } catch {
      // ignore browsers without pause/resume
    }
  };

  const handleDiscard = () => {
    canceledRef.current = true;
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    onCancel();
  };

  const stopAndSend = () => {
    const rec = recorderRef.current;
    if (!rec || sentRef.current) return;
    sentRef.current = true;
    canceledRef.current = false;

    const totalMs = pausedRef.current
      ? elapsedMsRef.current
      : elapsedMsRef.current + (Date.now() - resumeAtRef.current);
    const durationSec = Math.max(1, Math.round(totalMs / 1000));
    const resolvedMime = rec.mimeType || 'audio/webm';

    const finalize = () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunksRef.current, { type: resolvedMime });
      if (blob.size < 200) {
        sentRef.current = false;
        setError('Recording too short. Hold/record at least 1 second.');
        return;
      }
      const raw = waveRef.current;
      const target = 28;
      const waveform: number[] = [];
      for (let i = 0; i < target; i++) {
        const idx = Math.floor((i / target) * raw.length);
        waveform.push(raw.length > 0 ? Math.max(16, raw[idx] || 22) : 22 + Math.round(Math.sin(i * 0.7) * 18 + 20));
      }
      onSend(blob, durationSec, waveform, resolvedMime);
    };

    rec.onstop = finalize;
    if (rec.state !== 'inactive') {
      try {
        if (typeof rec.requestData === 'function') rec.requestData();
      } catch {
        // ignore
      }
      try {
        rec.stop();
      } catch {
        finalize();
      }
    } else {
      finalize();
    }
  };

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-between gap-2 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 px-3 py-2 rounded-full text-xs">
        <span className="truncate">{error}</span>
        <button type="button" onClick={onCancel} className="font-semibold underline shrink-0">
          Close
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex items-center gap-2 bg-white dark:bg-[#2a3942] rounded-full px-2.5 py-1.5 shadow-sm animate-fade-up">
      <button
        type="button"
        onClick={handleDiscard}
        aria-label="Discard voice note"
        className="p-1.5 rounded-full text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition shrink-0"
      >
        <Trash2 className="w-4 h-4" />
      </button>

      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111b21] dark:text-[#e9edef] tabular-nums shrink-0">
        <span className={`w-2 h-2 rounded-full ${paused ? 'bg-amber-400' : 'bg-red-500 animate-pulse'}`} />
        {formatDuration(seconds)}
      </span>

      <div className="flex-1 flex items-center gap-[2px] h-7 overflow-hidden min-w-0">
        {bars.map((h, i) => (
          <div
            key={i}
            style={{ height: `${Math.max(14, h)}%` }}
            className={`flex-1 min-w-[2px] rounded-full transition-all duration-100 ${
              paused ? 'bg-[#8696a0]/50' : 'dc-bg-primary'
            }`}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={togglePause}
        aria-label={paused ? 'Resume recording' : 'Pause recording'}
        className="p-1.5 rounded-full text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition shrink-0"
      >
        {paused ? <Mic className="w-4 h-4 text-red-500" /> : <Pause className="w-4 h-4" />}
      </button>

      <button
        type="button"
        onClick={stopAndSend}
        aria-label="Send voice note"
        className="w-9 h-9 rounded-full dc-bg-primary text-white flex items-center justify-center shrink-0 transition active:scale-95 shadow-sm"
      >
        <Send className="w-4 h-4" />
      </button>
    </div>
  );
};

interface VoicePlayerProps {
  src?: string;
  durationSec?: number;
  waveform?: number[];
  fileSize?: number;
  isOwn?: boolean;
  transferState?: 'connecting' | 'transferring' | 'completed' | 'waiting' | 'failed' | 'canceled';
  transferProgress?: number;
  onCancel?: () => void;
  onRetry?: () => void;
  canRetry?: boolean;
}

const VOICE_SPEEDS = [1, 1.5, 2] as const;

export const VoicePlayer: React.FC<VoicePlayerProps> = ({
  src,
  durationSec = 0,
  waveform,
  fileSize,
  isOwn,
  transferState,
  transferProgress = 0,
  onCancel,
  onRetry,
  canRetry,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [resolvedDur, setResolvedDur] = useState<number>(durationSec || 0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [playError, setPlayError] = useState(false);

  const busy = transferState === 'connecting' || transferState === 'transferring';
  const failed = transferState === 'waiting' || transferState === 'failed' || transferState === 'canceled';

  useEffect(() => {
    if (durationSec > 0 && resolvedDur <= 0) setResolvedDur(durationSec);
  }, [durationSec, resolvedDur]);

  const bars =
    waveform && waveform.length > 0
      ? waveform
      : [20, 42, 65, 38, 70, 52, 85, 44, 32, 60, 78, 48, 35, 68, 90, 55, 40, 62, 50, 30, 46, 72, 36, 25];

  const getSafeDuration = (el: HTMLAudioElement | null) => {
    if (el && Number.isFinite(el.duration) && el.duration > 0) return el.duration;
    if (resolvedDur > 0) return resolvedDur;
    if (durationSec > 0) return durationSec;
    return 1;
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !src) return;
    setPlayError(false);
    if (playing) {
      el.pause();
    } else {
      if (activeAudioEl && activeAudioEl !== el) {
        activeAudioEl.pause();
      }
      activeAudioEl = el;
      el.playbackRate = VOICE_SPEEDS[speedIdx];
      el.play().catch(() => setPlayError(true));
    }
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % VOICE_SPEEDS.length;
    setSpeedIdx(nextIdx);
    if (audioRef.current) {
      audioRef.current.playbackRate = VOICE_SPEEDS[nextIdx];
    }
  };

  const seekAtClientX = (clientX: number, rect: DOMRect) => {
    const el = audioRef.current;
    if (!el || !src) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const dur = getSafeDuration(el);
    try {
      el.currentTime = ratio * dur;
    } catch {
      // ignore seek before metadata load
    }
    setCurrentTime(ratio * dur);
    setProgress(ratio);
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[225px] sm:min-w-[260px] py-1">
      {src && (
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setResolvedDur(d);
          }}
          onDurationChange={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setResolvedDur(d);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => {
            setPlaying(false);
            if (activeAudioEl === audioRef.current) activeAudioEl = null;
          }}
          onEnded={() => {
            setPlaying(false);
            setProgress(0);
            setCurrentTime(0);
            if (activeAudioEl === audioRef.current) activeAudioEl = null;
          }}
          onError={() => setPlayError(true)}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            const dur = getSafeDuration(el);
            setCurrentTime(el.currentTime);
            setProgress(Math.min(1, el.currentTime / dur));
          }}
        />
      )}

      {/* Play / Pause / Cancel Download */}
      {busy && !isOwn ? (
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel download"
          className="w-10 h-10 rounded-full dc-bg-primary text-white flex flex-col items-center justify-center shrink-0 transition active:scale-95"
        >
          <span className="text-[9px] font-bold leading-none">{transferProgress}%</span>
          <X className="w-3 h-3" />
        </button>
      ) : failed && !src && canRetry && onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="px-2.5 h-9 rounded-full dc-bg-primary text-white text-[11px] font-semibold shrink-0"
        >
          Retry
        </button>
      ) : (
        <button
          type="button"
          disabled={!src}
          onClick={togglePlay}
          aria-label={playing ? 'Pause voice note' : 'Play voice note'}
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition active:scale-95 disabled:opacity-50 ${
            isOwn ? 'dc-bg-dark text-white' : 'dc-bg-primary text-white'
          }`}
        >
          {playing ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>
      )}

      <div className="flex-1 flex flex-col gap-1 min-w-0">
        {/* Interactive Waveform Scrubber */}
        <div
          className="flex items-center gap-[2px] h-7 cursor-pointer touch-none"
          onClick={(e) => seekAtClientX(e.clientX, e.currentTarget.getBoundingClientRect())}
        >
          {bars.map((val, i) => {
            const active = busy ? i / bars.length <= transferProgress / 100 : i / bars.length <= progress;
            return (
              <div
                key={i}
                style={{ height: `${Math.max(18, Math.min(100, val))}%` }}
                className={`flex-1 min-w-[2px] rounded-full transition-colors ${
                  active
                    ? 'bg-[#53bdeb]'
                    : isOwn
                      ? 'bg-black/20 dark:bg-white/30'
                      : 'bg-[#8696a0]/45'
                }`}
              />
            );
          })}
        </div>

        {/* Duration + Speed Pill */}
        <div className="flex items-center justify-between gap-2 text-[10px] text-[#667781] dark:text-[#8696a0] tabular-nums">
          <span className="truncate">
            {playError
              ? 'Tap to retry audio'
              : busy
                ? `${transferProgress}%`
                : formatDuration(playing || currentTime > 0 ? currentTime : resolvedDur || durationSec)}
            {fileSize && !busy && fileSize > 200_000 ? ` · ${formatFileSize(fileSize)}` : ''}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {src && (playing || currentTime > 0 || speedIdx > 0) && (
              <button
                type="button"
                onClick={cycleSpeed}
                className="px-1.5 py-0.5 rounded-full bg-black/10 dark:bg-white/15 font-bold text-[10px] text-[#111b21] dark:text-[#e9edef] leading-none"
              >
                {VOICE_SPEEDS[speedIdx]}x
              </button>
            )}
            <Mic className="w-3 h-3 dc-text-primary" />
          </div>
        </div>
      </div>
    </div>
  );
};
