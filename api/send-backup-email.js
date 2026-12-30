import {
  createTransporter,
  getSmtpConfig,
  isValidEmailAddress,
  readJsonBody,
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
    return res.status(401).json({ error: 'Authentication required. Please sign in again.' });
  }
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    return res.status(503).json({
      error: 'Backup saved locally.',
      smtpConfigured: false,
    });
  }

  const body = await readJsonBody(req);
  const { filename, encryptedJson, toEmail } = body || {};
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
      from: `"${smtp.fromName}" <${smtp.user}>`,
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
    return res.status(200).json({ ok: true, sentTo: recipient });
  } catch (err) {
    console.error('SMTP backup send error:', err?.message || err);
    return res.status(500).json({ error: 'Could not send backup email.' });
  }
}
