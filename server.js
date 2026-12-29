import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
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

const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = Number(process.env.SMTP_PORT) || 465;
const SMTP_SECURE = process.env.SMTP_SECURE !== 'false';
const SMTP_FROM_NAME = process.env.SMTP_FROM_NAME || 'Dchat';

const smtpConfigured = Boolean(SMTP_USER && SMTP_PASS);

const app = express();
app.use(express.json({ limit: '15mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

async function verifyFirebaseIdToken(req) {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  if (!firebaseApiKey) return null;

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
  res.json({
    ok: true,
    app: 'Dchat',
    smtpConfigured,
  });
});

// Send encrypted backup JSON file to the authenticated user's own registered email
app.post('/api/send-backup-email', async (req, res) => {
  const caller = await verifyFirebaseIdToken(req);
  if (!caller) {
    return res.status(401).json({ error: 'Authentication required. Please sign in again.' });
  }

  if (!smtpConfigured) {
    return res.status(503).json({
      error: 'Email SMTP is not configured on the server yet. Your encrypted backup file was downloaded locally.',
      smtpConfigured: false,
    });
  }

  const { filename, encryptedJson } = req.body || {};
  if (typeof encryptedJson !== 'string' || encryptedJson.length < 20 || encryptedJson.length > 12_000_000) {
    return res.status(400).json({ error: 'Invalid backup payload.' });
  }

  const safeName =
    typeof filename === 'string' && /^[\w.\-]{4,80}\.json$/i.test(filename)
      ? filename
      : `dchat-backup-${new Date().toISOString().slice(0, 10)}.json`;

  try {
    const transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_SECURE,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });

    await transporter.sendMail({
      from: `"${SMTP_FROM_NAME}" <${SMTP_USER}>`,
      to: caller.email,
      subject: `Dchat Encrypted Backup — ${new Date().toISOString().slice(0, 10)}`,
      text: [
        'Attached is your password-protected, AES-256-GCM encrypted Dchat backup file.',
        '',
        'To restore your chats on any device:',
        '1. Open Dchat and sign in to your account.',
        '2. Go to Settings → Restore from Backup.',
        '3. Select the attached .json file and enter your backup password.',
        '',
        'Keep your password safe — Dchat cannot recover or read this encrypted file.',
      ].join('\n'),
      attachments: [
        {
          filename: safeName,
          content: encryptedJson,
          contentType: 'application/json',
        },
      ],
    });

    return res.json({ ok: true, sentTo: caller.email });
  } catch (err) {
    console.error('SMTP backup send error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to send email via SMTP. Check server SMTP credentials.' });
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
    res.status(200).send('Dchat API server is running. Run "npm run build" to serve the web app.');
  });
}

app.listen(PORT, HOST, () => {
  console.log(`Dchat server listening at http://localhost:${PORT}`);
});
