import React, { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Send, Trash2 } from 'lucide-react';
import { formatDuration } from '../utils/format';

interface VoiceRecorderProps {
  onSend: (dataUrl: string, durationSec: number, waveform: number[]) => void;
  onCancel: () => void;
}

export const VoiceRecorder: React.FC<VoiceRecorderProps> = ({ onSend, onCancel }) => {
  const [seconds, setSeconds] = useState(0);
  const [bars, setBars] = useState<number[]>(() => Array(24).fill(18));
  const [error, setError] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const startedAtRef = useRef<number>(Date.now());
  const waveRef = useRef<number[]>([]);
  const timerRef = useRef<number | null>(null);
  const animRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    let active = true;
    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const recorder = new MediaRecorder(stream, {
          mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : undefined,
        });
        recorderRef.current = recorder;
        chunksRef.current = [];
        startedAtRef.current = Date.now();

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };
        recorder.start(150);

        const audioCtx = new AudioContext();
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const dataArr = new Uint8Array(analyser.frequencyBinCount);

        const sample = () => {
          analyser.getByteFrequencyData(dataArr);
          const avg = dataArr.reduce((a, b) => a + b, 0) / dataArr.length;
          const level = Math.max(12, Math.min(100, Math.round((avg / 140) * 100)));
          waveRef.current.push(level);
          setBars((prev) => [...prev.slice(1), level]);
          animRef.current = requestAnimationFrame(sample);
        };
        sample();

        timerRef.current = window.setInterval(() => {
          setSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000));
        }, 250);
      } catch {
        setError('Microphone permission denied.');
      }
    };
    start();

    return () => {
      active = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (animRef.current) cancelAnimationFrame(animRef.current);
      recorderRef.current?.state === 'recording' && recorderRef.current.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  const stopAndSend = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));

    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
      const reader = new FileReader();
      reader.onload = () => {
        // Compress captured waveform samples to 28 clean bars
        const raw = waveRef.current;
        const target = 28;
        const waveform: number[] = [];
        for (let i = 0; i < target; i++) {
          const idx = Math.floor((i / target) * raw.length);
          waveform.push(raw[idx] || 22);
        }
        onSend(String(reader.result), durationSec, waveform);
      };
      reader.readAsDataURL(blob);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
    rec.stop();
  };

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-between gap-2 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 px-3 py-2 rounded-full text-xs">
        <span>{error}</span>
        <button type="button" onClick={onCancel} className="font-semibold underline">
          Close
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex items-center gap-3 bg-white dark:bg-[#2a3942] rounded-full px-3 py-1.5 shadow-sm">
      <button
        type="button"
        onClick={onCancel}
        aria-label="Discard voice note"
        className="p-1.5 rounded-full text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
      >
        <Trash2 className="w-4 h-4" />
      </button>

      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#111b21] dark:text-[#e9edef] tabular-nums shrink-0">
        <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
        {formatDuration(seconds)}
      </span>

      <div className="flex-1 flex items-center gap-[2px] h-7 overflow-hidden">
        {bars.map((h, i) => (
          <div
            key={i}
            style={{ height: `${Math.max(14, h)}%` }}
            className="flex-1 min-w-[2px] rounded-full bg-[#00a884] transition-all duration-75"
          />
        ))}
      </div>

      <button
        type="button"
        onClick={stopAndSend}
        aria-label="Send voice note"
        className="w-9 h-9 rounded-full bg-[#00a884] hover:bg-[#008069] text-white flex items-center justify-center shrink-0 transition"
      >
        <Send className="w-4 h-4" />
      </button>
    </div>
  );
};

interface VoicePlayerProps {
  src: string;
  durationSec?: number;
  waveform?: number[];
  isOwn?: boolean;
}

export const VoicePlayer: React.FC<VoicePlayerProps> = ({
  src,
  durationSec = 0,
  waveform,
  isOwn,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const bars =
    waveform && waveform.length > 0
      ? waveform
      : [20, 42, 65, 38, 70, 52, 85, 44, 32, 60, 78, 48, 35, 68, 90, 55, 40, 62, 50, 30, 46, 72, 36, 25];

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      el.play().catch(() => {});
    }
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[210px] sm:min-w-[240px] py-1">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurrentTime(0);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          const dur = el.duration || durationSec || 1;
          setCurrentTime(el.currentTime);
          setProgress(Math.min(1, el.currentTime / dur));
        }}
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition ${
          isOwn
            ? 'bg-[#008069] text-white'
            : 'bg-[#00a884] text-white'
        }`}
      >
        {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
      </button>

      <div className="flex-1 flex flex-col gap-1">
        <div
          className="flex items-center gap-[2px] h-6 cursor-pointer"
          onClick={(e) => {
            const el = audioRef.current;
            if (!el) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const dur = el.duration || durationSec || 1;
            el.currentTime = ratio * dur;
            setProgress(ratio);
          }}
        >
          {bars.map((val, i) => {
            const active = i / bars.length <= progress;
            return (
              <div
                key={i}
                style={{ height: `${Math.max(18, Math.min(100, val))}%` }}
                className={`flex-1 min-w-[2px] rounded-full transition-colors ${
                  active
                    ? 'bg-[#53bdeb]'
                    : isOwn
                      ? 'bg-[#008069]/35 dark:bg-white/30'
                      : 'bg-[#8696a0]/45'
                }`}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] text-[#667781] dark:text-[#8696a0] tabular-nums">
          <span>{formatDuration(playing || currentTime > 0 ? currentTime : durationSec)}</span>
          <Mic className="w-3 h-3" />
        </div>
      </div>
    </div>
  );
};
