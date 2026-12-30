import { getFirebaseConfig, getSmtpConfig, setApiHeaders } from './_lib.js';

export default function handler(req, res) {
  setApiHeaders(res);
  const smtp = getSmtpConfig();
  const fb = getFirebaseConfig();
  const adminKeyConfigured = Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_ADMIN_ACCESS_TOKEN
  );
  return res.status(200).json({
    ok: true,
    app: 'Dchat',
    smtpConfigured: smtp.configured,
    passwordResetOtpReady: smtp.configured && adminKeyConfigured && Boolean(fb.projectId),
    firebaseAdminConfigured: adminKeyConfigured,
  });
}
