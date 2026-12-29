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

// Load Firebase Web API key from config for ID token verification (never hardcode secrets)
let firebaseApiKey = process.env.FIREBASE_API_KEY || '';
const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
if (!firebaseApiKey && fs.existsSync(firebaseConfigPath)) {
  try {
    const cfg = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));
    firebaseApiKey = cfg.apiKey || '';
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

// In-memory short-lived OTP store for backup email verification (keyed by `${uid}:${email}`)
const pendingOtps = new Map();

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
  res.json({ ok: true, app: 'Dchat', smtpConfigured });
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
