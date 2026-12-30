import {
  createOtpChallenge,
  getSmtpConfig,
  isValidEmailAddress,
  readJsonBody,
  sendOtpEmail,
  setApiHeaders,
} from '../_lib.js';

const cooldowns = new Map();
const COOLDOWN_MS = 45 * 1000;

export default async function handler(req, res) {
  setApiHeaders(res);
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  const body = await readJsonBody(req);
  const targetEmail = String(body?.email || '').trim().toLowerCase();
  if (!isValidEmailAddress(targetEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    return res.status(503).json({
      error: 'OTP email service is not active yet. Set SMTP_USER and SMTP_PASS in your server environment.',
      smtpConfigured: false,
    });
  }

  const last = cooldowns.get(targetEmail) || 0;
  const now = Date.now();
  if (now - last < COOLDOWN_MS) {
    const waitSec = Math.ceil((COOLDOWN_MS - (now - last)) / 1000);
    return res.status(429).json({ error: `Please wait ${waitSec}s before requesting another code.` });
  }
  cooldowns.set(targetEmail, now);

  try {
    const { code, otpToken } = createOtpChallenge('pwd_reset', targetEmail);
    await sendOtpEmail(
      targetEmail,
      code,
      'Dchat Password Reset Code',
      'Enter this 6-digit code in Dchat to reset your password'
    );
    return res.status(200).json({
      ok: true,
      otpToken,
      message: 'A 6-digit code has been sent to your email.',
    });
  } catch (err) {
    cooldowns.delete(targetEmail);
    console.error('Password reset OTP SMTP error:', err?.message || err);
    return res.status(500).json({ error: 'Could not send OTP email. Check SMTP settings.' });
  }
}
