import type { ChatMessage, UserProfile } from '../types';
import { localDb } from './localDb';
import { sendRelayEnvelope } from './relayService';

/**
 * Direct Device-to-Device (WebRTC RTCDataChannel) file, video, and voice note transfer engine.
 * Zero file bytes ever touch the cloud database — only tiny ephemeral signaling packets
 * (< 4 KB) cross the Burn-After-Delivery relay and are immediately deleted.
 */

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

// 16 KB chunks are universally safe across Chrome, Brave, Firefox, Safari, and Android WebView
const CHUNK_SIZE = 16 * 1024;
const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB backpressure cap
const CONNECT_TIMEOUT_MS = 25_000;

export interface P2PTransferMeta {
  messageId: string;
  chatId: string;
  senderUid: string;
  senderName: string;
  senderPhoto?: string;
  type: ChatMessage['type'];
  text: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  durationSec?: number;
  waveform?: number[];
  replyTo?: ChatMessage['replyTo'];
  viewOnce?: boolean;
  forwarded?: boolean;
  timestamp: number;
  expiresAt?: number;
}

export interface P2PSignalEnvelope {
  _dchatP2P: true;
  action: 'offer' | 'answer' | 'ice' | 'cancel';
  transferId: string;
  meta?: P2PTransferMeta;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export interface TransferCallbacks {
  onIncomingMeta?: (meta: P2PTransferMeta, transferId: string) => void;
  onProgress?: (update: {
    messageId: string;
    chatId: string;
    direction: 'send' | 'receive';
    state: NonNullable<ChatMessage['transferState']>;
    progress: number;
    transferredBytes: number;
    totalBytes: number;
    error?: string;
  }) => void;
  onReceivedComplete?: (meta: P2PTransferMeta, blob: Blob, objectUrl: string) => void;
}

interface OutgoingSession {
  transferId: string;
  toUid: string;
  messageId: string;
  chatId: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  pendingIce: RTCIceCandidateInit[];
  blob: Blob;
  totalBytes: number;
  canceled: boolean;
  timer: number | null;
  completed: boolean;
}

interface IncomingSession {
  transferId: string;
  fromUid: string;
  meta: P2PTransferMeta;
  pc: RTCPeerConnection;
  chunks: ArrayBuffer[];
  receivedBytes: number;
  lastEmitAt: number;
  pendingIce: RTCIceCandidateInit[];
  canceled: boolean;
  completed: boolean;
  timer: number | null;
}

// In-memory cache of playable blob: URLs keyed by messageId
const objectUrlCache = new Map<string, string>();
// Retain sender's File/Blob in memory for 1-tap Retry if peer was offline
const retryBlobCache = new Map<string, { blob: Blob; meta: P2PTransferMeta; recipients: string[] }>();

const outgoingSessions = new Map<string, OutgoingSession>();
const incomingSessions = new Map<string, IncomingSession>();

let activeCallbacks: TransferCallbacks = {};

export function setP2PTransferCallbacks(cb: TransferCallbacks) {
  activeCallbacks = cb;
}

export function registerLocalObjectUrl(messageId: string, blob: Blob): string {
  const existing = objectUrlCache.get(messageId);
  if (existing) return existing;
  const url = URL.createObjectURL(blob);
  objectUrlCache.set(messageId, url);
  return url;
}

export function getCachedObjectUrl(messageId: string): string | undefined {
  return objectUrlCache.get(messageId);
}

export function revokeLocalObjectUrl(messageId: string) {
  const url = objectUrlCache.get(messageId);
  if (url) {
    URL.revokeObjectURL(url);
    objectUrlCache.delete(messageId);
  }
  retryBlobCache.delete(messageId);
}

export async function resolveLocalMediaUrl(uid: string, msg: ChatMessage): Promise<string | undefined> {
  if (msg.mediaDataUrl) return msg.mediaDataUrl;
  const cached = objectUrlCache.get(msg.id);
  if (cached) return cached;
  const key = msg.localMediaId || msg.id;
  const rec = await localDb.getMediaBlob(uid, key);
  if (!rec?.blob) return undefined;
  return registerLocalObjectUrl(msg.id, rec.blob);
}

export function canRetryDirectTransfer(messageId: string): boolean {
  return retryBlobCache.has(messageId);
}

export function isP2PSignalPayload(data: unknown): data is P2PSignalEnvelope {
  return (
    Boolean(data) &&
    typeof data === 'object' &&
    (data as P2PSignalEnvelope)._dchatP2P === true &&
    typeof (data as P2PSignalEnvelope).action === 'string' &&
    typeof (data as P2PSignalEnvelope).transferId === 'string'
  );
}

function cleanupOutgoing(transferId: string) {
  const s = outgoingSessions.get(transferId);
  if (!s) return;
  if (s.timer) clearTimeout(s.timer);
  try {
    s.dc?.close();
  } catch {
    // ignore
  }
  try {
    s.pc.close();
  } catch {
    // ignore
  }
  outgoingSessions.delete(transferId);
}

function cleanupIncoming(transferId: string) {
  const s = incomingSessions.get(transferId);
  if (!s) return;
  if (s.timer) clearTimeout(s.timer);
  try {
    s.pc.close();
  } catch {
    // ignore
  }
  incomingSessions.delete(transferId);
}

function sendSignal(fromUid: string, toUid: string, chatId: string, signal: P2PSignalEnvelope) {
  return sendRelayEnvelope(fromUid, toUid, chatId, 'message', signal).catch((err) => {
    console.warn('P2P signal send error:', err);
  });
}

async function streamBlobOverChannel(session: OutgoingSession) {
  const { dc, blob, totalBytes, messageId, chatId } = session;
  if (!dc) return;

  let offset = 0;
  let lastEmitAt = 0;
  dc.bufferedAmountLowThreshold = 256 * 1024;

  const emitProgress = (bytes: number, state: NonNullable<ChatMessage['transferState']>, force = false) => {
    const now = Date.now();
    if (!force && now - lastEmitAt < 120) return;
    lastEmitAt = now;
    const progress = totalBytes > 0 ? Math.min(100, Math.round((bytes / totalBytes) * 100)) : 100;
    activeCallbacks.onProgress?.({
      messageId,
      chatId,
      direction: 'send',
      state,
      progress,
      transferredBytes: bytes,
      totalBytes,
    });
  };

  emitProgress(0, 'transferring', true);

  const waitForBuffer = () =>
    new Promise<void>((resolve) => {
      if (dc.readyState !== 'open' || dc.bufferedAmount <= MAX_BUFFERED_BYTES || session.canceled) {
        resolve();
        return;
      }
      const onLow = () => {
        dc.removeEventListener('bufferedamountlow', onLow);
        resolve();
      };
      dc.addEventListener('bufferedamountlow', onLow);
      // Safety fallback in case browser skips event
      setTimeout(() => {
        dc.removeEventListener('bufferedamountlow', onLow);
        resolve();
      }, 250);
    });

  try {
    while (offset < totalBytes) {
      if (session.canceled || dc.readyState !== 'open') {
        if (!session.canceled) {
          activeCallbacks.onProgress?.({
            messageId,
            chatId,
            direction: 'send',
            state: 'failed',
            progress: totalBytes > 0 ? Math.round((offset / totalBytes) * 100) : 0,
            transferredBytes: offset,
            totalBytes,
            error: 'Connection lost. Tap retry.',
          });
        }
        return;
      }
      if (dc.bufferedAmount > MAX_BUFFERED_BYTES) {
        await waitForBuffer();
        continue;
      }
      const slice = blob.slice(offset, offset + CHUNK_SIZE);
      const buf = await slice.arrayBuffer();
      dc.send(buf);
      offset += buf.byteLength;
      emitProgress(offset, 'transferring');
    }

    // Signal EOF cleanly so receiver knows exact completion even if size is 0
    dc.send(JSON.stringify({ _eof: true, totalBytes }));
    session.completed = true;
    emitProgress(totalBytes, 'completed', true);
    // Allow final buffered bytes to flush before tearing down PC
    setTimeout(() => cleanupOutgoing(session.transferId), 4000);
  } catch (err) {
    console.warn('Direct transfer stream error:', err);
    activeCallbacks.onProgress?.({
      messageId,
      chatId,
      direction: 'send',
      state: 'failed',
      progress: totalBytes > 0 ? Math.round((offset / totalBytes) * 100) : 0,
      transferredBytes: offset,
      totalBytes,
      error: 'Transfer interrupted. Tap retry.',
    });
    cleanupOutgoing(session.transferId);
  }
}

export async function startDirectFileTransfer(
  me: UserProfile,
  recipients: string[],
  blob: Blob,
  meta: P2PTransferMeta
): Promise<string> {
  // Always ensure sender can play/download immediately from device memory + IndexedDB
  const localUrl = registerLocalObjectUrl(meta.messageId, blob);
  retryBlobCache.set(meta.messageId, { blob, meta, recipients });

  const targets = recipients.filter((uid) => uid && uid !== me.uid);
  if (targets.length === 0) {
    activeCallbacks.onProgress?.({
      messageId: meta.messageId,
      chatId: meta.chatId,
      direction: 'send',
      state: 'waiting',
      progress: 0,
      transferredBytes: 0,
      totalBytes: blob.size,
      error: 'No recipient available.',
    });
    return localUrl;
  }

  for (const toUid of targets) {
    const transferId = `ft_${meta.messageId}_${toUid.slice(0, 6)}_${Date.now().toString(36)}`;
    const pc = new RTCPeerConnection(ICE_SERVERS);
    const dc = pc.createDataChannel('dchat-file', { ordered: true });
    dc.binaryType = 'arraybuffer';

    const session: OutgoingSession = {
      transferId,
      toUid,
      messageId: meta.messageId,
      chatId: meta.chatId,
      pc,
      dc,
      pendingIce: [],
      blob,
      totalBytes: blob.size,
      canceled: false,
      completed: false,
      timer: null,
    };
    outgoingSessions.set(transferId, session);

    activeCallbacks.onProgress?.({
      messageId: meta.messageId,
      chatId: meta.chatId,
      direction: 'send',
      state: 'connecting',
      progress: 0,
      transferredBytes: 0,
      totalBytes: blob.size,
    });

    session.timer = window.setTimeout(() => {
      if (!session.completed && dc.readyState !== 'open' && !session.canceled) {
        activeCallbacks.onProgress?.({
          messageId: meta.messageId,
          chatId: meta.chatId,
          direction: 'send',
          state: 'waiting',
          progress: 0,
          transferredBytes: 0,
          totalBytes: blob.size,
          error: 'Waiting for friend to open chat',
        });
        sendSignal(me.uid, toUid, meta.chatId, {
          _dchatP2P: true,
          action: 'cancel',
          transferId,
        });
        cleanupOutgoing(transferId);
      }
    }, CONNECT_TIMEOUT_MS);

    pc.onicecandidate = (e) => {
      if (e.candidate && !session.canceled) {
        sendSignal(me.uid, toUid, meta.chatId, {
          _dchatP2P: true,
          action: 'ice',
          transferId,
          candidate: e.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if ((pc.connectionState === 'failed' || pc.connectionState === 'disconnected') && !session.completed && !session.canceled) {
        activeCallbacks.onProgress?.({
          messageId: meta.messageId,
          chatId: meta.chatId,
          direction: 'send',
          state: 'waiting',
          progress: 0,
          transferredBytes: 0,
          totalBytes: blob.size,
          error: 'Friend offline or connection lost',
        });
        cleanupOutgoing(transferId);
      }
    };

    dc.onopen = () => {
      if (session.timer) clearTimeout(session.timer);
      streamBlobOverChannel(session);
    };

    dc.onerror = () => {
      if (!session.completed && !session.canceled) {
        activeCallbacks.onProgress?.({
          messageId: meta.messageId,
          chatId: meta.chatId,
          direction: 'send',
          state: 'failed',
          progress: 0,
          transferredBytes: 0,
          totalBytes: blob.size,
          error: 'Transfer failed. Tap retry.',
        });
        cleanupOutgoing(transferId);
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await sendSignal(me.uid, toUid, meta.chatId, {
      _dchatP2P: true,
      action: 'offer',
      transferId,
      meta: { ...meta, fileSize: blob.size },
      sdp: pc.localDescription?.toJSON(),
    });
  }

  return localUrl;
}

export async function retryDirectTransfer(me: UserProfile, messageId: string): Promise<boolean> {
  const cached = retryBlobCache.get(messageId);
  if (!cached) return false;
  await startDirectFileTransfer(me, cached.recipients, cached.blob, cached.meta);
  return true;
}

export function cancelDirectTransfer(meUid: string, messageId: string) {
  for (const [tid, s] of outgoingSessions.entries()) {
    if (s.messageId === messageId) {
      s.canceled = true;
      sendSignal(meUid, s.toUid, s.chatId, {
        _dchatP2P: true,
        action: 'cancel',
        transferId: tid,
      });
      cleanupOutgoing(tid);
      activeCallbacks.onProgress?.({
        messageId,
        chatId: s.chatId,
        direction: 'send',
        state: 'canceled',
        progress: 0,
        transferredBytes: 0,
        totalBytes: s.totalBytes,
      });
    }
  }
  for (const [tid, s] of incomingSessions.entries()) {
    if (s.meta.messageId === messageId) {
      s.canceled = true;
      sendSignal(meUid, s.fromUid, s.meta.chatId, {
        _dchatP2P: true,
        action: 'cancel',
        transferId: tid,
      });
      cleanupIncoming(tid);
      activeCallbacks.onProgress?.({
        messageId,
        chatId: s.meta.chatId,
        direction: 'receive',
        state: 'canceled',
        progress: 0,
        transferredBytes: s.receivedBytes,
        totalBytes: s.meta.fileSize,
      });
    }
  }
}

export async function handleP2PSignal(
  meUid: string,
  fromUid: string,
  chatId: string,
  signal: P2PSignalEnvelope
): Promise<void> {
  const { action, transferId } = signal;

  if (action === 'cancel') {
    const inc = incomingSessions.get(transferId);
    if (inc) {
      inc.canceled = true;
      activeCallbacks.onProgress?.({
        messageId: inc.meta.messageId,
        chatId: inc.meta.chatId,
        direction: 'receive',
        state: 'canceled',
        progress: 0,
        transferredBytes: inc.receivedBytes,
        totalBytes: inc.meta.fileSize,
      });
      cleanupIncoming(transferId);
    }
    const out = outgoingSessions.get(transferId);
    if (out) {
      out.canceled = true;
      cleanupOutgoing(transferId);
    }
    return;
  }

  if (action === 'offer' && signal.meta && signal.sdp) {
    // Reject spoofed sender or mismatched chat thread
    if (signal.meta.senderUid !== fromUid || signal.meta.chatId !== chatId) return;

    const meta = signal.meta;
    activeCallbacks.onIncomingMeta?.(meta, transferId);

    const pc = new RTCPeerConnection(ICE_SERVERS);
    const session: IncomingSession = {
      transferId,
      fromUid,
      meta,
      pc,
      chunks: [],
      receivedBytes: 0,
      lastEmitAt: 0,
      pendingIce: [],
      canceled: false,
      completed: false,
      timer: null,
    };
    incomingSessions.set(transferId, session);

    session.timer = window.setTimeout(() => {
      if (!session.completed && !session.canceled) {
        activeCallbacks.onProgress?.({
          messageId: meta.messageId,
          chatId: meta.chatId,
          direction: 'receive',
          state: 'failed',
          progress: meta.fileSize > 0 ? Math.round((session.receivedBytes / meta.fileSize) * 100) : 0,
          transferredBytes: session.receivedBytes,
          totalBytes: meta.fileSize,
          error: 'Connection timed out',
        });
        cleanupIncoming(transferId);
      }
    }, CONNECT_TIMEOUT_MS + 15_000);

    pc.onicecandidate = (e) => {
      if (e.candidate && !session.canceled) {
        sendSignal(meUid, fromUid, chatId, {
          _dchatP2P: true,
          action: 'ice',
          transferId,
          candidate: e.candidate.toJSON(),
        });
      }
    };

    const finalizeReceive = async () => {
      if (session.completed || session.canceled) return;
      session.completed = true;
      if (session.timer) clearTimeout(session.timer);
      const blob = new Blob(session.chunks, {
        type: meta.mimeType || 'application/octet-stream',
      });
      session.chunks = [];
      const objectUrl = registerLocalObjectUrl(meta.messageId, blob);
      activeCallbacks.onReceivedComplete?.(meta, blob, objectUrl);
      activeCallbacks.onProgress?.({
        messageId: meta.messageId,
        chatId: meta.chatId,
        direction: 'receive',
        state: 'completed',
        progress: 100,
        transferredBytes: blob.size,
        totalBytes: blob.size,
      });
      setTimeout(() => cleanupIncoming(transferId), 1500);
    };

    pc.ondatachannel = (event) => {
      const dc = event.channel;
      dc.binaryType = 'arraybuffer';
      dc.onmessage = (msgEv) => {
        if (session.canceled || session.completed) return;
        if (typeof msgEv.data === 'string') {
          try {
            const ctrl = JSON.parse(msgEv.data);
            if (ctrl?._eof) {
              finalizeReceive();
            }
          } catch {
            // ignore
          }
          return;
        }
        const buf = msgEv.data as ArrayBuffer;
        session.chunks.push(buf);
        session.receivedBytes += buf.byteLength;
        const now = Date.now();
        if (now - session.lastEmitAt >= 120 || session.receivedBytes >= meta.fileSize) {
          session.lastEmitAt = now;
          const pct = meta.fileSize > 0 ? Math.min(100, Math.round((session.receivedBytes / meta.fileSize) * 100)) : 0;
          activeCallbacks.onProgress?.({
            messageId: meta.messageId,
            chatId: meta.chatId,
            direction: 'receive',
            state: 'transferring',
            progress: pct,
            transferredBytes: session.receivedBytes,
            totalBytes: meta.fileSize,
          });
        }
        // Reset idle timeout on active data flow
        if (session.timer) clearTimeout(session.timer);
        session.timer = window.setTimeout(() => {
          if (!session.completed && !session.canceled) {
            activeCallbacks.onProgress?.({
              messageId: meta.messageId,
              chatId: meta.chatId,
              direction: 'receive',
              state: 'failed',
              progress: meta.fileSize > 0 ? Math.round((session.receivedBytes / meta.fileSize) * 100) : 0,
              transferredBytes: session.receivedBytes,
              totalBytes: meta.fileSize,
              error: 'Transfer interrupted',
            });
            cleanupIncoming(transferId);
          }
        }, 20_000);
      };
      dc.onclose = () => {
        if (!session.completed && !session.canceled && session.receivedBytes >= meta.fileSize && meta.fileSize > 0) {
          finalizeReceive();
        }
      };
    };

    try {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      for (const c of session.pendingIce) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      session.pendingIce = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await sendSignal(meUid, fromUid, chatId, {
        _dchatP2P: true,
        action: 'answer',
        transferId,
        sdp: pc.localDescription?.toJSON(),
      });
    } catch (err) {
      console.warn('P2P receive offer error:', err);
      cleanupIncoming(transferId);
    }
    return;
  }

  if (action === 'answer' && signal.sdp) {
    const out = outgoingSessions.get(transferId);
    if (!out || out.toUid !== fromUid || out.canceled) return;
    try {
      await out.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      for (const c of out.pendingIce) {
        await out.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      out.pendingIce = [];
    } catch (err) {
      console.warn('P2P answer error:', err);
    }
    return;
  }

  if (action === 'ice' && signal.candidate) {
    const out = outgoingSessions.get(transferId);
    if (out && out.toUid === fromUid && !out.canceled) {
      if (out.pc.remoteDescription) {
        await out.pc.addIceCandidate(new RTCIceCandidate(signal.candidate)).catch(() => {});
      } else {
        out.pendingIce.push(signal.candidate);
      }
      return;
    }
    const inc = incomingSessions.get(transferId);
    if (inc && inc.fromUid === fromUid && !inc.canceled) {
      if (inc.pc.remoteDescription) {
        await inc.pc.addIceCandidate(new RTCIceCandidate(signal.candidate)).catch(() => {});
      } else {
        inc.pendingIce.push(signal.candidate);
      }
    }
  }
}
