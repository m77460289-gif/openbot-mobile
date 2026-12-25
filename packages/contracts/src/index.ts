/**
 * Shared contracts for Openbot_mobile (host <-> mobile app).
 * Dependency-free on purpose so it can run in Bun, React Native and Node.
 */

export const APP_NAME = 'Openbot Mobile';
export const API_VERSION = 1;
export const DEFAULT_HOST_PORT = 4780;
export const DEFAULT_HOST_URL = `http://127.0.0.1:${DEFAULT_HOST_PORT}`;
export const PAIRING_SCHEME = 'openbotmobile';
export const HOST_VERSION = '0.2.4';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_TEXT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_INSTRUCTIONS_LENGTH = 20_000;
export const DEFAULT_AGENT_EMOJI = '🤖';
export const DEFAULT_AGENT_COLOR = '#6D5DF6';

export const AGENT_COLORS = [
  '#6D5DF6',
  '#2F80ED',
  '#12A594',
  '#E5484D',
  '#F76B15',
  '#D6409F',
  '#30A46C',
  '#8E4EC6',
] as const;

export const AGENT_EMOJIS = [
  '🤖',
  '🧠',
  '🛠️',
  '💻',
  '📚',
  '✍️',
  '🔍',
  '🧪',
  '🎨',
  '📁',
  '⚡',
  '🌙',
  '🦊',
  '🐙',
  '🚀',
  '🧩',
] as const;

export const APPROVAL_MODES = ['ask', 'auto'] as const;
export type ApprovalMode = (typeof APPROVAL_MODES)[number];

export const EFFORT_VALUES = ['default', 'low', 'high', 'max'] as const;
export const MODE_VALUES = ['build', 'plan'] as const;

export const MESSAGE_PINS_LIMIT = 50;
export const MESSAGE_PINS_LIST_LIMIT = 200;
export const MESSAGE_PIN_TEXT_LIMIT = 1000;

/* -------------------------------------------------------------------------- */
/*  Pairing                                                                    */
/* -------------------------------------------------------------------------- */

export interface PairingPayload {
  url: string;
  token: string;
  name?: string;
}

/** Builds a QR-friendly URI: openbotmobile://pair?url=...&token=...&name=... */
export function buildPairingUri(payload: PairingPayload): string {
  const params = new URLSearchParams();
  params.set('url', payload.url);
  params.set('token', payload.token);
  if (payload.name) params.set('name', payload.name);
  return `${PAIRING_SCHEME}://pair?${params.toString()}`;
}

/**
 * Parses either the pairing URI or a JSON payload ({"url","token","name"}).
 * Returns null for anything that does not look like a valid pairing payload.
 */
export function parsePairingPayload(raw: string): PairingPayload | null {
  const text = raw.trim();
  if (!text) return null;
  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      return normalizePairing(obj.url, obj.token, obj.name);
    } catch {
      return null;
    }
  }
  if (text.startsWith(`${PAIRING_SCHEME}://`)) {
    try {
      const withoutScheme = text.slice(`${PAIRING_SCHEME}://`.length);
      const qIndex = withoutScheme.indexOf('?');
      const path = qIndex >= 0 ? withoutScheme.slice(0, qIndex) : withoutScheme;
      if (path.replace(/\/+$/, '') !== 'pair') return null;
      const query = qIndex >= 0 ? withoutScheme.slice(qIndex + 1) : '';
      const params = new URLSearchParams(query);
      return normalizePairing(params.get('url'), params.get('token'), params.get('name'));
    } catch {
      return null;
    }
  }
  return null;
}

function normalizePairing(url: unknown, token: unknown, name: unknown): PairingPayload | null {
  if (typeof url !== 'string' || typeof token !== 'string') return null;
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanToken = token.trim();
  if (!cleanUrl || !cleanToken) return null;
  if (!/^https?:\/\//i.test(cleanUrl)) return null;
  return {
    url: cleanUrl,
    token: cleanToken,
    ...(typeof name === 'string' && name.trim() ? { name: name.trim() } : {}),
  };
}

export function normalizeHostUrl(input: string): string {
  let url = input.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  return url;
}

/* -------------------------------------------------------------------------- */
/*  Agents                                                                     */
/* -------------------------------------------------------------------------- */

export interface Agent {
  id: string;
  name: string;
  emoji: string;
  color: string;
  description: string;
  instructions: string;
  provider: string;
  model: string | null;
  effort: string | null;
  mode: string | null;
  approvalMode: ApprovalMode;
  workspace: string;
  workspaceName: string;
  pinned: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAgentInput {
  name: string;
  emoji?: string;
  color?: string;
  description?: string;
  instructions?: string;
  provider?: string;
  model?: string | null;
  effort?: string | null;
  mode?: string | null;
  approvalMode?: ApprovalMode;
  workspaceName?: string;
  pinned?: boolean;
}

export interface UpdateAgentInput {
  name?: string;
  emoji?: string;
  color?: string;
  description?: string;
  instructions?: string;
  model?: string | null;
  effort?: string | null;
  mode?: string | null;
  approvalMode?: ApprovalMode;
  pinned?: boolean;
  archived?: boolean;
}

export type AgentStatus = 'idle' | 'queued' | 'running' | 'waiting_approval' | 'error';

export interface AgentsResponse {
  agents: Agent[];
}

export interface AgentResponse {
  agent: Agent;
}

/* -------------------------------------------------------------------------- */
/*  Messages & parts                                                           */
/* -------------------------------------------------------------------------- */

export type MessageRole = 'user' | 'assistant' | 'system';
export type MessageStatus = 'queued' | 'sent' | 'streaming' | 'completed' | 'failed' | 'cancelled';

export interface FileRef {
  /** Path relative to the agent workspace. */
  path: string;
  name: string;
  mime: string;
  size?: number;
}

export interface ToolLocation {
  path?: string;
  line?: number;
}

export type ToolCallStatus = 'pending' | 'in_progress' | 'completed' | 'failed';

export interface ToolCallData {
  toolCallId: string;
  name: string;
  title: string;
  kind: string;
  status: ToolCallStatus | string;
  locations: ToolLocation[];
  rawInput?: unknown;
  content?: unknown;
  rawOutput?: unknown;
  childSessionId?: string;
}

export interface MessageUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  thoughtTokens?: number;
  cachedReadTokens?: number;
  cost?: { amount: number; currency: string };
  used?: number;
  size?: number;
  stopReason?: string;
}

export interface PartBase {
  id: string;
  messageId: string;
  idx: number;
  createdAt: string;
  updatedAt: string;
}

export interface TextPart extends PartBase {
  type: 'text';
  text: string;
}

export interface ThinkingPart extends PartBase {
  type: 'thinking';
  text: string;
}

export interface ToolCallPart extends PartBase, ToolCallData {
  type: 'tool_call';
}

export interface FilePart extends PartBase, FileRef {
  type: 'file';
}

export interface ErrorPart extends PartBase {
  type: 'error';
  message: string;
}

export type MessagePart = TextPart | ThinkingPart | ToolCallPart | FilePart | ErrorPart;

export interface Message {
  id: string;
  agentId: string;
  sessionId: string | null;
  role: MessageRole;
  status: MessageStatus;
  clientMessageId: string | null;
  error: string | null;
  usage: MessageUsage | null;
  createdAt: string;
  completedAt: string | null;
  pinned: boolean;
  pinnedAt: string | null;
  parts: MessagePart[];
}

export interface MessagesResponse {
  messages: Message[];
  hasMore: boolean;
  nextCursor: string | null;
}

export type PinnedMessageAuthor = 'user' | 'assistant';

export interface PinnedMessage {
  messageId: string;
  author: PinnedMessageAuthor;
  text: string;
  createdAt: string;
  pinnedAt: string;
}

export interface PinnedMessagesResponse {
  agentId: string;
  pins: PinnedMessage[];
}

export interface SetMessagePinnedInput {
  messageId: string;
  pinned: boolean;
}

/** Only terminal user/assistant messages can be pinned. */
export function isMessagePinnable(message: Pick<Message, 'role' | 'status'>): boolean {
  return (
    message.role !== 'system' &&
    message.status !== 'queued' &&
    message.status !== 'sent' &&
    message.status !== 'streaming'
  );
}

export interface SendMessageInput {
  clientMessageId: string;
  text: string;
  attachments?: FileRef[];
}

export interface SendMessageResponse {
  message: Message;
  queued: boolean;
  duplicate: boolean;
}

export interface StopAgentInput {
  clearQueue?: boolean;
}

/* -------------------------------------------------------------------------- */
/*  Queue & approvals                                                          */
/* -------------------------------------------------------------------------- */

export type QueueState = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';

export interface QueueItem {
  id: string;
  agentId: string;
  messageId: string;
  text: string;
  state: QueueState;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
}

export interface QueueResponse {
  items: QueueItem[];
}

export type ApprovalDecision = 'allow_once' | 'allow_always' | 'deny';
export type ApprovalStatus = 'pending' | 'resolved' | 'cancelled';

export interface ApprovalOption {
  optionId: string;
  kind: string;
  name: string;
}

export interface ApprovalDetail {
  rawInput?: unknown;
  locations?: ToolLocation[];
  options?: ApprovalOption[];
}

export interface Approval {
  id: string;
  agentId: string;
  messageId: string | null;
  toolCallId: string;
  title: string;
  kind: string;
  detail: ApprovalDetail;
  status: ApprovalStatus;
  decision: ApprovalDecision | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface ApprovalsResponse {
  approvals: Approval[];
}

export interface ApprovalResponse {
  approval: Approval;
}

/* -------------------------------------------------------------------------- */
/*  Provider info                                                              */
/* -------------------------------------------------------------------------- */

export interface ProviderStatus {
  id: string;
  name: string;
  available: boolean;
  version: string | null;
  command: string;
  error?: string;
}

export interface InfoResponse {
  hostId: string;
  name: string;
  version: string;
  apiVersion: number;
  provider: ProviderStatus;
  limits: {
    maxUploadBytes: number;
    maxConcurrentTurns: number;
  };
}

export interface HealthResponse {
  ok: boolean;
  name: string;
  version: string;
  apiVersion: number;
  time: string;
}

export interface ModelOption {
  value: string;
  name: string;
}

export interface ModelsResponse {
  provider: string;
  available: boolean;
  error?: string;
  models: ModelOption[];
  efforts: string[];
  modes: string[];
  defaultModel: string | null;
  defaultEffort: string | null;
  defaultMode: string | null;
}

/* -------------------------------------------------------------------------- */
/*  Files                                                                      */
/* -------------------------------------------------------------------------- */

export interface FileEntry {
  name: string;
  path: string;
  type: 'file' | 'dir';
  size: number;
  mtime: number;
}

export interface FilesListResponse {
  path: string;
  entries: FileEntry[];
}

export interface UploadResponse {
  file: FileRef;
}

export interface WriteFileResponse {
  file: { path: string; name: string; size: number; mtime: number };
}

/* -------------------------------------------------------------------------- */
/*  Events (WebSocket + /v1/events)                                            */
/* -------------------------------------------------------------------------- */

export type HostEventType =
  | 'hello'
  | 'agent.created'
  | 'agent.updated'
  | 'agent.deleted'
  | 'message.created'
  | 'message.updated'
  | 'message.delta'
  | 'part.created'
  | 'part.updated'
  | 'message.completed'
  | 'message-pins-changed'
  | 'approval.requested'
  | 'approval.resolved'
  | 'queue.updated'
  | 'agent.status'
  | 'error';

export interface HostEvent<T = any> {
  /** Global monotonic sequence number. Absent on the transient `hello` event. */
  seq?: number;
  type: HostEventType;
  agentId?: string;
  data: T;
  ts?: string;
}

export interface EventsResponse {
  events: HostEvent[];
  lastSeq: number;
}

/* Event payload helpers */
export interface MessageEventData {
  message: Message;
}
export interface MessageDeltaData {
  messageId: string;
  partId: string;
  channel: 'text' | 'thinking';
  delta: string;
}
export interface PartEventData {
  messageId: string;
  part: MessagePart;
}
export interface ApprovalEventData {
  approval: Approval;
}
export interface QueueEventData {
  items: QueueItem[];
}
export interface AgentStatusEventData {
  status: AgentStatus;
  activeMessageId?: string | null;
}
export type MessagePinsEventData = PinnedMessagesResponse;

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}

/* -------------------------------------------------------------------------- */
/*  Client cache / outbox types (shared with mobile)                           */
/* -------------------------------------------------------------------------- */

export type LocalMessageStatus = MessageStatus | 'pending';

export function isTextLikeMime(mime: string): boolean {
  if (!mime) return false;
  if (mime.startsWith('text/')) return true;
  return /^(application\/(json|xml|javascript|x-sh|typescript|x-yaml|yaml|toml|x-httpd-php|sql)|image\/svg\+xml)$/i.test(
    mime,
  );
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export * from './search';
