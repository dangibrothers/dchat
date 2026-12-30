import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase Web API key & projectId from config or env (never hardcode secrets)
let cachedFirebaseConfig = null;
export function getFirebaseConfig() {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  let apiKey = process.env.FIREBASE_API_KEY || '';
  let projectId = process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '';
  const candidates = [
    path.join(process.cwd(), 'firebase-applet-config.json'),
    path.join(__dirname, '..', 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    if ((!apiKey || !projectId) && fs.existsSync(cfgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        if (!apiKey) apiKey = parsed.apiKey || '';
        if (!projectId) projectId = parsed.projectId || '';
      } catch {
        // ignore malformed config
      }
    }
  }
  cachedFirebaseConfig = { apiKey, projectId };
  return cachedFirebaseConfig;
}

export function getSmtpConfig() {
  const user = process.env.SMTP_USER || '';
  const pass = process.env.SMTP_PASS || '';
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT) || 465;
  const secure = process.env.SMTP_SECURE !== 'false';
  const fromName = process.env.SMTP_FROM_NAME || 'Dchat';
  return { user, pass, host, port, secure, fromName, configured: Boolean(user && pass) };
}

export const OTP_TTL_MS = 10 * 60 * 1000;
export const RESET_TOKEN_TTL_MS = 10 * 60 * 1000;

export function isValidEmailAddress(val) {
  return typeof val === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim()) && val.length <= 160;
}

function getSigningKey() {
  if (process.env.OTP_SECRET) return process.env.OTP_SECRET;
  const { pass } = getSmtpConfig();
  if (!pass) return null;
  return crypto.createHmac('sha256', 'dchat-otp-signing-v1').update(pass).digest('hex');
}

function b64urlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function b64urlDecode(input) {
  const norm = String(input).replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 ? '='.repeat(4 - (norm.length % 4)) : '';
  return Buffer.from(norm + pad, 'base64');
}

export function sha256Hex(val) {
  return crypto.createHash('sha256').update(String(val)).digest('hex');
}

export function safeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signToken(payload) {
  const key = getSigningKey();
  if (!key) throw new Error('Signing key unavailable');
  const body = b64urlEncode(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', key).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token) {
  const key = getSigningKey();
  if (!key || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', key).update(body).digest('base64url');
  if (!safeEqualStr(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(b64urlDecode(body).toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createOtpChallenge(purpose, email, uid = '') {
  const code = String(crypto.randomInt(100000, 999999));
  const salt = crypto.randomBytes(12).toString('hex');
  const exp = Date.now() + OTP_TTL_MS;
  const codeHash = sha256Hex(`${purpose}:${email}:${uid}:${salt}:${code}`);
  const otpToken = signToken({ p: purpose, e: email, u: uid, s: salt, h: codeHash, exp });
  return { code, otpToken };
}

export function verifyOtpChallenge(otpToken, purpose, email, code, uid = '') {
  const payload = verifyToken(otpToken);
  if (!payload) return { ok: false, error: 'Code expired. Request a new code.' };
  if (payload.p !== purpose || payload.e !== email || (payload.u || '') !== uid) {
    return { ok: false, error: 'Code does not match this email. Request a new code.' };
  }
  const expectedHash = sha256Hex(`${purpose}:${email}:${uid}:${payload.s}:${code}`);
  if (!safeEqualStr(payload.h, expectedHash)) {
    return { ok: false, error: 'Incorrect code. Please check and try again.' };
  }
  return { ok: true };
}

export function createTransporter() {
  const smtp = getSmtpConfig();
  if (!smtp.configured) return null;
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass },
  });
}

export async function sendOtpEmail(toEmail, code, titleText, introText) {
  const smtp = getSmtpConfig();
  const transporter = createTransporter();
  if (!transporter) {
    throw new Error('SMTP_NOT_CONFIGURED');
  }
  await transporter.sendMail({
    from: `"${smtp.fromName}" <${smtp.user}>`,
    to: toEmail,
    subject: `${titleText}: ${code}`,
    text: `${introText}: ${code}. Valid for 10 minutes. Dchat by Dangi Brothers.`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;max-width:420px;margin:auto;padding:24px;border-radius:16px;border:1px solid #e9edef">
        <h2 style="margin:0 0 8px;color:#008069">Dchat</h2>
        <p style="margin:0 0 16px;color:#3b4a54;font-size:14px">${introText}:</p>
        <div style="font-size:32px;font-weight:700;letter-spacing:8px;color:#111b21;background:#e7f8f3;padding:14px;border-radius:12px;text-align:center">${code}</div>
        <p style="margin:16px 0 0;color:#667781;font-size:12px">Valid for 10 minutes · Never share this code · Dangi Brothers</p>
      </div>
    `,
  });
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return await new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 15_000_000) resolve({});
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

export function setApiHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
}

export async function verifyFirebaseIdToken(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
  const { apiKey } = getFirebaseConfig();
  if (!match || !apiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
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

async function mintServiceAccountAccessToken(saJsonRaw) {
  let sa;
  try {
    sa = typeof saJsonRaw === 'string' ? JSON.parse(saJsonRaw) : saJsonRaw;
  } catch {
    return null;
  }
  if (!sa?.client_email || !sa?.private_key) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  const header = b64urlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64urlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/identitytoolkit',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${claims}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = signer.sign(sa.private_key, 'base64url');
  const assertion = `${unsigned}.${signature}`;

  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!tokenResp.ok) return null;
  const data = await tokenResp.json();
  return data?.access_token || null;
}

export async function getFirebaseAdminAccessToken() {
  if (process.env.FIREBASE_ADMIN_ACCESS_TOKEN) {
    return process.env.FIREBASE_ADMIN_ACCESS_TOKEN;
  }
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const token = await mintServiceAccountAccessToken(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (token) return token;
  }
  // Cloud Run metadata server fallback
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1800);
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

export async function resetFirebasePasswordByEmail(targetEmail, newPassword) {
  const { projectId } = getFirebaseConfig();
  if (!projectId) {
    return { ok: false, status: 503, error: 'Password reset is not available right now.' };
  }
  const token = await getFirebaseAdminAccessToken();
  if (!token) {
    return { ok: false, status: 503, error: 'Password reset service is not configured yet.' };
  }
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  const lookupResp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:lookup`,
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
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:update`,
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
