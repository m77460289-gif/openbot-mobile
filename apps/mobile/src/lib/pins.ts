import { isMessagePinnable, type Message, type PinnedMessage } from '@openbot-mobile/contracts';

/** Local optimistic messages and non-terminal messages cannot be pinned yet. */
export function canPinMessage(message: Message): boolean {
  if (message.id.startsWith('local:')) return false;
  return isMessagePinnable(message);
}

/**
 * Applies a full per-agent pin snapshot to cached/loaded messages.
 * Returns the original array when every message already matches.
 */
export function reconcilePinnedMessages(messages: Message[], pins: PinnedMessage[]): Message[] {
  const byId = new Map(pins.map((pin) => [pin.messageId, pin]));
  let changed = false;
  const next = messages.map((message) => {
    const pin = byId.get(message.id);
    const pinned = pin !== undefined;
    const pinnedAt = pin?.pinnedAt ?? null;
    if (message.pinned === pinned && message.pinnedAt === pinnedAt) return message;
    changed = true;
    return { ...message, pinned, pinnedAt };
  });
  return changed ? next : messages;
}
