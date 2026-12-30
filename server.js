import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import healthHandler from './api/health.js';
import resetSendOtpHandler from './api/password-reset/send-otp.js';
import resetVerifyOtpHandler from './api/password-reset/verify-otp.js';
import resetConfirmHandler from './api/password-reset/confirm.js';
import backupSendOtpHandler from './api/send-otp.js';
import backupVerifyOtpHandler from './api/verify-otp.js';
import sendBackupEmailHandler from './api/send-backup-email.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const app = express();
app.use(express.json({ limit: '15mb' }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Shared API handlers (same files run natively as Vercel Serverless Functions)
app.get('/api/health', (req, res) => healthHandler(req, res));
app.post('/api/password-reset/send-otp', (req, res) => resetSendOtpHandler(req, res));
app.post('/api/password-reset/verify-otp', (req, res) => resetVerifyOtpHandler(req, res));
app.post('/api/password-reset/confirm', (req, res) => resetConfirmHandler(req, res));
app.post('/api/send-otp', (req, res) => backupSendOtpHandler(req, res));
app.post('/api/verify-otp', (req, res) => backupVerifyOtpHandler(req, res));
app.post('/api/send-backup-email', (req, res) => sendBackupEmailHandler(req, res));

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
