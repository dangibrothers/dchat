import { auth } from '../firebase';
import { localDb } from './localDb';
import type { DecryptedBackupPayload, EncryptedBackupFile } from '../types';

const ITERATIONS = 100_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function createEncryptedBackup(
  uid: string,
  accountEmail: string,
  password: string
): Promise<{ filename: string; json: string; counts: { chats: number; messages: number; contacts: number; calls: number } }> {
  if (!password || password.length < 6) {
    throw new Error('Backup password must be at least 6 characters.');
  }

  const data = await localDb.exportAll(uid);
  const payload: DecryptedBackupPayload = {
    exportedAt: Date.now(),
    accountEmail,
    ...data,
  };

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);

  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext
  );

  const backup: EncryptedBackupFile = {
    format: 'dchat-encrypted-backup',
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    cipher: 'AES-GCM-256',
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    createdAt: Date.now(),
    accountEmail,
  };

  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `dchat-backup-${dateTag}.json`;
  return {
    filename,
    json: JSON.stringify(backup, null, 2),
    counts: {
      chats: data.chats.length,
      messages: data.messages.length,
      contacts: data.contacts.length,
      calls: data.calls.length,
    },
  };
}

export function triggerDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type AutoBackupFrequency = 'off' | 'daily' | 'weekly';

export interface AutoBackupConfig {
  enabled: boolean;
  frequency: AutoBackupFrequency;
  email: string;
  lastBackupAt: number;
}

export function getAutoBackupConfig(uid: string, defaultEmail: string): AutoBackupConfig {
  try {
    const raw = localStorage.getItem(`dchat_autobackup_${uid}`);
    if (raw) return JSON.parse(raw) as AutoBackupConfig;
  } catch {
    // ignore
  }
  return {
    enabled: false,
    frequency: 'daily',
    email: defaultEmail,
    lastBackupAt: 0,
  };
}

export function saveAutoBackupConfig(uid: string, cfg: AutoBackupConfig): void {
  try {
    localStorage.setItem(`dchat_autobackup_${uid}`, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function isAutoBackupDue(cfg: AutoBackupConfig): boolean {
  if (!cfg.enabled || cfg.frequency === 'off') return false;
  const intervalMs = cfg.frequency === 'weekly' ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  return Date.now() - (cfg.lastBackupAt || 0) >= intervalMs;
}

export async function sendBackupEmailOtp(
  email: string
): Promise<{ ok: boolean; message: string; otpToken?: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Please sign in first.' };
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/send-otp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ email }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      return { ok: true, message: `Code sent to ${body.sentTo}`, otpToken: body.otpToken };
    }
    return { ok: false, message: body.error || 'Could not send code.' };
  } catch {
    return { ok: false, message: 'Could not send code.' };
  }
}

export async function verifyBackupEmailOtp(
  email: string,
  code: string,
  otpToken: string
): Promise<{ ok: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Please sign in first.' };
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/verify-otp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ email, code, otpToken }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) return { ok: true, message: 'Email verified.' };
    return { ok: false, message: body.error || 'Invalid code.' };
  } catch {
    return { ok: false, message: 'Could not verify code.' };
  }
}

export async function trySendBackupToEmail(
  filename: string,
  encryptedJson: string,
  toEmail?: string
): Promise<{ sent: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user) return { sent: false, message: 'Please sign in first.' };

  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/send-backup-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ filename, encryptedJson, toEmail }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      return { sent: true, message: `Sent to ${body.sentTo}.` };
    }
    return { sent: false, message: 'Saved on device.' };
  } catch {
    return { sent: false, message: 'Saved on device.' };
  }
}

export async function decryptAndRestoreBackup(
  uid: string,
  rawJson: string,
  password: string
): Promise<{ chats: number; messages: number; contacts: number; calls: number }> {
  let parsed: EncryptedBackupFile;
  try {
    parsed = JSON.parse(rawJson) as EncryptedBackupFile;
  } catch {
    throw new Error('Invalid JSON backup file.');
  }

  if (parsed?.format !== 'dchat-encrypted-backup' || !parsed.salt || !parsed.iv || !parsed.ciphertext) {
    throw new Error('This file is not a valid Dchat encrypted backup.');
  }

  try {
    const salt = base64ToBytes(parsed.salt);
    const iv = base64ToBytes(parsed.iv);
    const ciphertext = base64ToBytes(parsed.ciphertext);
    const key = await deriveAesKey(password, salt);

    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    const payload = JSON.parse(new TextDecoder().decode(plainBuf)) as DecryptedBackupPayload;
    await localDb.restoreAll(uid, {
      chats: payload.chats || [],
      messages: payload.messages || [],
      contacts: payload.contacts || [],
      calls: payload.calls || [],
    });
    return {
      chats: payload.chats?.length || 0,
      messages: payload.messages?.length || 0,
      contacts: payload.contacts?.length || 0,
      calls: payload.calls?.length || 0,
    };
  } catch {
    throw new Error('Incorrect backup password or corrupted backup file.');
  }
}
