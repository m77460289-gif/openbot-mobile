import {
  MAX_UPLOAD_BYTES,
  normalizeHostUrl,
  type Agent,
  type Approval,
  type ApprovalDecision,
  type CreateAgentInput,
  type FileEntry,
  type FileRef,
  type HostEvent,
  type InfoResponse,
  type Message,
  type MessagesResponse,
  type MessageSearchResponse,
  type ModelsResponse,
  type PinnedMessagesResponse,
  type QueueItem,
  type SendMessageInput,
  type SetMessagePinnedInput,
  type SendMessageResponse,
  type UpdateAgentInput,
} from '@openbot-mobile/contracts';
import { File as ExpoFile } from 'expo-file-system';
import type { PickedFile } from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly isNetworkError = false,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const DEFAULT_TIMEOUT = 20_000;
const UPLOAD_TIMEOUT = 120_000;

function friendlyMessage(status: number, code: string, serverMessage?: string): string {
  if (status === 401) return 'Invalid or missing token';
  if (status === 413) return 'File is too large';
  if (status === 429) return 'Too many requests';
  if (serverMessage && serverMessage.trim()) return serverMessage.trim();
  if (code === 'timeout') return 'Request timed out';
  if (status >= 500) return 'Host internal error';
  return `Request failed (${status})`;
}

async function parseError(res: Response): Promise<ApiError> {
  let code = 'http_error';
  let message = '';
  try {
    const data = await res.json();
    if (data && typeof data === 'object' && data.error && typeof data.error === 'object') {
      code = typeof data.error.code === 'string' ? data.error.code : code;
      message = typeof data.error.message === 'string' ? data.error.message : '';
    }
  } catch {
    /* not json */
  }
  return new ApiError(friendlyMessage(res.status, code, message), res.status, code);
}

export class ApiClient {
  readonly baseUrl: string;
  readonly token: string;

  constructor(baseUrl: string, token: string) {
    this.baseUrl = normalizeHostUrl(baseUrl);
    this.token = token;
  }

  private async request<T>(
    method: string,
    path: string,
    options: { body?: unknown; timeoutMs?: number; auth?: boolean; signal?: AbortSignal; rawBody?: BodyInit } = {},
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT);
    const headers: Record<string, string> = { accept: 'application/json' };
    if (options.auth !== false) headers.authorization = `Bearer ${this.token}`;
    let body: BodyInit | undefined;
    if (options.rawBody !== undefined) {
      body = options.rawBody;
    } else if (options.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(options.body);
    }
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body,
        signal: options.signal ?? controller.signal,
      });
      if (!res.ok) throw await parseError(res);
      if (res.status === 204) return undefined as T;
      const text = await res.text();
      if (!text) return undefined as T;
      return JSON.parse(text) as T;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiError('Request timed out', 0, 'timeout', true);
      }
      const message = err instanceof Error ? err.message : String(err);
      throw new ApiError(`Cannot reach the host (${message})`, 0, 'network', true);
    } finally {
      clearTimeout(timeout);
    }
  }

  health(): Promise<{ ok: boolean; name: string; version: string; apiVersion: number }> {
    return this.request('GET', '/v1/health', { auth: false, timeoutMs: 8000 });
  }

  info(): Promise<InfoResponse> {
    return this.request('GET', '/v1/info');
  }

  listAgents(includeArchived = true): Promise<{ agents: Agent[] }> {
    return this.request('GET', `/v1/agents?includeArchived=${includeArchived ? '1' : '0'}`);
  }

  getAgent(id: string): Promise<{ agent: Agent }> {
    return this.request('GET', `/v1/agents/${encodeURIComponent(id)}`);
  }

  createAgent(input: CreateAgentInput): Promise<{ agent: Agent }> {
    return this.request('POST', '/v1/agents', { body: input });
  }

  updateAgent(id: string, patch: UpdateAgentInput): Promise<{ agent: Agent }> {
    return this.request('PATCH', `/v1/agents/${encodeURIComponent(id)}`, { body: patch });
  }

  deleteAgent(id: string, deleteFiles = false): Promise<{ ok: true }> {
    return this.request('DELETE', `/v1/agents/${encodeURIComponent(id)}?deleteFiles=${deleteFiles ? '1' : '0'}`);
  }

  getMessages(agentId: string, options: { limit?: number; before?: string | null } = {}): Promise<MessagesResponse> {
    const params = new URLSearchParams();
    params.set('limit', String(options.limit ?? 50));
    if (options.before) params.set('before', options.before);
    return this.request('GET', `/v1/agents/${encodeURIComponent(agentId)}/messages?${params.toString()}`);
  }

  searchMessages(
    agentId: string,
    query: string,
    options: { limit?: number; before?: string | null } = {},
  ): Promise<MessageSearchResponse> {
    const params = new URLSearchParams();
    params.set('q', query);
    params.set('limit', String(options.limit ?? 25));
    if (options.before) params.set('before', options.before);
    return this.request('GET', `/v1/agents/${encodeURIComponent(agentId)}/messages/search?${params.toString()}`);
  }

  sendMessage(agentId: string, input: SendMessageInput): Promise<SendMessageResponse> {
    return this.request('POST', `/v1/agents/${encodeURIComponent(agentId)}/messages`, { body: input });
  }

  retryMessage(agentId: string, messageId: string): Promise<SendMessageResponse> {
    return this.request('POST', `/v1/agents/${encodeURIComponent(agentId)}/messages/${encodeURIComponent(messageId)}/retry`);
  }

  listPins(agentId: string): Promise<PinnedMessagesResponse> {
    return this.request('GET', `/v1/agents/${encodeURIComponent(agentId)}/pins`);
  }

  setMessagePinned(agentId: string, input: SetMessagePinnedInput): Promise<PinnedMessagesResponse> {
    return this.request('POST', `/v1/agents/${encodeURIComponent(agentId)}/pins`, { body: input });
  }

  stopAgent(agentId: string, clearQueue = false): Promise<{ ok: true; stopping: boolean; cleared: number }> {
    return this.request('POST', `/v1/agents/${encodeURIComponent(agentId)}/stop`, { body: { clearQueue } });
  }

  getQueue(agentId: string): Promise<{ items: QueueItem[] }> {
    return this.request('GET', `/v1/agents/${encodeURIComponent(agentId)}/queue`);
  }

  cancelQueueItem(queueId: string): Promise<{ ok: true }> {
    return this.request('DELETE', `/v1/queue/${encodeURIComponent(queueId)}`);
  }

  listApprovals(options: { status?: 'pending' | 'resolved' | 'cancelled' | 'all'; agentId?: string } = {}): Promise<{
    approvals: Approval[];
  }> {
    const params = new URLSearchParams();
    params.set('status', options.status ?? 'pending');
    if (options.agentId) params.set('agentId', options.agentId);
    return this.request('GET', `/v1/approvals?${params.toString()}`);
  }

  resolveApproval(id: string, decision: ApprovalDecision): Promise<{ approval: Approval }> {
    return this.request('POST', `/v1/approvals/${encodeURIComponent(id)}`, { body: { decision } });
  }

  getModels(refresh = false): Promise<ModelsResponse> {
    return this.request('GET', `/v1/providers/opencode/models${refresh ? '?refresh=1' : ''}`, {
      timeoutMs: 60_000,
    });
  }

  getEvents(since = 0, limit = 200): Promise<{ events: HostEvent[]; lastSeq: number }> {
    return this.request('GET', `/v1/events?since=${since}&limit=${limit}`);
  }

  listFiles(agentId: string, path = ''): Promise<{ path: string; entries: FileEntry[] }> {
    const params = new URLSearchParams();
    if (path) params.set('path', path);
    const qs = params.toString();
    return this.request('GET', `/v1/agents/${encodeURIComponent(agentId)}/files${qs ? `?${qs}` : ''}`);
  }

  fileUrl(agentId: string, path: string, download = false): string {
    const params = new URLSearchParams();
    params.set('path', path);
    if (download) params.set('download', '1');
    return `${this.baseUrl}/v1/agents/${encodeURIComponent(agentId)}/files/content?${params.toString()}`;
  }

  readFileText(agentId: string, path: string): Promise<string> {
    const url = this.fileUrl(agentId, path);
    return this.requestText(url);
  }

  private async requestText(url: string, timeoutMs = DEFAULT_TIMEOUT): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { headers: { authorization: `Bearer ${this.token}` } });
      if (!res.ok) throw await parseError(res);
      return await res.text();
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiError('Request timed out', 0, 'timeout', true);
      }
      throw new ApiError(`Cannot reach the host (${err instanceof Error ? err.message : String(err)})`, 0, 'network', true);
    } finally {
      clearTimeout(timeout);
    }
  }

  writeFileText(agentId: string, path: string, content: string): Promise<{
    file: { path: string; name: string; size: number; mtime: number };
  }> {
    return this.request('PUT', `/v1/agents/${encodeURIComponent(agentId)}/files/content`, {
      body: { path, content },
    });
  }

  deleteFile(agentId: string, path: string): Promise<{ ok: true }> {
    return this.request(
      'DELETE',
      `/v1/agents/${encodeURIComponent(agentId)}/files?path=${encodeURIComponent(path)}`,
    );
  }

  async uploadFile(agentId: string, file: PickedFile, dirPath = 'uploads'): Promise<FileRef> {
    if (file.size != null && file.size > MAX_UPLOAD_BYTES) {
      throw new ApiError('File is too large', 413, 'too_large');
    }
    const form = new FormData();
    if (dirPath) form.append('path', dirPath);
    const name = file.name || 'file';
    // Expo SDK 58's fetch builds multipart bodies itself and rejects React Native's
    // `{ uri, name, type }` file parts, but accepts blob-like values with `bytes()`.
    const source = new ExpoFile(file.uri);
    form.append('file', {
      name,
      type: file.mimeType || 'application/octet-stream',
      bytes: () => source.bytes(),
    } as any);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT);
    try {
      const res = await fetch(`${this.baseUrl}/v1/agents/${encodeURIComponent(agentId)}/files/upload`, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.token}` },
        body: form,
        signal: controller.signal,
      });
      if (!res.ok) throw await parseError(res);
      const data = (await res.json()) as { file: FileRef };
      return data.file;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiError('Upload timed out', 0, 'timeout', true);
      }
      throw new ApiError(
        `Cannot upload file (${err instanceof Error ? err.message : String(err)})`,
        0,
        'network',
        true,
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}

/** Converts an API error into a localized message key + detail for the UI. */
export function describeApiError(err: unknown): { key: string; detail: string } {
  if (err instanceof ApiError) {
    if (err.isNetworkError) return { key: 'errNetwork', detail: err.message };
    if (err.status === 401) return { key: 'errUnauthorized', detail: err.message };
    if (err.status === 404) return { key: 'errNotFound', detail: err.message };
    if (err.status === 409) return { key: 'errConflict', detail: err.message };
    if (err.status === 413) return { key: 'errTooLarge', detail: err.message };
    if (err.status === 400) return { key: 'errInvalid', detail: err.message };
    if (err.code === 'timeout') return { key: 'errTimeout', detail: err.message };
    if (err.status >= 500) return { key: 'errServer', detail: err.message };
    return { key: 'errUnknown', detail: err.message };
  }
  return { key: 'errUnknown', detail: err instanceof Error ? err.message : String(err) };
}
