/**
 * Cross-platform browser & PWA Notification helper for Dchat.
 * Uses ServiceWorkerRegistration.showNotification() first so notifications work
 * reliably on Android Chrome, Brave, Edge, and installed PWAs (where `new Notification()`
 * throws "Illegal constructor").
 */

export interface NotificationPayload {
  title: string;
  body: string;
  chatId?: string;
  tag?: string;
  requireInteraction?: boolean;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function showSystemNotification(payload: NotificationPayload): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;

  const targetUrl = payload.chatId ? `/?chat=${encodeURIComponent(payload.chatId)}` : '/';
  const options: NotificationOptions & {
    renotify?: boolean;
    vibrate?: number[];
  } = {
    body: payload.body,
    icon: '/icon-192.png',
    badge: '/icon-maskable.png',
    tag: payload.tag || payload.chatId || 'dchat-message',
    renotify: true,
    vibrate: [120, 60, 120],
    requireInteraction: payload.requireInteraction || false,
    data: { chatId: payload.chatId || '', url: targetUrl },
  };

  // Primary path: Service Worker notification (required on Android Chrome/Brave/PWA)
  if ('serviceWorker' in navigator) {
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration()) ||
        (await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<undefined>((r) => setTimeout(() => r(undefined), 1500)),
        ]));
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, options);
        return true;
      }
    } catch {
      // Fall through to Notification constructor below
    }
  }

  // Fallback for desktop environments without an active SW
  try {
    const n = new Notification(payload.title, options);
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      if (payload.chatId) {
        window.dispatchEvent(new CustomEvent('dchat-open-chat', { detail: { chatId: payload.chatId } }));
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function updateAppUnreadBadge(count: number): void {
  if (typeof document !== 'undefined') {
    document.title = count > 0 ? `(${count}) Dchat — Private Messaging` : 'Dchat — Private Messaging';
  }
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  }) : null;
  if (!nav) return;
  try {
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      nav.setAppBadge(count).catch(() => {});
    } else if (count === 0 && typeof nav.clearAppBadge === 'function') {
      nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // ignore unsupported badge API
  }
}
