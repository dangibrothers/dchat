import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Maximize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatDuration, formatFileSize } from '../utils/format';

interface VideoBubbleCardProps {
  src?: string;
  fileName?: string;
  fileSize?: number;
  durationSec?: number;
  transferState?: 'connecting' | 'transferring' | 'completed' | 'waiting' | 'failed' | 'canceled';
  transferProgress?: number;
  transferredBytes?: number;
  isOwn?: boolean;
  onOpenPlayer: () => void;
  onCancel?: () => void;
  onRetry?: () => void;
  canRetry?: boolean;
}

export const VideoBubbleCard: React.FC<VideoBubbleCardProps> = ({
  src,
  fileName,
  fileSize,
  durationSec,
  transferState,
  transferProgress = 0,
  transferredBytes = 0,
  isOwn,
  onOpenPlayer,
  onCancel,
  onRetry,
  canRetry,
}) => {
  const [metaDur, setMetaDur] = useState<number>(durationSec || 0);
  const busy = transferState === 'connecting' || transferState === 'transferring';
  const failed = transferState === 'waiting' || transferState === 'failed' || transferState === 'canceled';

  return (
    <div className="relative rounded-xl overflow-hidden bg-black/90 w-[235px] sm:w-[270px] mb-1 group select-none">
      {src ? (
        <video
          src={src}
          preload="metadata"
          muted
          playsInline
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setMetaDur(Math.round(d));
          }}
          className="w-full max-h-[260px] object-cover block"
        />
      ) : (
        <div className="w-full h-36 flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-white/80 gap-2">
          <Play className="w-8 h-8 opacity-50" />
          <span className="text-[11px] font-medium truncate max-w-[200px] px-2">
            {fileName || 'Video'}
          </span>
        </div>
      )}

      {/* Subtle top & bottom gradient scrims */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/60 pointer-events-none" />

      {/* Center Play / Progress / Retry Overlay */}
      <div className="absolute inset-0 flex items-center justify-center">
        {busy && !isOwn ? (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel download"
            className="w-14 h-14 rounded-full bg-black/60 backdrop-blur-sm border-2 border-white/70 text-white flex flex-col items-center justify-center shadow-xl active:scale-95 transition"
          >
            <span className="text-[11px] font-bold leading-none">{transferProgress}%</span>
            <X className="w-3.5 h-3.5 mt-0.5 opacity-90" />
          </button>
        ) : src ? (
          <button
            type="button"
            onClick={onOpenPlayer}
            aria-label="Play video"
            className="w-13 h-13 p-3.5 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-sm border border-white/40 text-white flex items-center justify-center shadow-xl transition group-hover:scale-105 active:scale-95"
          >
            <Play className="w-6 h-6 fill-current ml-0.5" />
          </button>
        ) : failed && canRetry && onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="px-3.5 py-2 rounded-full dc-bg-primary text-white text-xs font-semibold shadow-lg active:scale-95 transition"
          >
            Retry
          </button>
        ) : null}
      </div>

      {/* Bottom info pills (duration + size + download) */}
      <div className="absolute bottom-2 inset-x-2 flex items-center justify-between gap-2 text-[10px] text-white font-semibold">
        <div className="flex items-center gap-1.5">
          {metaDur > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-black/55 backdrop-blur-sm tabular-nums">
              {formatDuration(metaDur)}
            </span>
          )}
          {fileSize ? (
            <span className="px-1.5 py-0.5 rounded-md bg-black/55 backdrop-blur-sm tabular-nums">
              {busy
                ? `${formatFileSize(transferredBytes)} / ${formatFileSize(fileSize)}`
                : formatFileSize(fileSize)}
            </span>
          ) : null}
        </div>
        {src && (
          <a
            href={src}
            download={fileName || 'dchat-video.mp4'}
            onClick={(e) => e.stopPropagation()}
            aria-label="Save video"
            title="Download video"
            className="w-6 h-6 rounded-full bg-black/55 hover:bg-black/80 flex items-center justify-center transition"
          >
            <Download className="w-3.5 h-3.5" />
          </a>
        )}
      </div>

      {/* Live direct transfer progress bar (sender or receiver) */}
      {busy && (
        <div className="absolute bottom-0 inset-x-0 h-1 bg-white/25">
          <div
            className="h-full dc-bg-primary transition-all duration-150"
            style={{ width: `${Math.max(4, transferProgress)}%` }}
          />
        </div>
      )}
    </div>
  );
};

interface VideoPlayerModalProps {
  src: string;
  fileName?: string;
  fileSize?: number;
  onClose: () => void;
}

const SPEEDS = [1, 1.5, 2] as const;

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  src,
  fileName,
  fileSize,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimerRef = useRef<number | null>(null);

  const scheduleHide = () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    hideTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setControlsVisible(false);
      }
    }, 2800);
  };

  useEffect(() => {
    scheduleHide();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight') skip(10);
      else if (e.key === 'ArrowLeft') skip(-10);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
    scheduleHide();
  };

  const skip = (delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    const d = Number.isFinite(v.duration) ? v.duration : duration;
    v.currentTime = Math.max(0, Math.min(d || 0, v.currentTime + delta));
    scheduleHide();
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    if (videoRef.current) videoRef.current.playbackRate = SPEEDS[nextIdx];
    scheduleHide();
  };

  const toggleFullscreen = () => {
    const v = videoRef.current;
    if (!v) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      v.requestFullscreen?.().catch(() => {});
    }
  };

  const togglePiP = async () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled && v.requestPictureInPicture) {
        await v.requestPictureInPicture();
      }
    } catch {
      // ignore PiP unsupported error
    }
  };

  const safeDur = Number.isFinite(duration) && duration > 0 ? duration : 1;
  const pct = Math.max(0, Math.min(100, (currentTime / safeDur) * 100));

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={scheduleHide}
      className="fixed inset-0 z-50 bg-black flex flex-col justify-between animate-fade-up select-none"
    >
      {/* Video Surface */}
      <video
        ref={videoRef}
        src={src}
        autoPlay
        playsInline
        muted={muted}
        onClick={(e) => {
          e.stopPropagation();
          if (controlsVisible) togglePlay();
          else scheduleHide();
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false);
          setControlsVisible(true);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        className="absolute inset-0 w-full h-full object-contain"
      />

      {/* Top Bar */}
      <div
        className={`relative z-10 px-4 py-3 pt-safe bg-gradient-to-b from-black/80 via-black/40 to-transparent flex items-center justify-between gap-3 text-white transition-opacity duration-200 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate">{fileName || 'Video'}</p>
          {fileSize ? (
            <p className="text-[11px] text-white/75 tabular-nums">{formatFileSize(fileSize)}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          <a
            href={src}
            download={fileName || 'dchat-video.mp4'}
            onClick={(e) => e.stopPropagation()}
            aria-label="Download video"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition"
          >
            <Download className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Close video player"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Center Playback Controls */}
      <div
        className={`relative z-10 flex items-center justify-center gap-8 text-white transition-opacity duration-200 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            skip(-10);
          }}
          aria-label="Rewind 10 seconds"
          className="w-12 h-12 rounded-full bg-black/50 hover:bg-black/70 flex items-center justify-center transition active:scale-90"
        >
          <RotateCcw className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          aria-label={playing ? 'Pause' : 'Play'}
          className="w-16 h-16 rounded-full dc-bg-primary flex items-center justify-center shadow-2xl transition active:scale-90"
        >
          {playing ? (
            <Pause className="w-7 h-7 fill-current" />
          ) : (
            <Play className="w-7 h-7 fill-current ml-1" />
          )}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            skip(10);
          }}
          aria-label="Forward 10 seconds"
          className="w-12 h-12 rounded-full bg-black/50 hover:bg-black/70 flex items-center justify-center transition active:scale-90"
        >
          <RotateCw className="w-5 h-5" />
        </button>
      </div>

      {/* Bottom Scrubber & Controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative z-10 px-4 pt-6 pb-4 pb-safe bg-gradient-to-t from-black/85 via-black/45 to-transparent text-white space-y-2.5 transition-opacity duration-200 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2.5 text-[11px] tabular-nums">
          <span className="w-10 text-right">{formatDuration(currentTime)}</span>
          <input
            type="range"
            min={0}
            max={safeDur}
            step={0.1}
            value={Math.min(currentTime, safeDur)}
            onChange={(e) => {
              const v = videoRef.current;
              const t = Number(e.target.value);
              if (v) v.currentTime = t;
              setCurrentTime(t);
              scheduleHide();
            }}
            style={{
              background: `linear-gradient(to right, var(--dc-primary) ${pct}%, rgba(255,255,255,0.28) ${pct}%)`,
            }}
            className="flex-1 h-1.5 rounded-full appearance-none cursor-pointer accent-[var(--dc-primary)]"
          />
          <span className="w-10">{formatDuration(duration)}</span>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMuted((m) => !m);
                scheduleHide();
              }}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="p-2 rounded-full hover:bg-white/15 transition"
            >
              {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={cycleSpeed}
              className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-bold tabular-nums transition"
            >
              {SPEEDS[speedIdx]}x
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
              <button
                type="button"
                onClick={togglePiP}
                aria-label="Picture in picture"
                className="p-2 rounded-full hover:bg-white/15 transition"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Fullscreen"
              className="p-2 rounded-full hover:bg-white/15 transition"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
