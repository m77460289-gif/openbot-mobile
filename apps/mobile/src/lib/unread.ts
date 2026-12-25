import type { FilePart, Message, MessageStatus, TextPart } from '@openbot-mobile/contracts';

/** Single kv key holding per-agent local read markers, last-message previews and unread refs. */
export const CHAT_STATE_KEY = 'chat.state.v1';
export const LAST_MESSAGE_PREVIEW_LIMIT = 140;

export interface LastMessageSummary {
  messageId: string;
  role: 'user' | 'assistant';
  preview: string;
  createdAt: string;
}

export interface UnreadMessageRef {
  messageId: string;
  createdAt: string;
}

export interface AgentChatState {
  /** Timestamp of the newest server message the user has seen in this agent's chat. */
  lastReadAt: string | null;
  /** Latest server message summary, persisted so the agents list can show a preview offline. */
  lastMessage: LastMessageSummary | null;
  /** Final assistant messages that arrived while the chat was not open, oldest first. */
  unread: UnreadMessageRef[];
}

export type AgentChatStateMap = Record<string, AgentChatState>;

export function emptyAgentChatState(): AgentChatState {
  return { lastReadAt: null, lastMessage: null, unread: [] };
}

function timeOf(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const value = Date.parse(iso);
  return Number.isFinite(value) ? value : null;
}

/** Returns whichever ISO timestamp is later; invalid/missing values are ignored. */
export function laterIso(
  first: string | null | undefined,
  second: string | null | undefined,
): string | null {
  const a = timeOf(first);
  const b = timeOf(second);
  if (a === null) return b === null ? null : second!;
  if (b === null) return first!;
  return b > a ? second! : first!;
}

function isTerminalAssistantStatus(status: MessageStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}

/**
 * Timestamp that decides whether an assistant reply was finished after the last read.
 * A reply that started streaming before the user left and completed afterwards must
 * still become unread, so terminal assistant messages use completedAt when present.
 */
export function messageReadStamp(message: Message): string {
  if (message.role === 'assistant' && isTerminalAssistantStatus(message.status)) {
    const completed = timeOf(message.completedAt);
    if (completed !== null) return message.completedAt!;
  }
  return message.createdAt;
}

/** Collapses a message's text (or attachment names) into a one-line preview. */
export function messagePreview(message: Message, limit = LAST_MESSAGE_PREVIEW_LIMIT): string {
  const text = message.parts
    .filter((part): part is TextPart => part.type === 'text')
    .map((part) => part.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  let preview = text;
  if (!preview) {
    const names = message.parts
      .filter((part): part is FilePart => part.type === 'file')
      .map((part) => part.name)
      .filter(Boolean);
    if (names.length > 0) preview = `📎 ${names.join(', ')}`;
  }
  if (!preview || limit <= 0) return '';
  const chars = Array.from(preview);
  if (chars.length <= limit) return preview;
  return `${chars.slice(0, Math.max(1, limit - 1)).join('')}…`;
}

export function summarizeMessage(message: Message): LastMessageSummary | null {
  if (message.role === 'system' || message.id.startsWith('local:')) return null;
  if (timeOf(message.createdAt) === null) return null;
  const preview = messagePreview(message);
  if (!preview) return null;
  return {
    messageId: message.id,
    role: message.role,
    preview,
    createdAt: message.createdAt,
  };
}

export function latestMessageSummary(messages: Message[]): LastMessageSummary | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const summary = summarizeMessage(messages[index]!);
    if (summary) return summary;
  }
  return null;
}

function pickNewerSummary(
  current: LastMessageSummary | null,
  incoming: LastMessageSummary | null,
  preferIncomingOnTie = true,
): LastMessageSummary | null {
  if (!incoming) return current;
  if (!current) return incoming;
  const currentTime = timeOf(current.createdAt);
  const incomingTime = timeOf(incoming.createdAt);
  if (currentTime === null) return incoming;
  if (incomingTime === null) return current;
  if (incomingTime > currentTime) return incoming;
  if (incomingTime < currentTime) return current;
  // Same timestamp: keep the current object when identical, else prefer the newer event
  // (e.g. a streaming message transitioning to completed). When merging loaded history,
  // a different message with the same timestamp must not clobber a live preview.
  if (
    current.messageId === incoming.messageId &&
    current.role === incoming.role &&
    current.preview === incoming.preview
  ) {
    return current;
  }
  if (!preferIncomingOnTie && current.messageId !== incoming.messageId) return current;
  return incoming;
}

/**
 * Applies a live message event to the local chat state.
 *
 * While the chat is open, read state advances and every pending unread ref is cleared.
 * While it is closed, only final assistant replies whose completion stamp is newer
 * than lastReadAt are appended to the unread list (deduplicated by message id).
 */
export function recordChatMessage(
  state: AgentChatState,
  message: Message,
  eventKind: 'created' | 'completed',
  chatOpen: boolean,
): AgentChatState {
  if (message.role === 'system' || message.id.startsWith('local:')) return state;
  const summary = summarizeMessage(message);
  let lastMessage = state.lastMessage;
  if (summary) {
    const next = pickNewerSummary(lastMessage, summary);
    if (next !== lastMessage) lastMessage = next;
  }
  let lastReadAt = state.lastReadAt;
  let unread = state.unread;
  if (chatOpen) {
    lastReadAt = laterIso(lastReadAt, messageReadStamp(message));
    if (unread.length > 0) unread = [];
  } else if (
    eventKind === 'completed' &&
    message.role === 'assistant' &&
    isTerminalAssistantStatus(message.status)
  ) {
    const stamp = timeOf(messageReadStamp(message));
    const read = timeOf(lastReadAt);
    if (stamp !== null && (read === null || stamp > read)) {
      if (!unread.some((ref) => ref.messageId === message.id)) {
        unread = [...unread, { messageId: message.id, createdAt: message.createdAt }].sort(
          (a, b) => (timeOf(a.createdAt) ?? 0) - (timeOf(b.createdAt) ?? 0),
        );
      }
    }
  }
  if (
    lastMessage === state.lastMessage &&
    lastReadAt === state.lastReadAt &&
    unread === state.unread
  ) {
    return state;
  }
  return { lastReadAt, lastMessage, unread };
}

/** Marks an agent's chat as read: clears unread refs and advances the read marker. */
export function markChatRead(state: AgentChatState, readAt: string | null): AgentChatState {
  const lastReadAt = readAt ? laterIso(state.lastReadAt, readAt) : state.lastReadAt;
  if (lastReadAt === state.lastReadAt && state.unread.length === 0) return state;
  return { ...state, lastReadAt, unread: [] };
}

/** Records loaded/seen messages: refreshes the preview, advances the read marker, clears unread. */
export function applySeenMessages(state: AgentChatState, messages: Message[]): AgentChatState {
  const summary = latestMessageSummary(messages);
  const lastMessage = summary
    ? pickNewerSummary(state.lastMessage, summary, false) ?? state.lastMessage
    : state.lastMessage;
  const latest = latestMessageTimestamp(messages);
  const lastReadAt = latest ? laterIso(state.lastReadAt, latest) : state.lastReadAt;
  if (lastMessage === state.lastMessage && lastReadAt === state.lastReadAt && state.unread.length === 0) {
    return state;
  }
  return { lastReadAt, lastMessage, unread: [] };
}

/** Newest read stamp among loaded server user/assistant messages (local optimistic ids ignored). */
export function latestMessageTimestamp(messages: Message[]): string | null {
  let latest: string | null = null;
  for (const message of messages) {
    if (message.id.startsWith('local:') || message.role === 'system') continue;
    latest = laterIso(latest, messageReadStamp(message));
  }
  return latest;
}

/** First assistant message newer than lastReadAt in a chronologically sorted list. */
export function firstUnreadMessage(messages: Message[], lastReadAt: string | null): Message | null {
  const read = timeOf(lastReadAt);
  if (read === null) return null;
  for (const message of messages) {
    if (message.role !== 'assistant' || message.id.startsWith('local:')) continue;
    const stamp = timeOf(messageReadStamp(message));
    if (stamp !== null && stamp > read) return message;
  }
  return null;
}

/** Message id the chat screen should jump to when opening this agent. */
export function firstUnreadTargetId(
  state: AgentChatState | undefined,
  messages: Message[],
): string | null {
  if (!state) return null;
  if (state.unread.length > 0) {
    const sorted = [...state.unread].sort(
      (a, b) => (timeOf(a.createdAt) ?? 0) - (timeOf(b.createdAt) ?? 0),
    );
    return sorted[0]!.messageId;
  }
  return firstUnreadMessage(messages, state.lastReadAt)?.id ?? null;
}

function parseSummary(value: unknown): LastMessageSummary | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const messageId = typeof record.messageId === 'string' ? record.messageId : '';
  const role = record.role === 'user' || record.role === 'assistant' ? record.role : null;
  const preview = typeof record.preview === 'string' ? record.preview.trim() : '';
  const createdAt = typeof record.createdAt === 'string' && timeOf(record.createdAt) !== null
    ? record.createdAt
    : null;
  if (!messageId || !role || !preview || !createdAt) return null;
  return { messageId, role, preview, createdAt };
}

function parseUnreadRefs(value: unknown): UnreadMessageRef[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const refs: UnreadMessageRef[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const messageId = typeof record.messageId === 'string' ? record.messageId : '';
    const createdAt = typeof record.createdAt === 'string' && timeOf(record.createdAt) !== null
      ? record.createdAt
      : null;
    if (!messageId || !createdAt || seen.has(messageId)) continue;
    seen.add(messageId);
    refs.push({ messageId, createdAt });
  }
  refs.sort((a, b) => (timeOf(a.createdAt) ?? 0) - (timeOf(b.createdAt) ?? 0));
  return refs;
}

export function sanitizeChatStateMap(value: unknown): AgentChatStateMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: AgentChatStateMap = {};
  for (const [agentId, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!agentId || !raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const record = raw as Record<string, unknown>;
    const lastReadAt =
      typeof record.lastReadAt === 'string' && timeOf(record.lastReadAt) !== null
        ? record.lastReadAt
        : null;
    const lastMessage = parseSummary(record.lastMessage);
    const unread = parseUnreadRefs(record.unread);
    if (lastReadAt === null && lastMessage === null && unread.length === 0) continue;
    result[agentId] = { lastReadAt, lastMessage, unread };
  }
  return result;
}

export function decodeChatStateMap(raw: string | null | undefined): AgentChatStateMap {
  if (!raw) return {};
  try {
    return sanitizeChatStateMap(JSON.parse(raw));
  } catch {
    return {};
  }
}
