import type { CallLogEntry, ChatMessage, ChatThread, Contact } from '../types';

/**
 * Local-First Storage powered by IndexedDB (web & Android WebView).
 * All chat history, media blobs, contacts, and call logs live solely on the user's device.
 * Zero big files or videos are ever stored in the cloud database.
 */
const DB_NAME_PREFIX = 'dchat_local_v1_';
const DB_VERSION = 2;

export interface LocalMediaRecord {
  id: string;
  chatId: string;
  blob: Blob;
  mimeType: string;
  fileName?: string;
  fileSize: number;
  createdAt: number;
}

let activeDb: IDBDatabase | null = null;
let activeOwnerUid: string | null = null;

function openDbForUser(uid: string): Promise<IDBDatabase> {
  if (activeDb && activeOwnerUid === uid) return Promise.resolve(activeDb);
  if (activeDb) {
    activeDb.close();
    activeDb = null;
  }
  activeOwnerUid = uid;

  return new Promise((resolve, reject) => {
    const req = indexedDB.open(`${DB_NAME_PREFIX}${uid}`, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('chats')) {
        db.createObjectStore('chats', { keyPath: 'chatId' });
      }
      if (!db.objectStoreNames.contains('messages')) {
        const msgStore = db.createObjectStore('messages', { keyPath: 'id' });
        msgStore.createIndex('by_chat', 'chatId', { unique: false });
      }
      if (!db.objectStoreNames.contains('contacts')) {
        db.createObjectStore('contacts', { keyPath: 'uid' });
      }
      if (!db.objectStoreNames.contains('calls')) {
        db.createObjectStore('calls', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('media')) {
        const mediaStore = db.createObjectStore('media', { keyPath: 'id' });
        mediaStore.createIndex('by_chat', 'chatId', { unique: false });
      }
    };
    req.onsuccess = () => {
      activeDb = req.result;
      activeDb.onversionchange = () => {
        activeDb?.close();
        activeDb = null;
      };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error || new Error('Failed to open local storage'));
  });
}

function getAll<T>(uid: string, storeName: string): Promise<T[]> {
  return openDbForUser(uid).then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve((req.result || []) as T[]);
        req.onerror = () => reject(req.error);
      })
  );
}

function putOne<T>(uid: string, storeName: string, item: T): Promise<void> {
  return openDbForUser(uid).then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })
  );
}

function deleteOne(uid: string, storeName: string, key: string): Promise<void> {
  return openDbForUser(uid).then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })
  );
}

export const localDb = {
  // Chats
  getChats: async (uid: string): Promise<ChatThread[]> => {
    const items = await getAll<ChatThread>(uid, 'chats');
    return items.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return (b.lastMessageTime || 0) - (a.lastMessageTime || 0);
    });
  },
  saveChat: (uid: string, chat: ChatThread) => putOne(uid, 'chats', chat),
  deleteChat: async (uid: string, chatId: string) => {
    await deleteOne(uid, 'chats', chatId);
    const msgs = await localDb.getMessages(uid, chatId);
    const db = await openDbForUser(uid);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['messages', 'media'], 'readwrite');
      const msgStore = tx.objectStore('messages');
      const mediaStore = tx.objectStore('media');
      msgs.forEach((m) => {
        msgStore.delete(m.id);
        if (m.localMediaId) mediaStore.delete(m.localMediaId);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  // Messages
  getMessages: async (uid: string, chatId: string): Promise<ChatMessage[]> => {
    const db = await openDbForUser(uid);
    const items = await new Promise<ChatMessage[]>((resolve, reject) => {
      const tx = db.transaction('messages', 'readonly');
      const index = tx.objectStore('messages').index('by_chat');
      const req = index.getAll(chatId);
      req.onsuccess = () => resolve((req.result || []) as ChatMessage[]);
      req.onerror = () => reject(req.error);
    });
    const now = Date.now();
    return items
      .filter((m) => !m.expiresAt || m.expiresAt > now)
      .sort((a, b) => a.timestamp - b.timestamp);
  },
  getAllMessages: (uid: string) => getAll<ChatMessage>(uid, 'messages'),
  getMessage: (uid: string, id: string): Promise<ChatMessage | undefined> =>
    openDbForUser(uid).then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction('messages', 'readonly');
          const req = tx.objectStore('messages').get(id);
          req.onsuccess = () => resolve(req.result as ChatMessage | undefined);
          req.onerror = () => reject(req.error);
        })
    ),
  saveMessage: (uid: string, msg: ChatMessage) => putOne(uid, 'messages', msg),
  deleteMessage: async (uid: string, id: string) => {
    await deleteOne(uid, 'messages', id);
    await deleteOne(uid, 'media', id).catch(() => {});
  },
  purgeExpiredMessages: async (uid: string): Promise<number> => {
    const all = await getAll<ChatMessage>(uid, 'messages');
    const now = Date.now();
    const expired = all.filter((m) => m.expiresAt && m.expiresAt <= now);
    if (!expired.length) return 0;
    const db = await openDbForUser(uid);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['messages', 'media'], 'readwrite');
      const store = tx.objectStore('messages');
      const mediaStore = tx.objectStore('media');
      expired.forEach((m) => {
        store.delete(m.id);
        if (m.localMediaId) mediaStore.delete(m.localMediaId);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return expired.length;
  },

  // Local device-only media Blob storage (videos, big files, voice notes — NEVER uploaded to cloud DB)
  saveMediaBlob: async (uid: string, record: LocalMediaRecord): Promise<boolean> => {
    // Cap persisted IndexedDB blobs safely at 80 MB per file (larger files stay playable in current session + downloadable)
    if (record.blob.size > 80 * 1024 * 1024) return false;
    try {
      await putOne(uid, 'media', record);
      return true;
    } catch {
      return false;
    }
  },
  getMediaBlob: (uid: string, id: string): Promise<LocalMediaRecord | undefined> =>
    openDbForUser(uid)
      .then(
        (db) =>
          new Promise<LocalMediaRecord | undefined>((resolve, reject) => {
            const tx = db.transaction('media', 'readonly');
            const req = tx.objectStore('media').get(id);
            req.onsuccess = () => resolve(req.result as LocalMediaRecord | undefined);
            req.onerror = () => reject(req.error);
          })
      )
      .catch(() => undefined),
  deleteMediaBlob: (uid: string, id: string) => deleteOne(uid, 'media', id).catch(() => {}),

  // Contacts
  getContacts: async (uid: string): Promise<Contact[]> => {
    const items = await getAll<Contact>(uid, 'contacts');
    return items.sort((a, b) => a.displayName.localeCompare(b.displayName));
  },
  saveContact: (uid: string, contact: Contact) => putOne(uid, 'contacts', contact),
  deleteContact: (uid: string, peerUid: string) => deleteOne(uid, 'contacts', peerUid),

  // Calls
  getCalls: async (uid: string): Promise<CallLogEntry[]> => {
    const items = await getAll<CallLogEntry>(uid, 'calls');
    return items.sort((a, b) => b.timestamp - a.timestamp);
  },
  saveCall: (uid: string, call: CallLogEntry) => putOne(uid, 'calls', call),
  clearCalls: async (uid: string) => {
    const db = await openDbForUser(uid);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('calls', 'readwrite');
      tx.objectStore('calls').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  // Full export/restore helpers for Encrypted Email Backup
  exportAll: async (uid: string) => {
    const [chats, messages, contacts, calls] = await Promise.all([
      localDb.getChats(uid),
      localDb.getAllMessages(uid),
      localDb.getContacts(uid),
      localDb.getCalls(uid),
    ]);
    return { chats, messages, contacts, calls };
  },

  restoreAll: async (
    uid: string,
    data: {
      chats: ChatThread[];
      messages: ChatMessage[];
      contacts: Contact[];
      calls: CallLogEntry[];
    }
  ) => {
    const db = await openDbForUser(uid);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['chats', 'messages', 'contacts', 'calls'], 'readwrite');
      data.chats?.forEach((c) => tx.objectStore('chats').put(c));
      data.messages?.forEach((m) => tx.objectStore('messages').put(m));
      data.contacts?.forEach((c) => tx.objectStore('contacts').put(c));
      data.calls?.forEach((c) => tx.objectStore('calls').put(c));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  wipeAll: async (uid: string) => {
    const db = await openDbForUser(uid);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['chats', 'messages', 'contacts', 'calls', 'media'], 'readwrite');
      tx.objectStore('chats').clear();
      tx.objectStore('messages').clear();
      tx.objectStore('contacts').clear();
      tx.objectStore('calls').clear();
      tx.objectStore('media').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
};
