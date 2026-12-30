/**
 * Zero-dependency Web Audio API Sound Engine for Dchat.
 * Provides crisp, offline-capable Notification, Outgoing Calling (Ringback),
 * Incoming Ringtone, and Message Sent sounds, plus optional device vibration.
 */

const SOUND_STORAGE_KEY = 'dchat_sound_enabled';

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedCtx || sharedCtx.state === 'closed') {
      sharedCtx = new AudioCtx();
    }
    if (sharedCtx.state === 'suspended') {
      sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

/**
 * Unlocks AudioContext on first user gesture so mobile browsers allow sounds.
 */
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    // Silent tick to satisfy strict mobile WebKit unlock
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.01);
  } catch {
    // ignore
  }
}

export function isSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, String(enabled));
  } catch {
    // ignore
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startTime: number,
  duration: number,
  volume = 0.16,
  type: OscillatorType = 'sine'
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

/**
 * Crisp WhatsApp-style incoming message notification chime (double-note ascending ding).
 */
export function playMessageNotification(force = false): void {
  if (!force && !isSoundEnabled()) return;
  try {
    if (navigator.vibrate) {
      navigator.vibrate([80, 40, 80]);
    }
  } catch {
    // ignore
  }
  const ctx = getAudioContext();
  if (!ctx) return;
  const trigger = () => {
    try {
      const now = ctx.currentTime;
      playTone(ctx, 880, now, 0.14, 0.18, 'sine');
      playTone(ctx, 1174.66, now + 0.085, 0.25, 0.16, 'triangle');
    } catch {
      // ignore autoplay restriction
    }
  };
  if (ctx.state === 'suspended') {
    ctx.resume().then(trigger).catch(() => {});
  } else {
    trigger();
  }
}

/**
 * Subtle soft pop when sending a message.
 */
export function playMessageSent(): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.065);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  } catch {
    // ignore
  }
}

/**
 * Outgoing Calling / Ringback tone (classic soft telecom "tuuuu... tuuuu...").
 */
export class OutgoingCallTone {
  private timer: number | null = null;
  private activeNodes: OscillatorNode[] = [];
  private stopped = true;

  start(force = false) {
    this.stop();
    if (!force && !isSoundEnabled()) return;
    this.stopped = false;

    const ringOnce = () => {
      if (this.stopped) return;
      const ctx = getAudioContext();
      if (!ctx) return;

      const schedule = () => {
        if (this.stopped || ctx.state !== 'running') return;
        try {
          const now = ctx.currentTime;
          const duration = 1.4;
          // Authentic soft ringback dual-tone (440 Hz + 480 Hz)
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(0.14, now + 0.04);
          gain.gain.setValueAtTime(0.14, now + duration - 0.08);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
          gain.connect(ctx.destination);

          [440, 480].forEach((freq) => {
            const osc = ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now);
            osc.connect(gain);
            osc.start(now);
            osc.stop(now + duration + 0.02);
            this.activeNodes.push(osc);
          });
        } catch {
          // ignore
        }
      };

      if (ctx.state === 'suspended') {
        ctx.resume().then(schedule).catch(() => {});
      } else {
        schedule();
      }
    };

    ringOnce();
    this.timer = window.setInterval(ringOnce, 3200);
  }

  stop() {
    this.stopped = true;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.activeNodes.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // already stopped
      }
    });
    this.activeNodes = [];
  }
}

/**
 * Rich, unmistakable Incoming Call Ringtone (melodic dual-cadence chime + vibration).
 */
export class IncomingRingtone {
  private timer: number | null = null;
  private stopped = true;

  start(force = false) {
    this.stop();
    if (!force && !isSoundEnabled()) return;
    this.stopped = false;

    const playCadence = () => {
      if (this.stopped) return;
      try {
        if (navigator.vibrate) {
          navigator.vibrate([350, 180, 350, 180, 450]);
        }
      } catch {
        // ignore
      }
      const ctx = getAudioContext();
      if (!ctx) return;

      const schedule = () => {
        if (this.stopped || ctx.state !== 'running') return;
        try {
          const now = ctx.currentTime;
          // Catchy warm marimba-like ringtone phrase
          const notes: Array<[number, number, number]> = [
            [659.25, 0.0, 0.16],
            [783.99, 0.13, 0.16],
            [1046.5, 0.26, 0.22],
            [783.99, 0.45, 0.16],
            [987.77, 0.58, 0.18],
            [1174.66, 0.72, 0.34],
          ];
          notes.forEach(([freq, offset, dur]) => {
            playTone(ctx, freq, now + offset, dur, 0.22, 'triangle');
            playTone(ctx, freq * 2, now + offset, dur * 0.7, 0.06, 'sine');
          });
        } catch {
          // ignore
        }
      };

      if (ctx.state === 'suspended') {
        ctx.resume().then(schedule).catch(() => {});
      } else {
        schedule();
      }
    };

    playCadence();
    this.timer = window.setInterval(playCadence, 2400);
  }

  stop() {
    this.stopped = true;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    try {
      navigator.vibrate?.(0);
    } catch {
      // ignore
    }
  }
}
