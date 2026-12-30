import React, { useEffect, useRef, useState } from 'react';
import {
  FlipHorizontal2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Sparkles,
  SwitchCamera,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  addIceCandidate,
  cleanupCallSignal,
  createCallSignal,
  subscribeCallDoc,
  subscribeIceCandidates,
  updateCallSignal,
} from '../services/relayService';
import type { CallLogEntry, CallSignal, Contact, UserProfile } from '../types';
import { formatDuration } from '../utils/format';
import { IncomingRingtone, OutgoingCallTone, unlockAudio } from '../utils/sounds';
import { Avatar } from './Avatar';

const CAMERA_FILTERS = [
  { id: 'none', name: 'Normal', css: 'none' },
  { id: 'glow', name: 'Glow', css: 'brightness(1.13) contrast(1.05) saturate(1.18)' },
  { id: 'warm', name: 'Warm', css: 'contrast(1.05) saturate(1.24) sepia(0.18) brightness(1.03)' },
  { id: 'cool', name: 'Cool', css: 'contrast(1.04) saturate(1.12) hue-rotate(15deg) brightness(1.03)' },
  { id: 'vivid', name: 'Vivid', css: 'saturate(1.48) contrast(1.08)' },
  { id: 'bw', name: 'B&W', css: 'grayscale(1) contrast(1.14)' },
  { id: 'vintage', name: 'Vintage', css: 'sepia(0.45) contrast(1.08) brightness(0.96) saturate(0.9)' },
] as const;

const RTC_CONFIG: RTCConfiguration = {
  iceCandidatePoolSize: 4,
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
  ],
};

interface CallOverlayProps {
  me: UserProfile;
  outgoingTarget: { peer: Contact; callType: 'audio' | 'video' } | null;
  incomingSignal: CallSignal | null;
  onEnd: (log: CallLogEntry) => void;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  me,
  outgoingTarget,
  incomingSignal,
  onEnd,
}) => {
  const isIncoming = Boolean(incomingSignal && !outgoingTarget);
  const callType = outgoingTarget?.callType || incomingSignal?.callType || 'audio';
  const peerName = outgoingTarget?.peer.displayName || incomingSignal?.fromName || 'Friend';
  const peerPhoto = outgoingTarget?.peer.photoURL || incomingSignal?.fromPhoto || '';
  const peerUid = outgoingTarget?.peer.uid || incomingSignal?.fromUid || '';

  const [status, setStatus] = useState<'ringing' | 'connecting' | 'connected' | 'ended'>(
    isIncoming ? 'ringing' : 'connecting'
  );
  const [peerAnswered, setPeerAnswered] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [mirrorLocal, setMirrorLocal] = useState(true);
  const [filterId, setFilterId] = useState<string>('none');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [mediaError, setMediaError] = useState('');
  const [audioBlocked, setAudioBlocked] = useState(false);

  const activeFilterCss = CAMERA_FILTERS.find((f) => f.id === filterId)?.css || 'none';

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream>(new MediaStream());
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const callIdRef = useRef<string | null>(incomingSignal?.id || null);
  const ringtoneRef = useRef<IncomingRingtone | null>(null);
  const callingToneRef = useRef<OutgoingCallTone | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const endedRef = useRef(false);
  const speakerOnRef = useRef(true);
  speakerOnRef.current = speakerOn;

  const localPendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const remotePendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const latestOfferRef = useRef<string | null>(incomingSignal?.offer || null);
  const offerWaiterRef = useRef<((offer: string) => void) | null>(null);
  const unsubDocRef = useRef<(() => void) | null>(null);
  const unsubCandRef = useRef<(() => void) | null>(null);
  const disconnectTimerRef = useRef<number | null>(null);

  const getRingtone = () => {
    if (!ringtoneRef.current) ringtoneRef.current = new IncomingRingtone();
    return ringtoneRef.current;
  };
  const getCallingTone = () => {
    if (!callingToneRef.current) callingToneRef.current = new OutgoingCallTone();
    return callingToneRef.current;
  };

  const stopAllTones = () => {
    ringtoneRef.current?.stop();
    callingToneRef.current?.stop();
  };

  const attachAndPlayRemote = () => {
    const stream = remoteStreamRef.current;
    if (callType === 'video') {
      const videoEl = remoteVideoRef.current;
      if (videoEl) {
        if (videoEl.srcObject !== stream) videoEl.srcObject = stream;
        videoEl.muted = !speakerOnRef.current;
        videoEl.volume = 1;
        videoEl
          .play()
          .then(() => setAudioBlocked(false))
          .catch(() => setAudioBlocked(true));
      }
      // Keep separate <audio> silent on video calls so voice never echoes
      if (remoteAudioRef.current) {
        remoteAudioRef.current.muted = true;
        remoteAudioRef.current.srcObject = null;
      }
    } else {
      const audioEl = remoteAudioRef.current;
      if (audioEl) {
        if (audioEl.srcObject !== stream) audioEl.srcObject = stream;
        audioEl.muted = !speakerOnRef.current;
        audioEl.volume = 1;
        audioEl
          .play()
          .then(() => setAudioBlocked(false))
          .catch(() => setAudioBlocked(true));
      }
    }
  };

  const flushRemoteCandidates = async (pc: RTCPeerConnection) => {
    const queued = remotePendingCandidatesRef.current.splice(0);
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore stale/incompatible candidate
      }
    }
  };

  const flushLocalCandidates = (callId: string) => {
    const queued = localPendingCandidatesRef.current.splice(0);
    for (const cand of queued) {
      void addIceCandidate(callId, me.uid, cand);
    }
  };

  const queueRemoteCandidate = async (pc: RTCPeerConnection, cand: RTCIceCandidateInit) => {
    if (!pc.remoteDescription) {
      remotePendingCandidatesRef.current.push(cand);
      return;
    }
    try {
      await pc.addIceCandidate(new RTCIceCandidate(cand));
    } catch {
      // ignore out-of-order candidate
    }
  };

  const markConnected = () => {
    if (endedRef.current) return;
    if (disconnectTimerRef.current) {
      window.clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    stopAllTones();
    setPeerAnswered(true);
    setStatus('connected');
    if (!startedAtRef.current) startedAtRef.current = Date.now();
    attachAndPlayRemote();
  };

  const finalize = (outcome: CallLogEntry['outcome']) => {
    if (endedRef.current) return;
    endedRef.current = true;
    stopAllTones();

    if (disconnectTimerRef.current) {
      window.clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    unsubDocRef.current?.();
    unsubDocRef.current = null;
    unsubCandRef.current?.();
    unsubCandRef.current = null;

    const durationSec = startedAtRef.current
      ? Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000))
      : 0;

    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    remoteStreamRef.current.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    pcRef.current = null;

    if (callIdRef.current) {
      const id = callIdRef.current;
      const finalStatus = outcome === 'rejected' ? 'rejected' : 'ended';
      updateCallSignal(id, { status: finalStatus })
        .catch(() => {})
        .finally(() => {
          setTimeout(() => cleanupCallSignal(id), 3000);
        });
    }

    onEnd({
      id: `call_${Date.now()}`,
      peerUid,
      peerName,
      peerPhoto,
      callType,
      direction: isIncoming ? 'incoming' : 'outgoing',
      outcome,
      durationSec,
      timestamp: Date.now(),
    });
  };

  const setupPeerConnection = async (mode: 'user' | 'environment') => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: callType === 'video' ? { facingMode: mode } : false,
    });
    localStreamRef.current = stream;

    if (localVideoRef.current && callType === 'video') {
      localVideoRef.current.srcObject = stream;
      localVideoRef.current.play().catch(() => {});
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;

    stream.getTracks().forEach((track) => {
      track.enabled = true;
      pc.addTrack(track, stream);
    });

    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      const init = e.candidate.toJSON();
      if (callIdRef.current) {
        void addIceCandidate(callIdRef.current, me.uid, init);
      } else {
        localPendingCandidatesRef.current.push(init);
      }
    };

    pc.ontrack = (e) => {
      const remote = remoteStreamRef.current;
      // Add individual track to support browsers where e.streams is empty
      const incomingTracks = e.streams?.[0]?.getTracks() || [e.track];
      for (const track of incomingTracks) {
        if (!remote.getTracks().some((t) => t.id === track.id)) {
          remote.addTrack(track);
        }
      }
      attachAndPlayRemote();
    };

    const handleConnChange = () => {
      const state = pc.connectionState;
      const iceState = pc.iceConnectionState;
      if (state === 'connected' || iceState === 'connected' || iceState === 'completed') {
        markConnected();
      } else if (state === 'failed' || iceState === 'failed') {
        finalize(startedAtRef.current ? 'answered' : 'ended');
      } else if (state === 'disconnected' || iceState === 'disconnected') {
        if (!disconnectTimerRef.current) {
          disconnectTimerRef.current = window.setTimeout(() => {
            if (!endedRef.current && pcRef.current) {
              const s = pcRef.current.connectionState;
              const i = pcRef.current.iceConnectionState;
              if (s === 'disconnected' || s === 'failed' || i === 'disconnected' || i === 'failed') {
                finalize(startedAtRef.current ? 'answered' : 'ended');
              }
            }
          }, 5000);
        }
      }
    };

    pc.onconnectionstatechange = handleConnChange;
    pc.oniceconnectionstatechange = handleConnChange;

    return pc;
  };

  // Timer when connected
  useEffect(() => {
    if (status !== 'connected') return;
    const t = window.setInterval(() => {
      if (startedAtRef.current) {
        setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }
    }, 1000);
    return () => clearInterval(t);
  }, [status]);

  // Incoming ringing sound & Outgoing calling (ringback) sound
  useEffect(() => {
    if (isIncoming && status === 'ringing') {
      callingToneRef.current?.stop();
      getRingtone().start();
    } else if (!isIncoming && status === 'connecting' && !peerAnswered) {
      ringtoneRef.current?.stop();
      getCallingTone().start();
    } else {
      stopAllTones();
    }
    return () => {
      stopAllTones();
    };
  }, [isIncoming, status, peerAnswered]);

  // Outgoing call setup: create offer FIRST so receiver gets it immediately on ring
  useEffect(() => {
    if (!outgoingTarget) return;
    unlockAudio();

    const startOutgoing = async () => {
      try {
        const pc = await setupPeerConnection(facingMode);
        if (endedRef.current) {
          pc.close();
          return;
        }
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: callType === 'video',
        });
        await pc.setLocalDescription(offer);

        const callId = await createCallSignal({
          fromUid: me.uid,
          fromName: me.displayName,
          fromPhoto: me.photoURL || '',
          toUid: outgoingTarget.peer.uid,
          callType: outgoingTarget.callType,
          status: 'ringing',
          offer: JSON.stringify(offer),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });

        if (endedRef.current) {
          void updateCallSignal(callId, { status: 'ended' }).then(() =>
            setTimeout(() => cleanupCallSignal(callId), 3000)
          );
          return;
        }

        callIdRef.current = callId;
        flushLocalCandidates(callId);

        unsubCandRef.current = subscribeIceCandidates(callId, me.uid, (cand) => {
          void queueRemoteCandidate(pc, cand);
        });

        unsubDocRef.current = subscribeCallDoc(callId, async (sig) => {
          if (!sig || sig.status === 'rejected') {
            finalize('rejected');
            return;
          }
          if (sig.status === 'ended') {
            finalize(startedAtRef.current ? 'answered' : 'ended');
            return;
          }
          if (sig.status === 'answered') {
            setPeerAnswered(true);
            callingToneRef.current?.stop();
          }
          if (sig.answer && !pc.currentRemoteDescription) {
            try {
              await pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(sig.answer)));
              await flushRemoteCandidates(pc);
              setPeerAnswered(true);
              callingToneRef.current?.stop();
              if (!startedAtRef.current) startedAtRef.current = Date.now();
              setStatus('connected');
              attachAndPlayRemote();
            } catch {
              // ignore duplicate description errors
            }
          }
        });
      } catch {
        setMediaError('Camera or microphone permission is required to place a call.');
        stopAllTones();
      }
    };

    void startOutgoing();
    return () => {
      unsubDocRef.current?.();
      unsubCandRef.current?.();
      if (disconnectTimerRef.current) window.clearTimeout(disconnectTimerRef.current);
      stopAllTones();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      pcRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Incoming call monitor (detect if caller hangs up while ringing/active & keep latest offer)
  useEffect(() => {
    if (!incomingSignal) return;
    const unsub = subscribeCallDoc(incomingSignal.id, (sig) => {
      if (sig?.offer) {
        latestOfferRef.current = sig.offer;
        if (offerWaiterRef.current) {
          offerWaiterRef.current(sig.offer);
          offerWaiterRef.current = null;
        }
      }
      if (!sig || sig.status === 'ended' || sig.status === 'rejected') {
        finalize(startedAtRef.current ? 'answered' : 'missed');
      }
    });
    unsubDocRef.current = unsub;
    return () => {
      unsub();
      unsubCandRef.current?.();
      if (disconnectTimerRef.current) window.clearTimeout(disconnectTimerRef.current);
      stopAllTones();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingSignal?.id]);

  const waitForOffer = (timeoutMs = 8000): Promise<string> => {
    if (latestOfferRef.current) return Promise.resolve(latestOfferRef.current);
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        offerWaiterRef.current = null;
        reject(new Error('Call setup timed out.'));
      }, timeoutMs);
      offerWaiterRef.current = (offer) => {
        window.clearTimeout(timer);
        resolve(offer);
      };
    });
  };

  const handleAnswer = async () => {
    if (!incomingSignal) return;
    unlockAudio();
    stopAllTones();
    setMediaError('');
    setStatus('connecting');
    setPeerAnswered(true);

    try {
      const pc = await setupPeerConnection(facingMode);
      const offerJson = await waitForOffer();
      if (endedRef.current) {
        pc.close();
        return;
      }

      await pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(offerJson)));
      await flushRemoteCandidates(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      callIdRef.current = incomingSignal.id;
      flushLocalCandidates(incomingSignal.id);

      unsubCandRef.current = subscribeIceCandidates(incomingSignal.id, me.uid, (cand) => {
        void queueRemoteCandidate(pc, cand);
      });

      await updateCallSignal(incomingSignal.id, {
        status: 'answered',
        answer: JSON.stringify(answer),
      });

      startedAtRef.current = Date.now();
      setStatus('connected');
      attachAndPlayRemote();
    } catch {
      setMediaError('Could not access microphone/camera to answer the call.');
    }
  };

  const toggleMute = () => {
    const next = !muted;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    speakerOnRef.current = next;
    if (callType === 'video') {
      if (remoteVideoRef.current) {
        remoteVideoRef.current.muted = !next;
        if (next) remoteVideoRef.current.play().catch(() => {});
      }
    } else if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = !next;
      if (next) remoteAudioRef.current.play().catch(() => {});
    }
    setSpeakerOn(next);
  };

  const switchCamera = async () => {
    if (callType !== 'video' || !pcRef.current) return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode },
      });
      const newTrack = newStream.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && newTrack) {
        await sender.replaceTrack(newTrack);
      }
      const oldTrack = localStreamRef.current?.getVideoTracks()[0];
      if (localStreamRef.current && newTrack) {
        if (oldTrack) {
          oldTrack.stop();
          localStreamRef.current.removeTrack(oldTrack);
        }
        localStreamRef.current.addTrack(newTrack);
      }
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
        localVideoRef.current.play().catch(() => {});
      }
      setFacingMode(nextMode);
      setMirrorLocal(nextMode === 'user');
    } catch {
      // ignore if device only has one camera
    }
  };

  const handleOverlayTap = () => {
    unlockAudio();
    if (audioBlocked) {
      attachAndPlayRemote();
    }
    if (isIncoming && status === 'ringing') {
      getRingtone().start();
    } else if (!isIncoming && status === 'connecting' && !peerAnswered) {
      getCallingTone().start();
    }
  };

  return (
    <div
      onPointerDown={handleOverlayTap}
      className="fixed inset-0 z-50 bg-[#0b141a] text-white flex flex-col justify-between overflow-hidden"
    >
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {callType === 'video' ? (
        <div className="absolute inset-0">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover bg-[#111b21]"
          />
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            style={{
              transform: mirrorLocal ? 'scaleX(-1)' : 'none',
              filter: activeFilterCss,
            }}
            className="w-28 h-40 sm:w-36 sm:h-48 object-cover rounded-2xl border-2 border-white/25 shadow-2xl absolute top-6 right-4 bg-[#202c33] transition-[filter] duration-200"
          />
          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/70 to-transparent pointer-events-none" />
          <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/85 to-transparent pointer-events-none" />
        </div>
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background: 'linear-gradient(to bottom, var(--dc-deep), #0b141a 55%, #0b141a 100%)',
          }}
        />
      )}

      {/* Top Caller Info */}
      <div
        className={`relative z-10 flex flex-col items-center px-6 text-center transition-all ${
          callType === 'video' && status === 'connected' ? 'pt-10' : 'pt-16 sm:pt-20'
        }`}
      >
        {(callType === 'audio' || status !== 'connected') && (
          <div className="relative mb-5">
            {(status === 'ringing' || (status === 'connecting' && !peerAnswered)) && (
              <div className="absolute inset-0 rounded-full dc-bg-primary animate-ring-pulse" />
            )}
            <Avatar src={peerPhoto} name={peerName} size="xl" className="relative z-10 shadow-2xl" />
          </div>
        )}
        <h2 className="text-2xl font-bold tracking-tight drop-shadow">{peerName}</h2>
        <p className="text-sm text-white/80 mt-1 drop-shadow">
          {mediaError
            ? mediaError
            : status === 'ringing'
              ? `Incoming ${callType} call…`
              : status === 'connecting'
                ? peerAnswered
                  ? 'Connecting…'
                  : `Calling (${callType})…`
                : formatDuration(elapsedSec)}
        </p>

        {audioBlocked && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              unlockAudio();
              attachAndPlayRemote();
            }}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full dc-bg-primary text-white text-xs font-semibold shadow-lg animate-fade-up"
          >
            <Volume2 className="w-3.5 h-3.5" />
            Tap for sound
          </button>
        )}
      </div>

      {/* Bottom Controls + Live Camera Filters */}
      <div className="relative z-10 pb-12 sm:pb-14 px-4 flex flex-col items-center gap-4">
        {callType === 'video' && filtersOpen && !(isIncoming && status === 'ringing') && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md flex items-center gap-2 overflow-x-auto px-2 py-2 rounded-2xl bg-black/50 backdrop-blur-md border border-white/15 animate-fade-up"
          >
            <button
              type="button"
              onClick={() => setMirrorLocal((m) => !m)}
              className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition active:scale-95 ${
                mirrorLocal ? 'dc-bg-primary text-white' : 'bg-white/15 text-white/90'
              }`}
              title="Toggle mirror"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              Mirror
            </button>
            <div className="w-px h-5 bg-white/20 shrink-0" />
            {CAMERA_FILTERS.map((f) => {
              const active = filterId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterId(f.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition active:scale-95 ${
                    active ? 'bg-white text-[#0b141a] shadow' : 'bg-white/15 text-white/90 hover:bg-white/25'
                  }`}
                >
                  {f.name}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-center gap-4 sm:gap-5">
          {isIncoming && status === 'ringing' ? (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  finalize('rejected');
                }}
                aria-label="Decline call"
                className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center shadow-lg transition active:scale-95"
              >
                <PhoneOff className="w-7 h-7" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleAnswer();
                }}
                aria-label="Accept call"
                className="w-16 h-16 rounded-full dc-bg-primary flex items-center justify-center shadow-lg transition active:scale-95 animate-pulse"
              >
                <Phone className="w-7 h-7" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMute();
                }}
                aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                className={`p-3.5 rounded-full transition active:scale-95 ${
                  muted ? 'bg-white text-[#0b141a]' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSpeaker();
                }}
                aria-label={speakerOn ? 'Mute speaker' : 'Enable speaker'}
                className={`p-3.5 rounded-full transition active:scale-95 ${
                  !speakerOn ? 'bg-white text-[#0b141a]' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                {speakerOn ? <Volume2 className="w-6 h-6" /> : <VolumeX className="w-6 h-6" />}
              </button>

              {callType === 'video' && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFiltersOpen((v) => !v);
                    }}
                    aria-label="Camera filters"
                    title="Filters & Mirror"
                    className={`p-3.5 rounded-full transition active:scale-95 ${
                      filtersOpen || filterId !== 'none'
                        ? 'dc-bg-primary text-white'
                        : 'bg-white/15 hover:bg-white/25 text-white'
                    }`}
                  >
                    <Sparkles className="w-6 h-6" />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void switchCamera();
                    }}
                    aria-label="Switch camera"
                    className="p-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition active:scale-95"
                  >
                    <SwitchCamera className="w-6 h-6" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  finalize(startedAtRef.current ? 'answered' : 'ended');
                }}
                aria-label="End call"
                className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center shadow-lg transition active:scale-95"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
