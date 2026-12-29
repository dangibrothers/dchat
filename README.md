# Dchat — Privacy-First Email Messenger
**Founded by Dangi Brothers**

Dchat is an email-based, WhatsApp-style private messenger built with **React**, **Tailwind CSS**, **Firebase Auth & Firestore Enterprise (Burn-After-Delivery relay)**, **IndexedDB (local-first)**, **WebRTC P2P calling**, **PWA installability**, **Hidden PIN-Locked Chats**, and **Capacitor (Android APK with `FLAG_SECURE`)**.

## Strict Privacy Guarantees
- **No phone number or SIM verification** anywhere in the app.
- **No Communities, Channels, Explore feed, or public user directory.**
- **Exact-match private discovery only**: search exact `@username` or exact email (hashed with SHA-256).
- **Burn-After-Delivery relay**: incoming message envelopes are immediately deleted from Firestore once saved into the recipient's local IndexedDB.
- **EXIF metadata stripped** client-side via `<canvas>` before any photo leaves your device.
- **AES-256-GCM encrypted email backup & restore** using Web Crypto API (PBKDF2, 100k iterations).
- **Android `FLAG_SECURE`** configured in `MainActivity.java` to block screenshots, screen recording, and recents thumbnails.

## 3-Tab Navigation Only
1. **Chats** (1-on-1 & Group chats, text/photo/video/doc/voice notes with waveform, swipe-to-reply, reactions, edit, delete for everyone, forward, single/double/blue ticks, typing, View-Once, disappearing timer)
2. **Status** (24-hour friends-only Text/Photo/Video stories with viewer list & reply to chat)
3. **Calls** (P2P WebRTC 1-on-1 Audio/Video calls with ringtone, mute, speaker, camera switch, call history log)

---

## Setup Instructions

### 1. Local Development
```bash
bun install   # or npm install
bun run dev   # starts Vite dev server on http://localhost:5173
```

### 2. Firebase Auth (Google Sign-In + Email/Password + OTP/Reset Link)
- Project ID: `reference-metric-xtpdm`
- Firestore Enterprise DB: `dchat-db` (`asia-east1`)
- **Google Sign-In** is already enabled automatically.
- To enable **Email & Password** login:
  1. Open [Firebase Console → Authentication → Sign-in method](https://console.firebase.google.com/project/reference-metric-xtpdm/authentication/providers?utm_source=antigravity)
  2. Enable **Email/Password** and click **Save**.
- To send **Password Reset / Verification emails from your own Gmail** (e.g. `dilpagal399@gmail.com`):
  1. Enable **2-Step Verification** on your Google Account and create an **App Password** at `https://myaccount.google.com/apppasswords`.
  2. In Firebase Console → **Authentication → Templates → SMTP settings**, enable Custom SMTP with:
     - Host: `smtp.gmail.com`
     - Port: `465` (SSL) or `587` (TLS)
     - Username: your Gmail address
     - Password: the 16-character App Password

### 3. Direct Encrypted Email Backup (Optional Server SMTP)
Copy `.env.example` to `.env` and fill in your Gmail App Password:
```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=dilpagal399@gmail.com
SMTP_PASS=your_16_char_app_password
SMTP_FROM_NAME=Dchat Privacy
```
When set, clicking **Settings → Backup Chats to Email** automatically downloads the encrypted `.json` file AND emails it directly to the signed-in user's registered email address.

### 4. Security Rules (Burn-After-Delivery Relay)
Security rules live in `firestore.rules`. Release with:
```bash
gcloud alpha firebase security-rules release cloud.firestore/dchat-db \
  --source=firestore.rules --project=reference-metric-xtpdm --quiet
```

### 5. Building the Android APK (Capacitor + `FLAG_SECURE`)
`capacitor.config.ts` and the `android/` native project are already initialized with `WindowManager.LayoutParams.FLAG_SECURE` in `android/app/src/main/java/com/dchat/privacy/MainActivity.java`.

```bash
npm run build
npx cap sync android
npx cap open android
```
Inside Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)** (or run `./gradlew assembleDebug` inside `android/`).

> **Note on Android Local SQLite:** Out of the box, Dchat persists all chat history locally in **IndexedDB** (supported in both web browsers and Android WebView). For native encrypted SQLite storage on Android, install `@capacitor-community/sqlite` and swap the adapter inside `src/services/localDb.ts` using the exact same `chats`, `messages`, `contacts`, and `calls` stores.
