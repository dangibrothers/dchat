import React from 'react';
import {
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Trash2,
  Video,
} from 'lucide-react';
import type { CallLogEntry, Contact } from '../types';
import { formatChatListTime, formatDuration, formatTime } from '../utils/format';
import { Avatar } from './Avatar';

interface CallsTabProps {
  calls: CallLogEntry[];
  contacts: Contact[];
  onStartCall: (peer: Contact, type: 'audio' | 'video') => void;
  onClearCalls: () => void;
}

export const CallsTab: React.FC<CallsTabProps> = ({
  calls,
  contacts,
  onStartCall,
  onClearCalls,
}) => {
  const findContact = (uid: string, fallback: CallLogEntry): Contact => {
    return (
      contacts.find((c) => c.uid === uid) || {
        uid,
        displayName: fallback.peerName,
        username: '',
        photoURL: fallback.peerPhoto,
        addedAt: fallback.timestamp,
      }
    );
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      <div className="px-4 py-3 flex items-center justify-between border-b border-[#e9edef] dark:border-[#222d34]">
        <h2 className="text-sm font-semibold text-[#54656f] dark:text-[#8696a0]">
          Recent calls
        </h2>
        {calls.length > 0 && (
          <button
            type="button"
            onClick={onClearCalls}
            className="inline-flex items-center gap-1 text-xs text-red-500 hover:underline"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear log
          </button>
        )}
      </div>

      {calls.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div className="w-16 h-16 rounded-full dc-bg-soft dc-text-primary flex items-center justify-center mb-4">
            <Phone className="w-7 h-7" />
          </div>
          <p className="text-sm font-semibold text-[#111b21] dark:text-[#e9edef]">
            No calls yet
          </p>
          <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-1 max-w-xs">
            Start a private audio or video call with any accepted friend.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#e9edef]/70 dark:divide-[#222d34]/70">
          {calls.map((c) => {
            const missed = c.outcome === 'missed' || c.outcome === 'rejected';
            const contact = findContact(c.peerUid, c);
            return (
              <div
                key={c.id}
                className="px-4 py-3 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#202c33] transition"
              >
                <Avatar src={c.peerPhoto} name={c.peerName} size="md" />
                <div className="flex-1 min-w-0">
                  <p
                    className={`text-sm font-semibold truncate ${
                      missed
                        ? 'text-red-500'
                        : 'text-[#111b21] dark:text-[#e9edef]'
                    }`}
                  >
                    {c.peerName}
                  </p>
                  <div className="flex items-center gap-1.5 text-xs text-[#667781] dark:text-[#8696a0] mt-0.5">
                    {missed ? (
                      <PhoneMissed className="w-3.5 h-3.5 text-red-500 shrink-0" />
                    ) : c.direction === 'incoming' ? (
                      <PhoneIncoming className="w-3.5 h-3.5 dc-text-primary shrink-0" />
                    ) : (
                      <PhoneOutgoing className="w-3.5 h-3.5 dc-text-primary shrink-0" />
                    )}
                    <span className="truncate">
                      {formatChatListTime(c.timestamp)}, {formatTime(c.timestamp)}
                      {c.durationSec > 0 ? ` · ${formatDuration(c.durationSec)}` : ''}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onStartCall(contact, 'audio')}
                    aria-label="Audio call"
                    className="p-2 rounded-full dc-text-dark hover:bg-black/5 dark:hover:bg-white/10 transition"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(contact, 'video')}
                    aria-label="Video call"
                    className="p-2 rounded-full dc-text-dark hover:bg-black/5 dark:hover:bg-white/10 transition"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {contacts.length > 0 && calls.length === 0 && (
        <div className="p-4 border-t border-[#e9edef] dark:border-[#222d34]">
          <p className="text-xs font-medium text-[#54656f] dark:text-[#8696a0] mb-2">
            Call a friend
          </p>
          <div className="space-y-1">
            {contacts
              .filter((c) => !c.blocked)
              .slice(0, 5)
              .map((peer) => (
                <div
                  key={peer.uid}
                  className="flex items-center gap-3 py-2 px-2 rounded-xl hover:bg-[#f5f6f6] dark:hover:bg-[#202c33]"
                >
                  <Avatar src={peer.photoURL} name={peer.displayName} size="sm" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[#111b21] dark:text-[#e9edef] truncate">
                      {peer.displayName}
                    </p>
                    <p className="text-xs text-[#667781] dark:text-[#8696a0]">@{peer.username}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartCall(peer, 'audio')}
                    className="p-2 rounded-full dc-text-primary hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(peer, 'video')}
                    className="p-2 rounded-full dc-text-primary hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
