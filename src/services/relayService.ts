import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { hashEmail, isValidUsername, normalizeUsername } from '../utils/stripExif';
import { getPairId } from '../utils/format';
import type {
  CallSignal,
  ChatMessage,
  FriendRequest,
  Friendship,
  GroupChat,
  GroupInvite,
  LookupResult,
  PresenceInfo,
  StatusStory,
  StatusViewer,
  UserProfile,
} from '../types';

export type RelayEnvelopeKind = 'message' | 'receipt' | 'edit' | 'delete' | 'reaction' | 'group_sync';

export interface RelayEnvelope {
  id: string;
  fromUid: string;
  toUid: string;
  chatId: string;
  kind: RelayEnvelopeKind;
  payload: string;
  createdAt: number;
}

// ---------- Profile & Exact-Match Private Discovery ----------

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function isUsernameAvailable(username: string, currentUid?: string): Promise<boolean> {
  const norm = normalizeUsername(username);
  if (!isValidUsername(norm)) return false;
  try {
    const snap = await getDoc(doc(db, 'usernames', norm));
    if (!snap.exists()) return true;
    return snap.data()?.uid === currentUid;
  } catch {
    return false;
  }
}

export async function saveUserProfile(
  profile: UserProfile,
  previousUsername?: string
): Promise<UserProfile> {
  const normUsername = normalizeUsername(profile.username);
  if (!isValidUsername(normUsername)) {
    throw new Error('Username must be 3–32 characters (letters, numbers, underscore only).');
  }

  const cleanDisplayName = profile.displayName.trim().slice(0, 60);
  if (cleanDisplayName.length < 1) {
    throw new Error('Display name cannot be empty.');
  }

  const cleanAbout = (profile.about || '').trim().slice(0, 160);
  const cleanPhotoURL = profile.photoURL || '';
  if (cleanPhotoURL.length > 200_000) {
    throw new Error('Profile photo is too large. Please pick a smaller image.');
  }

  const now = Math.floor(Date.now());

  try {
    // Check uniqueness first before touching users/{uid}
    const existingLookup = await getDoc(doc(db, 'usernames', normUsername));
    if (existingLookup.exists() && existingLookup.data()?.uid !== profile.uid) {
      throw new Error(`@${normUsername} is already taken. Please pick another username.`);
    }

    // Read existing user doc to preserve immutable fields (uid, email, emailHash, createdAt) on update
    const userRef = doc(db, 'users', profile.uid);
    const existingUserSnap = await getDoc(userRef);
    const existingUser = existingUserSnap.exists() ? (existingUserSnap.data() as UserProfile) : null;

    const cleanEmail = existingUser
      ? existingUser.email
      : profile.email.trim().toLowerCase();
    const emailHash = existingUser
      ? existingUser.emailHash
      : await hashEmail(cleanEmail);
    const createdAt = existingUser
      ? existingUser.createdAt
      : Math.floor(profile.createdAt || now);

    const payload: UserProfile = {
      uid: profile.uid,
      displayName: cleanDisplayName,
      username: normUsername,
      email: cleanEmail,
      emailHash,
      photoURL: cleanPhotoURL,
      about: cleanAbout,
      createdAt,
      updatedAt: now,
    };

    const prevNorm = normalizeUsername(previousUsername || existingUser?.username || '');

    // Step 1: write users/{uid} first (required by firestore.rules cross-doc validation)
    await setDoc(userRef, payload);

    const lookupData: LookupResult = {
      uid: profile.uid,
      username: normUsername,
      displayName: cleanDisplayName,
      photoURL: cleanPhotoURL,
    };

    // Step 2: claim/update usernames/{normUsername} (roll back users/{uid} if another user raced us)
    try {
      await setDoc(doc(db, 'usernames', normUsername), lookupData);
    } catch (claimErr) {
      if (existingUser) {
        await setDoc(userRef, existingUser).catch(() => {});
      }
      const code = (claimErr as { code?: string })?.code || '';
      if (code === 'permission-denied' || code === 'already-exists') {
        throw new Error(`@${normUsername} is already taken. Please pick another username.`);
      }
      throw claimErr;
    }

    // Step 3: update email lookup hash to stay in sync with new username/name/photo
    await setDoc(doc(db, 'emailLookups', emailHash), lookupData);

    // Step 4: release previous username ONLY after new lookups succeed
    if (prevNorm && prevNorm !== normUsername) {
      await deleteDoc(doc(db, 'usernames', prevNorm)).catch(() => {});
    }

    return payload;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already taken') ||
        err.message.includes('Username must be') ||
        err.message.includes('Display name') ||
        err.message.includes('too large'))
    ) {
      throw err;
    }
    console.error('saveUserProfile failed:', err);
    const code = (err as { code?: string })?.code || '';
    if (code === 'permission-denied') {
      throw new Error('Could not save profile. Please verify your email and try again.');
    }
    throw new Error('Could not save profile right now. Please try again.');
  }
}

/**
 * Strictly exact-match private lookup: either exact @username or exact Email ID (SHA-256 hashed).
 * Never enumerates or lists users.
 */
export async function findUserExact(input: string): Promise<LookupResult | null> {
  const trimmed = input.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.includes('@') && !trimmed.startsWith('@')) {
      const emailHash = await hashEmail(trimmed);
      const snap = await getDoc(doc(db, 'emailLookups', emailHash));
      return snap.exists() ? (snap.data() as LookupResult) : null;
    }

    const norm = normalizeUsername(trimmed);
    if (!norm) return null;
    const snap = await getDoc(doc(db, 'usernames', norm));
    return snap.exists() ? (snap.data() as LookupResult) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'lookup');
  }
}

// ---------- Friend Requests & Friendships ----------

export async function sendFriendRequest(from: UserProfile, to: LookupResult): Promise<void> {
  if (from.uid === to.uid) throw new Error('You cannot send a friend request to yourself.');
  const pairId = getPairId(from.uid, to.uid);
  const path = `friendRequests/${pairId}`;
  try {
    const fSnap = await getDoc(doc(db, 'friendships', pairId));
    if (fSnap.exists() && fSnap.data()?.status === 'active') {
      throw new Error('You are already friends with this user.');
    }
    if (fSnap.exists() && fSnap.data()?.status === 'blocked') {
      throw new Error('Cannot send a friend request to this user.');
    }
    const now = Date.now();
    const req: FriendRequest = {
      id: pairId,
      fromUid: from.uid,
      toUid: to.uid,
      fromName: from.displayName,
      fromUsername: from.username,
      fromPhoto: from.photoURL || '',
      toName: to.displayName,
      toUsername: to.username,
      toPhoto: to.photoURL || '',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(doc(db, 'friendRequests', pairId), req);
  } catch (err) {
    if (err instanceof Error && (err.message.includes('already friends') || err.message.includes('Cannot send'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function acceptFriendRequest(req: FriendRequest): Promise<void> {
  const now = Date.now();
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'friendships', req.id), {
      members: [req.fromUid, req.toUid].sort() as [string, string],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    batch.update(doc(db, 'friendRequests', req.id), {
      status: 'accepted',
      updatedAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendships/${req.id}`);
  }
}

export async function rejectFriendRequest(reqId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendRequests', reqId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendRequests/${reqId}`);
  }
}

export async function unfriendUser(myUid: string, peerUid: string): Promise<void> {
  const pairId = getPairId(myUid, peerUid);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'friendships', pairId));
    batch.delete(doc(db, 'friendRequests', pairId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendships/${pairId}`);
  }
}

export async function blockUser(myUid: string, peerUid: string): Promise<void> {
  const pairId = getPairId(myUid, peerUid);
  const now = Date.now();
  const ref = doc(db, 'friendships', pairId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        status: 'blocked',
        blockedBy: myUid,
        updatedAt: now,
      });
    } else {
      await setDoc(ref, {
        members: [myUid, peerUid].sort() as [string, string],
        status: 'blocked',
        blockedBy: myUid,
        createdAt: now,
        updatedAt: now,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendships/${pairId}`);
  }
}

export async function unblockUser(myUid: string, peerUid: string): Promise<void> {
  const pairId = getPairId(myUid, peerUid);
  try {
    const reqSnap = await getDoc(doc(db, 'friendRequests', pairId));
    if (reqSnap.exists() && reqSnap.data()?.status === 'accepted') {
      await updateDoc(doc(db, 'friendships', pairId), {
        status: 'active',
        blockedBy: '',
        updatedAt: Date.now(),
      });
    } else {
      await deleteDoc(doc(db, 'friendships', pairId));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friendships/${pairId}`);
  }
}

export function subscribeIncomingRequests(
  uid: string,
  cb: (reqs: FriendRequest[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'friendRequests'),
    where('toUid', '==', uid),
    where('status', '==', 'pending')
  );
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as FriendRequest), id: d.id }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
  );
}

export function subscribeOutgoingRequests(
  uid: string,
  cb: (reqs: FriendRequest[]) => void
): Unsubscribe {
  const q = query(collection(db, 'friendRequests'), where('fromUid', '==', uid));
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as FriendRequest), id: d.id }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
  );
}

export function subscribeFriendships(
  uid: string,
  cb: (items: Friendship[]) => void
): Unsubscribe {
  const q = query(collection(db, 'friendships'), where('members', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as Friendship), id: d.id }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendships')
  );
}

// ---------- Burn-After-Delivery Relay ----------

export async function sendRelayEnvelope(
  fromUid: string,
  toUid: string,
  chatId: string,
  kind: RelayEnvelopeKind,
  payloadObj: unknown
): Promise<string> {
  const payload = JSON.stringify(payloadObj);
  if (payload.length > 890_000) {
    throw new Error('Attachment is too large for relay delivery. Try a smaller image or file.');
  }
  try {
    const ref = await addDoc(collection(db, 'relayMessages'), {
      fromUid,
      toUid,
      chatId,
      kind,
      payload,
      createdAt: Date.now(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'relayMessages');
  }
}

export async function sendChatMessageViaRelay(
  sender: UserProfile,
  recipients: string[],
  message: ChatMessage
): Promise<void> {
  await Promise.all(
    recipients
      .filter((rid) => rid !== sender.uid)
      .map((toUid) => sendRelayEnvelope(sender.uid, toUid, message.chatId, 'message', message))
  );
}

export async function burnRelayEnvelope(envelopeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'relayMessages', envelopeId));
  } catch {
    // Best-effort burn (already deleted or transient)
  }
}

export function subscribeRelayInbox(
  uid: string,
  onEnvelope: (env: RelayEnvelope) => void
): Unsubscribe {
  const q = query(collection(db, 'relayMessages'), where('toUid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      snap.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const data = change.doc.data();
          onEnvelope({
            id: change.doc.id,
            fromUid: data.fromUid,
            toUid: data.toUid,
            chatId: data.chatId,
            kind: data.kind,
            payload: data.payload,
            createdAt: data.createdAt,
          });
        }
      });
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'relayMessages')
  );
}

// ---------- Presence & Typing ----------

export async function updatePresence(
  uid: string,
  online: boolean,
  typingTo = ''
): Promise<void> {
  try {
    await setDoc(doc(db, 'presence', uid), {
      uid,
      online,
      lastSeen: Date.now(),
      typingTo,
      typingAt: typingTo ? Date.now() : 0,
    });
  } catch {
    // Non-critical presence update
  }
}

export function subscribePresence(uid: string, cb: (info: PresenceInfo | null) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'presence', uid),
    (snap) => cb(snap.exists() ? (snap.data() as PresenceInfo) : null),
    () => cb(null)
  );
}

// ---------- Group Chats (Consent-Based Invites) ----------

export async function createGroupChat(
  creator: UserProfile,
  name: string,
  memberUids: string[],
  photoURL = ''
): Promise<GroupChat> {
  const inviteTargets = Array.from(new Set(memberUids.filter((uid) => uid !== creator.uid)));
  const now = Date.now();
  const groupRef = doc(collection(db, 'groups'));
  const group: GroupChat = {
    id: groupRef.id,
    name: name.trim().slice(0, 80),
    photoURL,
    createdBy: creator.uid,
    members: [creator.uid],
    admins: [creator.uid],
    createdAt: now,
  };
  try {
    await setDoc(groupRef, group);
    // Invite accepted friends — they join once they accept the invite
    await Promise.all(
      inviteTargets.map((toUid) => {
        const inviteId = `${group.id}_${toUid}`;
        const invite: GroupInvite = {
          id: inviteId,
          groupId: group.id,
          groupName: group.name,
          fromUid: creator.uid,
          fromName: creator.displayName,
          toUid,
          status: 'pending',
          createdAt: now,
        };
        return setDoc(doc(db, 'groupInvites', inviteId), invite);
      })
    );
    return group;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'groups');
  }
}

export function subscribeGroupInvites(
  uid: string,
  cb: (invites: GroupInvite[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'groupInvites'),
    where('toUid', '==', uid),
    where('status', '==', 'pending')
  );
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as GroupInvite), id: d.id }))),
    () => cb([])
  );
}

export async function acceptGroupInvite(invite: GroupInvite, myUid: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', invite.groupId), {
      members: arrayUnion(myUid),
    });
    batch.update(doc(db, 'groupInvites', invite.id), {
      status: 'accepted',
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groupInvites/${invite.id}`);
  }
}

export async function declineGroupInvite(inviteId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'groupInvites', inviteId), {
      status: 'declined',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groupInvites/${inviteId}`);
  }
}

export function subscribeMyGroups(uid: string, cb: (groups: GroupChat[]) => void): Unsubscribe {
  const q = query(collection(db, 'groups'), where('members', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as GroupChat), id: d.id }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'groups')
  );
}

// ---------- Private 24-Hour Status Stories ----------

export async function postStatusStory(
  owner: UserProfile,
  friendUids: string[],
  story: { type: 'text' | 'image' | 'video'; content: string; caption?: string; bgColor?: string }
): Promise<void> {
  const now = Date.now();
  const expiresAt = now + 24 * 60 * 60 * 1000;
  const allowedUids = Array.from(new Set([owner.uid, ...friendUids]));
  try {
    await addDoc(collection(db, 'statuses'), {
      ownerUid: owner.uid,
      ownerName: owner.displayName,
      ownerUsername: owner.username,
      ownerPhoto: owner.photoURL || '',
      type: story.type,
      content: story.content,
      caption: (story.caption || '').slice(0, 300),
      bgColor: story.bgColor || '#008069',
      allowedUids,
      viewers: [],
      createdAt: now,
      expiresAt,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'statuses');
  }
}

export async function markStatusViewed(statusId: string, viewer: StatusViewer): Promise<void> {
  try {
    await setDoc(doc(db, 'statuses', statusId, 'viewers', viewer.uid), viewer);
  } catch {
    // ignore duplicate/already-viewed error (subcollection create is once-per-uid)
  }
}

export async function fetchStatusViewers(statusId: string): Promise<StatusViewer[]> {
  try {
    const snap = await getDocs(collection(db, 'statuses', statusId, 'viewers'));
    return snap.docs
      .map((d) => d.data() as StatusViewer)
      .sort((a, b) => b.viewedAt - a.viewedAt);
  } catch {
    return [];
  }
}

export async function deleteStatusStory(statusId: string): Promise<void> {
  try {
    const viewersSnap = await getDocs(collection(db, 'statuses', statusId, 'viewers'));
    if (!viewersSnap.empty) {
      const batch = writeBatch(db);
      viewersSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'statuses', statusId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `statuses/${statusId}`);
  }
}

export function subscribeStatuses(uid: string, cb: (items: StatusStory[]) => void): Unsubscribe {
  const q = query(
    collection(db, 'statuses'),
    where('allowedUids', 'array-contains', uid),
    where('expiresAt', '>', Date.now())
  );
  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const stories = snap.docs
        .map((d) => ({ ...(d.data() as Omit<StatusStory, 'id'>), id: d.id } as StatusStory))
        .filter((s) => s.expiresAt > now)
        .sort((a, b) => b.createdAt - a.createdAt);
      cb(stories);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'statuses')
  );
}

// ---------- WebRTC Call Signaling ----------

export async function createCallSignal(signal: Omit<CallSignal, 'id'>): Promise<string> {
  try {
    const ref = await addDoc(collection(db, 'callSignals'), signal);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'callSignals');
  }
}

export async function updateCallSignal(callId: string, patch: Partial<CallSignal>): Promise<void> {
  try {
    await updateDoc(doc(db, 'callSignals', callId), { ...patch, updatedAt: Date.now() });
  } catch {
    // call may already be ended/deleted
  }
}

export async function addIceCandidate(
  callId: string,
  senderUid: string,
  candidate: RTCIceCandidateInit
): Promise<void> {
  try {
    await addDoc(collection(db, 'callSignals', callId, 'candidates'), {
      senderUid,
      candidate: JSON.stringify(candidate),
      createdAt: Date.now(),
    });
  } catch {
    // ignore late candidate
  }
}

export async function cleanupCallSignal(callId: string): Promise<void> {
  try {
    const cands = await getDocs(collection(db, 'callSignals', callId, 'candidates'));
    await Promise.all(cands.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
    await deleteDoc(doc(db, 'callSignals', callId)).catch(() => {});
  } catch {
    // best effort cleanup
  }
}

export function subscribeIncomingCalls(
  uid: string,
  cb: (calls: CallSignal[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'callSignals'),
    where('toUid', '==', uid),
    where('status', '==', 'ringing')
  );
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as Omit<CallSignal, 'id'>), id: d.id }))),
    () => cb([])
  );
}

export function subscribeCallDoc(callId: string, cb: (signal: CallSignal | null) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'callSignals', callId),
    (snap) => cb(snap.exists() ? ({ ...(snap.data() as Omit<CallSignal, 'id'>), id: snap.id }) : null),
    () => cb(null)
  );
}

export function subscribeIceCandidates(
  callId: string,
  myUid: string,
  onCandidate: (c: RTCIceCandidateInit) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'callSignals', callId, 'candidates'),
    (snap) => {
      snap.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const data = change.doc.data();
          if (data.senderUid !== myUid && data.candidate) {
            try {
              onCandidate(JSON.parse(data.candidate));
            } catch {
              // ignore bad candidate
            }
          }
        }
      });
    },
    () => {}
  );
}
