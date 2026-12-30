import {
  isValidEmailAddress,
  readJsonBody,
  RESET_TOKEN_TTL_MS,
  setApiHeaders,
  signToken,
  verifyOtpChallenge,
} from '../_lib.js';

export default async function handler(req, res) {
  setApiHeaders(res);
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  const body = await readJsonBody(req);
  const targetEmail = String(body?.email || '').trim().toLowerCase();
  const code = String(body?.code || '').trim();
  const otpToken = String(body?.otpToken || '').trim();

  if (!isValidEmailAddress(targetEmail) || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'Enter the 6-digit code from your email.' });
  }
  if (!otpToken) {
    return res.status(400).json({ error: 'Session expired. Request a new code.' });
  }

  const check = verifyOtpChallenge(otpToken, 'pwd_reset', targetEmail, code);
  if (!check.ok) {
    return res.status(400).json({ error: check.error });
  }

  const resetToken = signToken({
    p: 'pwd_reset_verified',
    e: targetEmail,
    exp: Date.now() + RESET_TOKEN_TTL_MS,
  });

  return res.status(200).json({ ok: true, resetToken });
}
