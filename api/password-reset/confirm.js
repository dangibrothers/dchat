import {
  isValidEmailAddress,
  readJsonBody,
  resetFirebasePasswordByEmail,
  setApiHeaders,
  verifyToken,
} from '../_lib.js';

export default async function handler(req, res) {
  setApiHeaders(res);
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  const body = await readJsonBody(req);
  const targetEmail = String(body?.email || '').trim().toLowerCase();
  const resetToken = String(body?.resetToken || '').trim();
  const newPassword = String(body?.newPassword || '');

  if (!isValidEmailAddress(targetEmail) || !resetToken) {
    return res.status(400).json({ error: 'Session expired. Verify your code again.' });
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const payload = verifyToken(resetToken);
  if (!payload || payload.p !== 'pwd_reset_verified' || payload.e !== targetEmail) {
    return res.status(400).json({ error: 'Session expired. Please verify a new code.' });
  }

  const result = await resetFirebasePasswordByEmail(targetEmail, newPassword);
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }

  return res.status(200).json({ ok: true, message: 'Password updated! You can now sign in.' });
}
