import {
  isValidEmailAddress,
  readJsonBody,
  setApiHeaders,
  verifyFirebaseIdToken,
  verifyOtpChallenge,
} from './_lib.js';

export default async function handler(req, res) {
  setApiHeaders(res);
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  const caller = await verifyFirebaseIdToken(req);
  if (!caller) {
    return res.status(401).json({ error: 'Please sign in again.' });
  }
  const body = await readJsonBody(req);
  const targetEmail = String(body?.email || '').trim().toLowerCase();
  const code = String(body?.code || '').trim();
  const otpToken = String(body?.otpToken || '').trim();

  if (!isValidEmailAddress(targetEmail) || !/^\d{6}$/.test(code) || !otpToken) {
    return res.status(400).json({ error: 'Enter the 6-digit code sent to your email.' });
  }

  const check = verifyOtpChallenge(otpToken, 'backup_email', targetEmail, code, caller.uid);
  if (!check.ok) {
    return res.status(400).json({ error: check.error });
  }

  return res.status(200).json({ ok: true, verifiedEmail: targetEmail });
}
