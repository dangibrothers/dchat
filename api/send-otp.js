import {
  createOtpChallenge,
  getSmtpConfig,
  isValidEmailAddress,
  readJsonBody,
  sendOtpEmail,
  setApiHeaders,
  verifyFirebaseIdToken,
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
  if (!isValidEmailAddress(targetEmail)) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    return res.status(503).json({
      error: 'Email service not configured on server yet.',
      smtpConfigured: false,
    });
  }

  try {
    const { code, otpToken } = createOtpChallenge('backup_email', targetEmail, caller.uid);
    await sendOtpEmail(
      targetEmail,
      code,
      'Dchat Verification Code',
      'Your verification code for Dchat backup email is'
    );
    return res.status(200).json({ ok: true, sentTo: targetEmail, otpToken });
  } catch (err) {
    console.error('SMTP OTP send error:', err?.message || err);
    return res.status(500).json({ error: 'Could not send OTP email.' });
  }
}
