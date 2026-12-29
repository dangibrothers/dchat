import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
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
import { IncomingRingtone, OutgoingCallTone } from '../utils/sounds';
import { Avatar } from './Avatar';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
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
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [mediaError, setMediaError] = useState('');

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const callIdRef = useRef<string | null>(incomingSignal?.id || null);
  const ringtoneRef = useRef<IncomingRingtone>(new IncomingRingtone());
  const callingToneRef = useRef<OutgoingCallTone>(new OutgoingCallTone());
  const startedAtRef = useRef<number | null>(null);
  const endedRef = useRef(false);

  const finalize = (outcome: CallLogEntry['outcome']) => {
    if (endedRef.current) return;
    endedRef.current = true;
    ringtoneRef.current.stop();
    callingToneRef.current.stop();

    const durationSec = startedAtRef.current
      ? Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000))
      : 0;

    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    pcRef.current = null;

    if (callIdRef.current) {
      const id = callIdRef.current;
      updateCallSignal(id, { status: outcome === 'rejected' ? 'rejected' : 'ended' })
        .catch(() => {})
        .finally(() => {
          setTimeout(() => cleanupCallSignal(id), 1500);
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

  const setupPeerConnection = async (callId: string, mode: 'user' | 'environment') => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: callType === 'video' ? { facingMode: mode } : false,
    });
    localStreamRef.current = stream;
    if (localVideoRef.current && callType === 'video') {
      localVideoRef.current.srcObject = stream;
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;

    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        addIceCandidate(callId, me.uid, e.candidate.toJSON());
      }
    };

    pc.ontrack = (e) => {
      const [remoteStream] = e.streams;
      if (callType === 'video' && remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setStatus('connected');
        if (!startedAtRef.current) startedAtRef.current = Date.now();
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        finalize('ended');
      }
    };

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
      callingToneRef.current.stop();
      ringtoneRef.current.start();
    } else if (!isIncoming && status === 'connecting') {
      ringtoneRef.current.stop();
      callingToneRef.current.start();
    } else {
      ringtoneRef.current.stop();
      callingToneRef.current.stop();
    }
    return () => {
      ringtoneRef.current.stop();
      callingToneRef.current.stop();
    };
  }, [isIncoming, status]);

  // Outgoing call setup
  useEffect(() => {
    if (!outgoingTarget) return;
    let unsubDoc: (() => void) | null = null;
    let unsubCand: (() => void) | null = null;

    const startOutgoing = async () => {
      try {
        const callId = await createCallSignal({
          fromUid: me.uid,
          fromName: me.displayName,
          fromPhoto: me.photoURL || '',
          toUid: outgoingTarget.peer.uid,
          callType: outgoingTarget.callType,
          status: 'ringing',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        callIdRef.current = callId;

        const pc = await setupPeerConnection(callId, facingMode);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await updateCallSignal(callId, { offer: JSON.stringify(offer) });

        unsubCand = subscribeIceCandidates(callId, me.uid, async (cand) => {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          } catch {
            // ignore out-of-order candidate
          }
        });

        unsubDoc = subscribeCallDoc(callId, async (sig) => {
          if (!sig || sig.status === 'rejected') {
            finalize('rejected');
            return;
          }
          if (sig.status === 'ended') {
            finalize('ended');
            return;
          }
          if (sig.answer && !pc.currentRemoteDescription) {
            await pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(sig.answer)));
            setStatus('connected');
            if (!startedAtRef.current) startedAtRef.current = Date.now();
          }
        });
      } catch {
        setMediaError('Camera or microphone permission is required to place a call.');
      }
    };

    startOutgoing();
    return () => {
      unsubDoc?.();
      unsubCand?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Incoming call monitor (detect if caller hangs up while ringing)
  useEffect(() => {
    if (!incomingSignal) return;
    const unsub = subscribeCallDoc(incomingSignal.id, (sig) => {
      if (!sig || sig.status === 'ended') {
        finalize(startedAtRef.current ? 'ended' : 'missed');
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingSignal?.id]);

  const handleAnswer = async () => {
    if (!incomingSignal) return;
    ringtoneRef.current.stop();
    setStatus('connecting');
    try {
      const pc = await setupPeerConnection(incomingSignal.id, facingMode);
      if (incomingSignal.offer) {
        await pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(incomingSignal.offer)));
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await updateCallSignal(incomingSignal.id, {
        status: 'answered',
        answer: JSON.stringify(answer),
      });
      startedAtRef.current = Date.now();
      setStatus('connected');

      subscribeIceCandidates(incomingSignal.id, me.uid, async (cand) => {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // ignore
        }
      });
    } catch {
      setMediaError('Could not access microphone/camera to answer the call.');
    }
  };

  const toggleMute = () => {
    const next = !muted;
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    setMuted(next);
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    if (remoteAudioRef.current) remoteAudioRef.current.muted = !next;
    if (remoteVideoRef.current) remoteVideoRef.current.muted = !next;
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
      localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
      if (localStreamRef.current && newTrack) {
        localStreamRef.current.removeTrack(localStreamRef.current.getVideoTracks()[0]);
        localStreamRef.current.addTrack(newTrack);
      }
      if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      setFacingMode(nextMode);
    } catch {
      // ignore if device only has one camera
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0b141a] text-white flex flex-col justify-between overflow-hidden">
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
            className="w-28 h-40 sm:w-36 sm:h-48 object-cover rounded-2xl border-2 border-white/20 shadow-2xl absolute top-6 right-4 bg-[#202c33]"
          />
          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/70 to-transparent pointer-events-none" />
          <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />
        </div>
      ) : (
        <div className="absolute inset-0 bg-gradient-to-b from-[#025144] via-[#0b141a] to-[#0b141a]" />
      )}

      {/* Top Caller Info */}
      <div className="relative z-10 flex flex-col items-center pt-16 sm:pt-20 px-6 text-center">
        <div className="relative">
          {status === 'ringing' && (
            <div className="absolute inset-0 rounded-full bg-[#00a884] animate-ring-pulse" />
          )}
          <Avatar src={peerPhoto} name={peerName} size="xl" className="relative z-10 shadow-2xl" />
        </div>
        <h2 className="mt-5 text-2xl font-bold tracking-tight">{peerName}</h2>
        <p className="text-sm text-white/75 mt-1">
          {mediaError
            ? mediaError
            : status === 'ringing'
              ? `Incoming ${callType} call…`
              : status === 'connecting'
                ? `Calling (${callType})…`
                : formatDuration(elapsedSec)}
        </p>
        <span className="mt-2 text-[11px] uppercase tracking-wider text-[#00a884] font-medium">
          Peer-to-Peer Encrypted
        </span>
      </div>

      {/* Bottom Controls */}
      <div className="relative z-10 pb-12 sm:pb-14 px-6 flex items-center justify-center gap-5">
        {isIncoming && status === 'ringing' ? (
          <>
            <button
              type="button"
              onClick={() => finalize('rejected')}
              aria-label="Decline call"
              className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center shadow-lg transition"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
            <button
              type="button"
              onClick={handleAnswer}
              aria-label="Accept call"
              className="w-16 h-16 rounded-full bg-[#00a884] hover:bg-[#008069] flex items-center justify-center shadow-lg transition"
            >
              <Phone className="w-7 h-7" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
              className={`w-13 h-13 p-3.5 rounded-full transition ${
                muted ? 'bg-white text-[#0b141a]' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </button>

            <button
              type="button"
              onClick={toggleSpeaker}
              aria-label={speakerOn ? 'Mute speaker' : 'Enable speaker'}
              className={`p-3.5 rounded-full transition ${
                !speakerOn ? 'bg-white text-[#0b141a]' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {speakerOn ? <Volume2 className="w-6 h-6" /> : <VolumeX className="w-6 h-6" />}
            </button>

            {callType === 'video' && (
              <button
                type="button"
                onClick={switchCamera}
                aria-label="Switch camera"
                className="p-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition"
              >
                <SwitchCamera className="w-6 h-6" />
              </button>
            )}

            <button
              type="button"
              onClick={() => finalize(startedAtRef.current ? 'answered' : 'ended')}
              aria-label="End call"
              className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center shadow-lg transition"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
