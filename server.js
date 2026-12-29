import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

// Load Firebase Web API key & project ID from config (never hardcode secrets)
let firebaseApiKey = process.env.FIREBASE_API_KEY || '';
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '';
const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
if ((!firebaseApiKey || !firebaseProjectId) && fs.existsSync(firebaseConfigPath)) {
  try {
    const cfg = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));
    if (!firebaseApiKey) firebaseApiKey = cfg.apiKey || '';
    if (!firebaseProjectId) firebaseProjectId = cfg.projectId || '';
  } catch {
    // ignore malformed config
  }
}

// SMTP credentials MUST be provided via environment variables (never hardcoded in source)
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = Number(process.env.SMTP_PORT) || 465;
const SMTP_SECURE = process.env.SMTP_SECURE !== 'false';
const SMTP_FROM_NAME = process.env.SMTP_FROM_NAME || 'Dchat';

const smtpConfigured = Boolean(SMTP_USER && SMTP_PASS);

// In-memory short-lived OTP stores
const pendingOtps = new Map(); // backup email verification: `${uid}:${email}` -> { code, expiresAt, attempts }
const passwordResetOtps = new Map(); // password reset: email -> { codeHash, expiresAt, attempts, lastSentAt }
const passwordResetTokens = new Map(); // single-use reset token hash -> { email, expiresAt }

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 45 * 1000;
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000;

function sha256Buf(val) {
  return crypto.createHash('sha256').update(String(val)).digest();
}

function sha256Hex(val) {
  return crypto.createHash('sha256').update(String(val)).digest('hex');
}

function safeEqualHashes(a, b) {
  if (!Buffer.isBuffer(a) || !Buffer.isBuffer(b) || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function pruneExpiredEntries(map) {
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    if (!v || v.expiresAt < now) map.delete(k);
  }
}

async function getAdminAccessToken() {
  if (process.env.FIREBASE_ADMIN_ACCESS_TOKEN) {
    return process.env.FIREBASE_ADMIN_ACCESS_TOKEN;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2000);
  try {
    const resp = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      { headers: { 'Metadata-Flavor': 'Google' }, signal: ctrl.signal }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    return data?.access_token || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resetFirebasePasswordByEmail(targetEmail, newPassword) {
  if (!firebaseProjectId) {
    return { ok: false, status: 503, error: 'Password reset is not available right now.' };
  }
  const token = await getAdminAccessToken();
  if (!token) {
    return { ok: false, status: 503, error: 'Password reset service is not configured yet.' };
  }
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  const lookupResp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/accounts:lookup`,
    {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ email: [targetEmail] }),
    }
  );
  if (!lookupResp.ok) {
    const errText = await lookupResp.text().catch(() => '');
    console.error('Identity Toolkit lookup failed:', lookupResp.status, errText.slice(0, 300));
    return { ok: false, status: 503, error: 'Unable to update password right now.' };
  }
  const lookupData = await lookupResp.json();
  const user = lookupData?.users?.[0];
  if (!user || !user.localId) {
    return { ok: false, status: 404, error: 'No account found with this email.' };
  }

  const updateResp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/accounts:update`,
    {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ localId: user.localId, password: newPassword, returnSecureToken: false }),
    }
  );
  if (!updateResp.ok) {
    const errText = await updateResp.text().catch(() => '');
    console.error('Identity Toolkit update failed:', updateResp.status, errText.slice(0, 300));
    return { ok: false, status: 500, error: 'Could not update password. Try again.' };
  }
  return { ok: true };
}

const app = express();
app.use(express.json({ limit: '15mb' }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function isValidEmailAddress(val) {
  return typeof val === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim()) && val.length <= 160;
}

function createTransporter() {
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_SECURE,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
}

async function verifyFirebaseIdToken(req) {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !firebaseApiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: match[1] }),
      }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    const user = data?.users?.[0];
    if (!user || !user.localId || !user.email) return null;
    return { uid: user.localId, email: user.email, emailVerified: Boolean(user.emailVerified) };
  } catch {
    return null;
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'Dchat', smtpConfigured, passwordResetOtpReady: smtpConfigured });
});

// ---- Password Reset via 6-digit Email OTP (NO link!) ----

app.post('/api/password-reset/send-otp', async (req, res) => {
  pruneExpiredEntries(passwordResetOtps);
  const targetEmail = String(req.body?.email || '').trim().toLowerCase();
  if (!isValidEmailAddress(targetEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (!smtpConfigured) {
    return res.status(503).json({
      error: 'OTP email service is not active yet. Please contact support or sign in with Google.',
      smtpConfigured: false,
    });
  }

  const prev = passwordResetOtps.get(targetEmail);
  const now = Date.now();
  if (prev && prev.lastSentAt && now - prev.lastSentAt < OTP_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - prev.lastSentAt)) / 1000);
    return res.status(429).json({ error: `Please wait ${waitSec}s before requesting another code.` });
  }

  const code = String(crypto.randomInt(100000, 999999));
  passwordResetOtps.set(targetEmail, {
    codeHash: sha256Buf(`${targetEmail}:${code}`),
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    lastSentAt: now,
  });

  try {
    const transporter = createTransporter();
    await transporter.sendMail({
      from: `"${SMTP_FROM_NAME}" <${SMTP_USER}>`,
      to: targetEmail,
      subject: `Dchat Password Reset Code: ${code}`,
      text: `Your Dchat password reset code is ${code}. Enter this 6-digit code in the app to reset your password. Valid for 10 minutes.`,
      html: `
        <div style="font-family:Inter,Arial,sans-serif;max-width:420px;margin:auto;padding:24px;border-radius:16px;border:1px solid #e9edef">
          <h2 style="margin:0 0 8px;color:#008069">Dchat</h2>
          <p style="margin:0 0 16px;color:#3b4a54;font-size:14px">Enter this code in Dchat to reset your password:</p>
          <div style="font-size:32px;font-weight:700;letter-spacing:8px;color:#111b21;background:#e7f8f3;padding:14px;border-radius:12px;text-align:center">${code}</div>
          <p style="margin:16px 0 0;color:#667781;font-size:12px">Valid for 10 minutes · Never share this code · Dangi Brothers</p>
        </div>
      `,
    });
    return res.json({ ok: true, message: 'A 6-digit code has been sent to your email.' });
  } catch (err) {
    passwordResetOtps.delete(targetEmail);
    console.error('SMTP password reset OTP error:', err?.message || err);
    return res.status(500).json({ error: 'Could not send verification code.' });
  }
});

app.post('/api/password-reset/verify-otp', (req, res) => {
  pruneExpiredEntries(passwordResetOtps);
  pruneExpiredEntries(passwordResetTokens);

  const targetEmail = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();
  if (!isValidEmailAddress(targetEmail) || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'Enter the 6-digit code from your email.' });
  }

  const entry = passwordResetOtps.get(targetEmail);
  if (!entry || entry.expiresAt < Date.now()) {
    passwordResetOtps.delete(targetEmail);
    return res.status(400).json({ error: 'Code expired. Request a new code.' });
  }
  if (entry.attempts >= 5) {
    passwordResetOtps.delete(targetEmail);
    return res.status(429).json({ error: 'Too many wrong attempts. Request a new code.' });
  }
  entry.attempts += 1;

  const providedHash = sha256Buf(`${targetEmail}:${code}`);
  if (!safeEqualHashes(entry.codeHash, providedHash)) {
    return res.status(400).json({ error: 'Incorrect code. Please check and try again.' });
  }

  passwordResetOtps.delete(targetEmail);
  const resetToken = crypto.randomBytes(32).toString('hex');
  passwordResetTokens.set(sha256Hex(resetToken), {
    email: targetEmail,
    expiresAt: Date.now() + RESET_TOKEN_TTL_MS,
  });

  return res.json({ ok: true, resetToken });
});

app.post('/api/password-reset/confirm', async (req, res) => {
  pruneExpiredEntries(passwordResetTokens);

  const targetEmail = String(req.body?.email || '').trim().toLowerCase();
  const resetToken = String(req.body?.resetToken || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!isValidEmailAddress(targetEmail) || !resetToken) {
    return res.status(400).json({ error: 'Session expired. Verify your code again.' });
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const tokenHash = sha256Hex(resetToken);
  const tokenEntry = passwordResetTokens.get(tokenHash);
  if (!tokenEntry || tokenEntry.expiresAt < Date.now() || tokenEntry.email !== targetEmail) {
    passwordResetTokens.delete(tokenHash);
    return res.status(400).json({ error: 'Session expired. Please verify a new code.' });
  }

  const result = await resetFirebasePasswordByEmail(targetEmail, newPassword);
  if (!result.ok) {
    if (result.status === 404) passwordResetTokens.delete(tokenHash);
    return res.status(result.status).json({ error: result.error });
  }

  passwordResetTokens.delete(tokenHash);
  return res.json({ ok: true, message: 'Password updated! You can now sign in.' });
});

// Send 6-digit OTP to verify a user-selected backup email
app.post('/api/send-otp', async (req, res) => {
  const caller = await verifyFirebaseIdToken(req);
  if (!caller) {
    return res.status(401).json({ error: 'Please sign in again.' });
  }
  const targetEmail = String(req.body?.email || '').trim().toLowerCase();
  if (!isValidEmailAddress(targetEmail)) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }
  if (!smtpConfigured) {
    return res.status(503).json({
      error: 'Email service not configured on server yet.',
      smtpConfigured: false,
    });
  }

  const code = String(crypto.randomInt(100000, 999999));
  const key = `${caller.uid}:${targetEmail}`;
  pendingOtps.set(key, { code, expiresAt: Date.now() + 10 * 60 * 1000, attempts: 0 });

  try {
    const transporter = createTransporter();
    await transporter.sendMail({
      from: `"${SMTP_FROM_NAME}" <${SMTP_USER}>`,
      to: targetEmail,
      subject: `Dchat Verification Code: ${code}`,
      text: `Your Dchat verification code is ${code}. It expires in 10 minutes.`,
      html: `
        <div style="font-family:Inter,Arial,sans-serif;max-width:420px;margin:auto;padding:24px;border-radius:16px;border:1px solid #e9edef">
          <h2 style="margin:0 0 8px;color:#008069">Dchat</h2>
          <p style="margin:0 0 16px;color:#3b4a54;font-size:14px">Your verification code is:</p>
          <div style="font-size:32px;font-weight:700;letter-spacing:6px;color:#111b21;background:#e7f8f3;padding:14px;border-radius:12px;text-align:center">${code}</div>
          <p style="margin:16px 0 0;color:#667781;font-size:12px">Valid for 10 minutes · Dchat by Dangi Brothers</p>
        </div>
      `,
    });
    return res.json({ ok: true, sentTo: targetEmail });
  } catch (err) {
    console.error('SMTP OTP send error:', err?.message || err);
    return res.status(500).json({ error: 'Could not send OTP email.' });
  }
});

// Verify 6-digit OTP for a user-selected backup email
app.post('/api/verify-otp', async (req, res) => {
  const caller = await verifyFirebaseIdToken(req);
  if (!caller) {
    return res.status(401).json({ error: 'Please sign in again.' });
  }
  const targetEmail = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();
  const key = `${caller.uid}:${targetEmail}`;
  const entry = pendingOtps.get(key);

  if (!entry || entry.expiresAt < Date.now()) {
    pendingOtps.delete(key);
    return res.status(400).json({ error: 'Code expired. Send a new one.' });
  }
  if (entry.attempts >= 5) {
    pendingOtps.delete(key);
    return res.status(429).json({ error: 'Too many attempts. Send a new code.' });
  }
  entry.attempts += 1;

  if (entry.code !== code) {
    return res.status(400).json({ error: 'Incorrect code.' });
  }
  pendingOtps.delete(key);
  return res.json({ ok: true, verifiedEmail: targetEmail });
});

// Send encrypted backup JSON file to the user's selected (or registered) email
app.post('/api/send-backup-email', async (req, res) => {
  const caller = await verifyFirebaseIdToken(req);
  if (!caller) {
    return res.status(401).json({ error: 'Authentication required. Please sign in again.' });
  }
  if (!smtpConfigured) {
    return res.status(503).json({
      error: 'Backup saved locally.',
      smtpConfigured: false,
    });
  }

  const { filename, encryptedJson, toEmail } = req.body || {};
  const recipient = isValidEmailAddress(toEmail) ? toEmail.trim().toLowerCase() : caller.email;

  if (typeof encryptedJson !== 'string' || encryptedJson.length < 20 || encryptedJson.length > 12_000_000) {
    return res.status(400).json({ error: 'Invalid backup payload.' });
  }

  const safeName =
    typeof filename === 'string' && /^[\w.\-]{4,80}\.json$/i.test(filename)
      ? filename
      : `dchat-backup-${new Date().toISOString().slice(0, 10)}.json`;

  try {
    const transporter = createTransporter();
    await transporter.sendMail({
      from: `"${SMTP_FROM_NAME}" <${SMTP_USER}>`,
      to: recipient,
      subject: `Dchat Backup — ${new Date().toISOString().slice(0, 10)}`,
      text: [
        'Your Dchat chat backup is attached.',
        '',
        'Open Dchat → Settings → Restore Chats to restore it with your backup password.',
        'Dchat by Dangi Brothers',
      ].join('\n'),
      attachments: [
        {
          filename: safeName,
          content: encryptedJson,
          contentType: 'application/json',
        },
      ],
    });

    return res.json({ ok: true, sentTo: recipient });
  } catch (err) {
    console.error('SMTP backup send error:', err?.message || err);
    return res.status(500).json({ error: 'Could not send backup email.' });
  }
});

// Serve static Vite build with PWA-friendly headers
const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        } else if (filePath.endsWith('.webmanifest')) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.status(200).send('Dchat server running.');
  });
}

app.listen(PORT, HOST, () => {
  console.log(`Dchat server listening at http://localhost:${PORT}`);
});
