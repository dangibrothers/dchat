export type TabKey = 'chats' | 'status' | 'calls';

export type MessageType = 'text' | 'image' | 'video' | 'document' | 'audio';

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'seen';

export type DisappearingTimer = 0 | 30 | 300 | 3600 | 86400 | 604800; // seconds (0 = off)

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  email: string;
  emailHash: string;
  photoURL: string;
  about: string;
  createdAt: number;
  updatedAt: number;
}

export interface LookupResult {
  uid: string;
  username: string;
  displayName: string;
  photoURL: string;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  fromUsername: string;
  fromPhoto: string;
  toName: string;
  toUsername: string;
  toPhoto: string;
  status: 'pending' | 'accepted' | 'rejected' | 'blocked';
  createdAt: number;
  updatedAt: number;
}

export interface Contact {
  uid: string;
  displayName: string;
  username: string;
  photoURL: string;
  about?: string;
  blocked?: boolean;
  addedAt: number;
}

export interface Friendship {
  id: string;
  members: [string, string];
  status: 'active' | 'blocked';
  blockedBy?: string;
  createdAt: number;
  updatedAt: number;
}

export interface GroupChat {
  id: string;
  name: string;
  photoURL: string;
  createdBy: string;
  members: string[];
  admins: string[];
  createdAt: number;
}

export interface GroupInvite {
  id: string; // `${groupId}_${toUid}`
  groupId: string;
  groupName: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

export interface ReplyRef {
  messageId: string;
  senderName: string;
  textPreview: string;
  type: MessageType;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderUid: string;
  senderName: string;
  senderPhoto?: string;
  type: MessageType;
  text: string;
  mediaDataUrl?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  durationSec?: number;
  waveform?: number[];
  replyTo?: ReplyRef;
  reactions: Record<string, string>; // uid -> emoji
  edited?: boolean;
  deletedForEveryone?: boolean;
  forwarded?: boolean;
  viewOnce?: boolean;
  viewOnceOpened?: boolean;
  status: MessageStatus;
  timestamp: number;
  expiresAt?: number;
  // Direct device-to-device transfer metadata (zero cloud database storage)
  localMediaId?: string;
  transferMode?: 'direct' | 'relay';
  transferState?: 'connecting' | 'transferring' | 'completed' | 'waiting' | 'failed' | 'canceled';
  transferProgress?: number; // 0..100
  transferredBytes?: number;
  transferError?: string;
}

export interface ChatThread {
  chatId: string;
  isGroup: boolean;
  peerUid?: string;
  groupId?: string;
  name: string;
  username?: string;
  photoURL: string;
  members: string[];
  lastMessageText: string;
  lastMessageType?: MessageType;
  lastMessageTime: number;
  lastMessageSenderUid?: string;
  lastMessageStatus?: MessageStatus;
  unreadCount: number;
  disappearingTimer: DisappearingTimer;
  pinned?: boolean;
  muted?: boolean;
  hidden?: boolean;
}

export interface StatusViewer {
  uid: string;
  name: string;
  photoURL: string;
  viewedAt: number;
}

export interface StatusStory {
  id: string;
  ownerUid: string;
  ownerName: string;
  ownerUsername: string;
  ownerPhoto: string;
  type: 'text' | 'image' | 'video';
  content: string;
  caption?: string;
  bgColor?: string;
  allowedUids: string[];
  viewers: StatusViewer[];
  createdAt: number;
  expiresAt: number;
}

export interface CallLogEntry {
  id: string;
  peerUid: string;
  peerName: string;
  peerPhoto: string;
  callType: 'audio' | 'video';
  direction: 'incoming' | 'outgoing';
  outcome: 'answered' | 'missed' | 'rejected' | 'ended';
  durationSec: number;
  timestamp: number;
}

export interface CallSignal {
  id: string;
  fromUid: string;
  fromName: string;
  fromPhoto: string;
  toUid: string;
  callType: 'audio' | 'video';
  status: 'ringing' | 'answered' | 'rejected' | 'ended' | 'busy';
  offer?: string;
  answer?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PresenceInfo {
  uid: string;
  online: boolean;
  lastSeen: number;
  typingTo?: string;
  typingAt?: number;
}

export interface EncryptedBackupFile {
  format: 'dchat-encrypted-backup';
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-GCM-256';
  salt: string;
  iv: string;
  ciphertext: string;
  createdAt: number;
  accountEmail: string;
}

export interface DecryptedBackupPayload {
  exportedAt: number;
  accountEmail: string;
  chats: ChatThread[];
  messages: ChatMessage[];
  contacts: Contact[];
  calls: CallLogEntry[];
}
