import { randomBytes } from 'node:crypto';
import { statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import type { Server, ServerWebSocket } from 'bun';
import {
  API_VERSION,
  APPROVAL_MODES,
  DEFAULT_AGENT_COLOR,
  DEFAULT_AGENT_EMOJI,
  EFFORT_VALUES,
  HOST_VERSION,
  MAX_INSTRUCTIONS_LENGTH,
  MAX_UPLOAD_BYTES,
  MESSAGE_PINS_LIMIT,
  MESSAGE_SEARCH_DEFAULT_LIMIT,
  MESSAGE_SEARCH_LIMIT_MAX,
  MESSAGE_SEARCH_QUERY_MAX,
  MODE_VALUES,
  normalizeSearchQuery,
  type Agent,
  type AgentStatus,
  type ApprovalDecision,
  type ApprovalStatus,
  type HostEvent,
  type PairingPayload,
  type ProviderStatus,
} from '@openbot-mobile/contracts';
import { AcpError } from './acp/client';
import { OpencodeProvider } from './acp/opencode';
import { AuthThrottle, extractToken, safeEqual } from './auth';
import { loadOrCreateConfig, resolvePaths, ensureDirs, type HostConfig, type HostPaths } from './config';
import { openDatabase } from './db';
import { EventBus } from './events';
import {
  FileError,
  deleteWorkspacePath,
  ensureWorkspaceDir,
  listDirectory,
  readWorkspaceFile,
  saveUpload,
  writeWorkspaceTextFile,
} from './files';
import { Logger } from './logger';
import { EngineError, HostEngine } from './runtime';
import { Store } from './store';

/* -------------------------------------------------------------------------- */
/*  HTTP helpers                                                               */
/* -------------------------------------------------------------------------- */

class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'Authorization,Content-Type,X-File-Name',
  'access-control-max-age': '600',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

function errorResponse(status: number, code: string, message: string, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

async function readJsonBody(req: Request): Promise<any> {
  const text = await req.text();
  if (!text.trim()) return {};
  if (text.length > 2_000_000) throw new HttpError(413, 'too_large', 'Request body is too large');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON');
  }
}

function isObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function has(obj: Record<string, any>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/* ------------------------------ validation -------------------------------- */

function bad(message: string, code = 'invalid_body'): HttpError {
  return new HttpError(400, code, message);
}

function validateName(value: unknown): string {
  if (typeof value !== 'string') throw bad('name must be a string');
  const name = value.trim();
  if (!name) throw bad('name is required');
  if (name.length > 80) throw bad('name must be at most 80 characters');
  return name;
}

function validateEmoji(value: unknown): string {
  if (value === null || value === undefined) return DEFAULT_AGENT_EMOJI;
  if (typeof value !== 'string') throw bad('emoji must be a string');
  const trimmed = value.trim();
  if (!trimmed) return DEFAULT_AGENT_EMOJI;
  if (trimmed.length > 16) throw bad('emoji is too long');
  return trimmed;
}

function validateColor(value: unknown): string {
  if (value === null || value === undefined) return DEFAULT_AGENT_COLOR;
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    throw bad('color must be a hex color like #6D5DF6');
  }
  return value.trim();
}

function validateText(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string') throw bad(`${field} must be a string`);
  if (value.length > max) throw bad(`${field} must be at most ${max} characters`);
  return value;
}

function validateNullableShortString(value: unknown, field: string, max: number): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw bad(`${field} must be a string or null`);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) throw bad(`${field} is too long`);
  return trimmed;
}

function validateNullableEnum<T extends string>(value: unknown, field: string, allowed: readonly T[]): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw bad(`${field} must be a string or null`);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!(allowed as readonly string[]).includes(trimmed)) {
    throw bad(`${field} must be one of: ${allowed.join(', ')}`);
  }
  return trimmed as T;
}

function validateEnum<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw bad(`${field} must be one of: ${allowed.join(', ')}`);
  }
  return value as T;
}

function validateBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw bad(`${field} must be a boolean`);
  return value;
}

function validateProvider(value: unknown): string {
  if (value === null || value === undefined) return 'opencode';
  if (value !== 'opencode') throw bad('Only the opencode provider is supported in this version', 'unsupported_provider');
  return 'opencode';
}

function validateWorkspaceName(value: unknown): string {
  if (typeof value !== 'string') throw bad('workspaceName must be a string');
  const name = value.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(name)) {
    throw bad('workspaceName may only contain letters, numbers, dot, dash and underscore (max 48 chars)');
  }
  return name;
}

/* -------------------------------------------------------------------------- */
/*  Routes                                                                     */
/* -------------------------------------------------------------------------- */

interface RouteContext {
  req: Request;
  url: URL;
  params: Record<string, string>;
  server: Server<WsData>;
  ip: string;
}

interface Route {
  method: string;
  parts: string[];
  handler: (ctx: RouteContext) => Promise<Response> | Response;
}

interface WsData {
  id: string;
}

export interface HostOptions {
  paths?: { dataDir?: string; workspacesRoot?: string; logFile?: string };
  config?: Partial<HostConfig>;
  /** Runtime port override; use 0 for a random free port (tests). */
  port?: number;
  hostname?: string;
  logger?: Logger;
  maxUploadBytes?: number;
  maxConcurrentTurns?: number;
  idleTimeoutMs?: number;
  providerCommand?: string;
}

export interface Host {
  server: Server<WsData>;
  config: HostConfig;
  paths: HostPaths;
  store: Store;
  events: EventBus;
  engine: HostEngine;
  provider: OpencodeProvider;
  logger: Logger;
  port: number;
  url: string;
  maxUploadBytes: number;
  pairing: PairingPayload;
  stop(): Promise<void>;
}

export function createHost(options: HostOptions = {}): Host {
  const paths = resolvePaths(options.paths ?? {});
  ensureDirs(paths);
  const configOverrides: Partial<HostConfig> = { ...(options.config ?? {}) };
  if (options.port !== undefined && options.port > 0) configOverrides.port = options.port;
  const config = loadOrCreateConfig(paths, configOverrides);
  const logger = options.logger ?? new Logger();
  logger.addSecret(config.token);

  const db = openDatabase(paths.dbFile);
  const store = new Store(db);
  const events = new EventBus(store, logger);
  const provider = new OpencodeProvider({ command: options.providerCommand, logger });
  const engine = new HostEngine({
    store,
    events,
    provider,
    logger,
    workspacesRoot: paths.workspacesRoot,
    maxConcurrentTurns: options.maxConcurrentTurns,
    idleTimeoutMs: options.idleTimeoutMs,
  });
  const maxUploadBytes = options.maxUploadBytes ?? MAX_UPLOAD_BYTES;
  const throttle = new AuthThrottle();
  const wsClients = new Set<ServerWebSocket<WsData>>();

  events.subscribe((event: HostEvent) => {
    if (wsClients.size === 0) return;
    const payload = JSON.stringify(event);
    for (const ws of wsClients) {
      try {
        ws.send(payload);
      } catch {
        /* client is closing */
      }
    }
  });

  /* ------------------------------ helpers --------------------------------- */

  const findAgent = (id: string): Agent => {
    const agent = store.getAgent(id);
    if (!agent) throw new HttpError(404, 'not_found', 'Agent not found');
    return agent;
  };

  const pinnedSnapshot = (agentId: string) => ({
    agentId,
    pins: store.listPinnedMessages(agentId),
  });

  const createRouteHandlers = () => {
    const routes: Route[] = [];
    const add = (method: string, pattern: string, handler: Route['handler']) => {
      routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });
    };

    /* ------------------------------- meta -------------------------------- */

    add('GET', '/v1/info', async () => {
      const providerStatus: ProviderStatus = await provider.detect();
      return jsonResponse({
        hostId: config.hostId,
        name: config.name,
        version: HOST_VERSION,
        apiVersion: API_VERSION,
        provider: providerStatus,
        limits: { maxUploadBytes, maxConcurrentTurns: engine.maxConcurrentTurns },
      });
    });

    add('GET', '/v1/events', ({ url }) => {
      const sinceRaw = url.searchParams.get('since') ?? '0';
      const since = Number(sinceRaw);
      if (!Number.isFinite(since) || since < 0) throw bad('since must be a non-negative number');
      const limitRaw = Number(url.searchParams.get('limit') ?? 200);
      const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 1000) : 200;
      return jsonResponse({ events: store.listEventsSince(Math.floor(since), limit), lastSeq: store.lastEventSeq() });
    });

    /* ------------------------------- agents ------------------------------ */

    add('GET', '/v1/agents', ({ url }) => {
      const includeArchived = url.searchParams.get('includeArchived') === '1';
      return jsonResponse({ agents: store.listAgents(includeArchived) });
    });

    add('POST', '/v1/agents', async ({ req }) => {
      const body = await readJsonBody(req);
      if (!isObject(body)) throw bad('Request body must be a JSON object');
      const name = validateName(body.name);
      const emoji = validateEmoji(body.emoji);
      const color = validateColor(body.color);
      const description = body.description === undefined ? '' : validateText(body.description, 'description', 500).trim();
      const instructions =
        body.instructions === undefined ? '' : validateText(body.instructions, 'instructions', MAX_INSTRUCTIONS_LENGTH);
      const providerId = validateProvider(body.provider);
      const model = validateNullableShortString(body.model, 'model', 200);
      const effort = validateNullableEnum(body.effort, 'effort', EFFORT_VALUES);
      const mode = validateNullableEnum(body.mode, 'mode', MODE_VALUES);
      const approvalMode =
        body.approvalMode === undefined ? 'ask' : validateEnum(body.approvalMode, 'approvalMode', APPROVAL_MODES);
      const pinned = body.pinned === undefined ? false : validateBoolean(body.pinned, 'pinned');
      const id = `ag_${randomBytes(6).toString('hex')}`;
      const workspaceName =
        body.workspaceName === undefined || body.workspaceName === null || body.workspaceName === ''
          ? id
          : validateWorkspaceName(body.workspaceName);
      const root = resolve(paths.workspacesRoot);
      const workspace = resolve(root, workspaceName);
      if (!workspace.startsWith(root + sep)) {
        throw bad('Invalid workspaceName', 'invalid_workspace');
      }
      const existing = store.findAgentByWorkspace(workspace);
      if (existing) {
        throw new HttpError(409, 'workspace_taken', `Workspace "${workspaceName}" is already used by another agent`);
      }
      ensureWorkspaceDir(workspace);
      const agent = store.createAgent({
        id,
        name,
        emoji,
        color,
        description,
        instructions,
        provider: providerId,
        model,
        effort,
        mode,
        approvalMode,
        workspace,
        pinned,
      });
      try {
        provider.prepareWorkspace(agent);
      } catch (err) {
        store.deleteAgent(agent.id);
        throw err;
      }
      events.emit('agent.created', { agent }, agent.id);
      return jsonResponse({ agent }, 201);
    });

    add('GET', '/v1/agents/:id', ({ params }) => {
      return jsonResponse({ agent: findAgent(params.id!) });
    });

    add('PATCH', '/v1/agents/:id', async ({ req, params }) => {
      const existing = findAgent(params.id!);
      const body = await readJsonBody(req);
      if (!isObject(body)) throw bad('Request body must be a JSON object');
      if (has(body, 'workspaceName')) throw bad('workspaceName cannot be changed', 'workspace_cannot_be_changed');
      if (has(body, 'provider') && body.provider !== existing.provider) {
        throw bad('Only the opencode provider is supported in this version', 'unsupported_provider');
      }
      const patch: Parameters<Store['updateAgent']>[1] = {};
      if (has(body, 'name')) patch.name = validateName(body.name);
      if (has(body, 'emoji')) patch.emoji = validateEmoji(body.emoji);
      if (has(body, 'color')) patch.color = validateColor(body.color);
      if (has(body, 'description')) patch.description = validateText(body.description, 'description', 500).trim();
      if (has(body, 'instructions')) {
        patch.instructions = validateText(body.instructions, 'instructions', MAX_INSTRUCTIONS_LENGTH);
      }
      if (has(body, 'model')) patch.model = validateNullableShortString(body.model, 'model', 200);
      if (has(body, 'effort')) patch.effort = validateNullableEnum(body.effort, 'effort', EFFORT_VALUES);
      if (has(body, 'mode')) patch.mode = validateNullableEnum(body.mode, 'mode', MODE_VALUES);
      if (has(body, 'approvalMode')) patch.approvalMode = validateEnum(body.approvalMode, 'approvalMode', APPROVAL_MODES);
      if (has(body, 'pinned')) patch.pinned = validateBoolean(body.pinned, 'pinned');
      if (has(body, 'archived')) patch.archived = validateBoolean(body.archived, 'archived');
      const updated = store.updateAgent(existing.id, patch);
      if (!updated) throw new HttpError(404, 'not_found', 'Agent not found');
      events.emit('agent.updated', { agent: updated }, updated.id);
      const approvalModeChanged =
        patch.approvalMode !== undefined && patch.approvalMode !== existing.approvalMode;
      const configChanged =
        (patch.model !== undefined && patch.model !== existing.model) ||
        (patch.effort !== undefined && patch.effort !== existing.effort) ||
        (patch.mode !== undefined && patch.mode !== existing.mode);
      await engine.handleAgentUpdated(updated, { approvalModeChanged, configChanged });
      return jsonResponse({ agent: updated });
    });

    add('DELETE', '/v1/agents/:id', ({ params, url }) => {
      const deleteFiles = url.searchParams.get('deleteFiles') === '1' || url.searchParams.get('deleteFiles') === 'true';
      engine.deleteAgent(params.id!, { deleteFiles });
      return jsonResponse({ ok: true });
    });

    /* ------------------------------ messages ----------------------------- */

    add('GET', '/v1/agents/:id/messages', ({ params, url }) => {
      const agent = findAgent(params.id!);
      const limitRaw = Number(url.searchParams.get('limit') ?? 50);
      const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 200) : 50;
      let beforeRowId: number | undefined;
      const before = url.searchParams.get('before');
      if (before) {
        const parsed = Number(before);
        if (!Number.isFinite(parsed) || parsed <= 0) throw bad('Invalid cursor');
        beforeRowId = Math.floor(parsed);
      }
      const result = store.listMessages(agent.id, { limit, beforeRowId });
      return jsonResponse(result);
    });

    add('GET', '/v1/agents/:id/messages/search', ({ params, url }) => {
      const agent = findAgent(params.id!);
      const rawQuery = url.searchParams.get('q') ?? '';
      const trimmed = rawQuery.trim();
      if (!trimmed) throw bad('q is required');
      if (trimmed.length > MESSAGE_SEARCH_QUERY_MAX) {
        throw bad(`q must be at most ${MESSAGE_SEARCH_QUERY_MAX} characters`);
      }
      if (!normalizeSearchQuery(rawQuery)) throw bad('q is required');
      const limitRaw = Number(url.searchParams.get('limit') ?? MESSAGE_SEARCH_DEFAULT_LIMIT);
      const limit = Number.isFinite(limitRaw)
        ? Math.min(Math.max(Math.floor(limitRaw), 1), MESSAGE_SEARCH_LIMIT_MAX)
        : MESSAGE_SEARCH_DEFAULT_LIMIT;
      let beforeRowId: number | undefined;
      const before = url.searchParams.get('before');
      if (before) {
        const parsed = Number(before);
        if (!Number.isFinite(parsed) || parsed <= 0) throw bad('Invalid cursor');
        beforeRowId = Math.floor(parsed);
      }
      const result = store.searchMessages(agent.id, rawQuery, { limit, beforeRowId });
      return jsonResponse({ agentId: agent.id, ...result });
    });

    add('POST', '/v1/agents/:id/messages', async ({ req, params }) => {
      const agent = findAgent(params.id!);
      const body = await readJsonBody(req);
      if (!isObject(body)) throw bad('Request body must be a JSON object');
      const result = engine.sendMessage(agent.id, body as any);
      return jsonResponse(result, result.duplicate ? 200 : 202);
    });

    add('POST', '/v1/agents/:id/messages/:mid/retry', ({ params }) => {
      findAgent(params.id!);
      const result = engine.retryMessage(params.id!, params.mid!);
      return jsonResponse(result, 202);
    });

    add('POST', '/v1/agents/:id/stop', async ({ req, params }) => {
      const agent = findAgent(params.id!);
      const body = await readJsonBody(req);
      if (!isObject(body)) throw bad('Request body must be a JSON object');
      const clearQueue = body.clearQueue === true;
      const result = engine.stop(agent.id, { clearQueue });
      return jsonResponse(result);
    });

    add('GET', '/v1/agents/:id/pins', ({ params }) => {
      const agent = findAgent(params.id!);
      return jsonResponse(pinnedSnapshot(agent.id));
    });

    add('POST', '/v1/agents/:id/pins', async ({ req, params }) => {
      const agent = findAgent(params.id!);
      const body = await readJsonBody(req);
      if (!isObject(body)) throw bad('Request body must be a JSON object');
      if (typeof body.messageId !== 'string' || !body.messageId.trim()) throw bad('messageId is required');
      const messageId = body.messageId.trim();
      const pinned = validateBoolean(body.pinned, 'pinned');
      const outcome = store.setMessagePinned(agent.id, messageId, pinned);
      if (outcome === 'not_found') throw new HttpError(404, 'not_found', 'Message not found');
      if (outcome === 'limit') {
        throw new HttpError(409, 'limit', `Pinned messages limit reached (${MESSAGE_PINS_LIMIT})`);
      }
      const snapshot = pinnedSnapshot(agent.id);
      if (outcome === 'changed') events.emit('message-pins-changed', snapshot, agent.id);
      return jsonResponse(snapshot);
    });

    add('GET', '/v1/agents/:id/queue', ({ params }) => {
      const agent = findAgent(params.id!);
      return jsonResponse({ items: store.listQueue(agent.id, ['queued']) });
    });

    add('DELETE', '/v1/queue/:id', ({ params }) => {
      const item = store.getQueueItem(params.id!);
      if (!item) throw new HttpError(404, 'not_found', 'Queue item not found');
      engine.cancelQueueItem(item.agentId, item.id);
      return jsonResponse({ ok: true });
    });

    /* ------------------------------ approvals ---------------------------- */

    add('GET', '/v1/approvals', ({ url }) => {
      const agentId = url.searchParams.get('agentId') ?? undefined;
      if (agentId) findAgent(agentId);
      const statusRaw = url.searchParams.get('status') ?? 'pending';
      let status: ApprovalStatus | undefined;
      if (statusRaw !== 'all') {
        if (statusRaw !== 'pending' && statusRaw !== 'resolved' && statusRaw !== 'cancelled') {
          throw bad('status must be pending, resolved, cancelled or all');
        }
        status = statusRaw;
      }
      return jsonResponse({ approvals: store.listApprovals({ agentId, status, limit: 200 }) });
    });

    add('POST', '/v1/approvals/:id', async ({ req, params }) => {
      const body = await readJsonBody(req);
      if (!isObject(body)) throw bad('Request body must be a JSON object');
      const decision = validateEnum<ApprovalDecision>(body.decision, 'decision', ['allow_once', 'allow_always', 'deny']);
      const approval = engine.resolveApproval(params.id!, decision);
      return jsonResponse({ approval });
    });

    /* ------------------------------ provider ----------------------------- */

    add('GET', '/v1/providers/opencode/models', async ({ url }) => {
      const force = url.searchParams.get('refresh') === '1';
      const result = await provider.probeModels(paths.tmpDir, force);
      return jsonResponse(result);
    });

    /* -------------------------------- files ------------------------------ */

    add('GET', '/v1/agents/:id/files', ({ params, url }) => {
      const agent = findAgent(params.id!);
      ensureWorkspaceDir(agent.workspace);
      const rel = url.searchParams.get('path') ?? '';
      const result = listDirectory(agent.workspace, rel);
      return jsonResponse(result);
    });

    add('DELETE', '/v1/agents/:id/files', ({ params, url }) => {
      const agent = findAgent(params.id!);
      const rel = url.searchParams.get('path');
      if (!rel) throw bad('path query parameter is required');
      deleteWorkspacePath(agent.workspace, rel);
      return jsonResponse({ ok: true });
    });

    add('GET', '/v1/agents/:id/files/content', ({ params, url }) => {
      const agent = findAgent(params.id!);
      const rel = url.searchParams.get('path');
      if (!rel) throw bad('path query parameter is required');
      const file = readWorkspaceFile(agent.workspace, rel);
      const disposition = url.searchParams.get('download') === '1' ? 'attachment' : 'inline';
      const headers: Record<string, string> = {
        'content-type': file.mime,
        'content-length': String(file.bytes.byteLength),
        'content-disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        ...CORS_HEADERS,
      };
      return new Response(Buffer.from(file.bytes), { status: 200, headers });
    });

    add('PUT', '/v1/agents/:id/files/content', async ({ req, params }) => {
      const agent = findAgent(params.id!);
      const body = await readJsonBody(req);
      if (!isObject(body)) throw bad('Request body must be a JSON object');
      if (typeof body.path !== 'string' || !body.path.trim()) throw bad('path is required');
      if (typeof body.content !== 'string') throw bad('content must be a string');
      const result = writeWorkspaceTextFile(agent.workspace, body.path, body.content);
      return jsonResponse(result);
    });

    add('POST', '/v1/agents/:id/files/upload', async ({ req, params, url }) => {
      const agent = findAgent(params.id!);
      ensureWorkspaceDir(agent.workspace);
      const contentLength = Number(req.headers.get('content-length') ?? '0');
      if (Number.isFinite(contentLength) && contentLength > maxUploadBytes + 128 * 1024) {
        throw new HttpError(413, 'too_large', `File exceeds the ${maxUploadBytes} byte limit`);
      }
      const contentType = req.headers.get('content-type') ?? '';
      let dirPath = url.searchParams.get('path') ?? '';
      let fileName = url.searchParams.get('name') ?? req.headers.get('x-file-name') ?? 'file';
      let mime: string | undefined;
      let bytes: Uint8Array;

      if (contentType.toLowerCase().includes('multipart/form-data')) {
        const form = await req.formData().catch(() => null);
        if (!form) throw bad('Invalid multipart form data');
        const file = form.get('file');
        if (!file || typeof file === 'string') throw bad('Multipart field "file" is required');
        const blob = file as unknown as {
          name?: string;
          type?: string;
          arrayBuffer(): Promise<ArrayBuffer>;
        };
        const formPath = form.get('path');
        if (typeof formPath === 'string' && formPath.trim()) dirPath = formPath;
        if (typeof blob.name === 'string' && blob.name) fileName = blob.name;
        mime = blob.type || undefined;
        bytes = new Uint8Array(await blob.arrayBuffer());
      } else {
        bytes = new Uint8Array(await req.arrayBuffer());
        mime = contentType && !contentType.includes('application/octet-stream') ? contentType.split(';')[0] : undefined;
      }
      if (bytes.byteLength > maxUploadBytes) {
        throw new HttpError(413, 'too_large', `File exceeds the ${maxUploadBytes} byte limit`);
      }
      const file = saveUpload(agent.workspace, dirPath, fileName, bytes, mime);
      return jsonResponse({ file }, 201);
    });

    return routes;
  };

  const routes = createRouteHandlers();

  function matchRoute(method: string, pathname: string): { route: Route; params: Record<string, string> } | null {
    const segments = pathname.split('/').filter(Boolean).map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        throw bad('Malformed URL encoding');
      }
    });
    let pathMatched = false;
    for (const route of routes) {
      if (route.parts.length !== segments.length) continue;
      const params: Record<string, string> = {};
      let matched = true;
      for (let i = 0; i < route.parts.length; i += 1) {
        const part = route.parts[i]!;
        if (part.startsWith(':')) {
          params[part.slice(1)] = segments[i]!;
        } else if (part !== segments[i]) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;
      pathMatched = true;
      if (route.method === method) return { route, params };
    }
    if (pathMatched) throw new HttpError(405, 'method_not_allowed', 'Method not allowed');
    return null;
  }

  async function handleFetch(req: Request, server: Server<WsData>): Promise<Response | undefined> {
    const url = new URL(req.url);
    const ip = (() => {
      try {
        return server.requestIP(req)?.address ?? 'local';
      } catch {
        return 'local';
      }
    })();

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // Public health endpoint (used for reachability checks and diagnostics).
    if (req.method === 'GET' && url.pathname === '/v1/health') {
      return jsonResponse({
        ok: true,
        name: config.name,
        version: HOST_VERSION,
        apiVersion: API_VERSION,
        time: new Date().toISOString(),
      });
    }

    // WebSocket upgrade (token may be passed as ?token= because RN WebSocket headers vary by runtime).
    if (url.pathname === '/v1/ws') {
      if (req.method !== 'GET') return errorResponse(405, 'method_not_allowed', 'Method not allowed');
      const wait = throttle.check(ip);
      if (wait > 0) {
        return errorResponse(429, 'rate_limited', 'Too many failed authentication attempts', { 'retry-after': String(wait) });
      }
      const token = extractToken(req, url, true);
      if (!token || !safeEqual(token, config.token)) {
        throttle.recordFailure(ip);
        return errorResponse(401, 'unauthorized', 'Invalid or missing token');
      }
      throttle.recordSuccess(ip);
      const upgraded = server.upgrade(req, { data: { id: `ws_${randomBytes(4).toString('hex')}` } });
      if (upgraded) return undefined;
      return errorResponse(426, 'upgrade_required', 'WebSocket upgrade required');
    }

    // Everything else requires the bearer token.
    const wait = throttle.check(ip);
    if (wait > 0) {
      return errorResponse(429, 'rate_limited', 'Too many failed authentication attempts', { 'retry-after': String(wait) });
    }
    const token = extractToken(req, url, false);
    if (!token || !safeEqual(token, config.token)) {
      throttle.recordFailure(ip);
      return errorResponse(401, 'unauthorized', 'Invalid or missing token');
    }
    throttle.recordSuccess(ip);

    const startedAt = Date.now();
    let response: Response;
    try {
      const matched = matchRoute(req.method, url.pathname);
      if (!matched) {
        response = errorResponse(404, 'not_found', 'Not found');
      } else {
        const ctx: RouteContext = { req, url, params: matched.params, server, ip };
        response = await matched.route.handler(ctx);
      }
    } catch (err) {
      if (err instanceof HttpError) {
        response = errorResponse(err.status, err.code, err.message);
      } else if (err instanceof EngineError) {
        response = errorResponse(err.status, err.code, err.message);
      } else if (err instanceof FileError) {
        response = errorResponse(err.status, err.code, err.message);
      } else if (err instanceof AcpError) {
        response = errorResponse(502, err.code === 'timeout' ? 'timeout' : 'agent_error', err.message);
      } else {
        logger.error(`Unhandled error on ${req.method} ${url.pathname}`, err);
        response = errorResponse(500, 'internal_error', 'Internal server error');
      }
    }
    logger.debug(`${req.method} ${url.pathname} -> ${response.status} (${Date.now() - startedAt}ms)`);
    return response;
  }

  const server: Server<WsData> = Bun.serve<WsData>({
    hostname: options.hostname ?? config.host,
    port: options.port ?? config.port,
    fetch: handleFetch as any,
    websocket: {
      maxPayloadLength: 1024 * 1024,
      idleTimeout: 180,
      open(ws: ServerWebSocket<WsData>) {
        wsClients.add(ws);
        const hello: HostEvent = {
          type: 'hello',
          data: {
            hostId: config.hostId,
            name: config.name,
            version: HOST_VERSION,
            apiVersion: API_VERSION,
            serverTime: new Date().toISOString(),
          },
        };
        try {
          ws.send(JSON.stringify(hello));
        } catch {
          /* ignore */
        }
        // Push current statuses so (re)connecting clients don't keep stale state after a host restart.
        for (const agent of store.listAgents(true)) {
          events.emit('agent.status', engine.getStatusSnapshot(agent.id), agent.id);
        }
      },
      message(ws: ServerWebSocket<WsData>, raw: string | Buffer) {
        try {
          const text = typeof raw === 'string' ? raw : raw.toString('utf8');
          const msg = JSON.parse(text);
          if (msg && msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong' }));
          }
        } catch {
          /* ignore malformed client messages */
        }
      },
      close(ws: ServerWebSocket<WsData>) {
        wsClients.delete(ws);
      },
    },
  });

  const port = server.port ?? options.port ?? config.port;
  const url = `http://${config.host}:${port}`;
  const pairing: PairingPayload = { url, token: config.token, name: config.name };

  // Resume queued work from a previous run now that the server is listening.
  queueMicrotask(() => {
    try {
      engine.resumePending();
    } catch (err) {
      logger.error('failed to resume pending queue', err);
    }
  });

  let stopped = false;

  return {
    server,
    config,
    paths,
    store,
    events,
    engine,
    provider,
    logger,
    port,
    url,
    maxUploadBytes,
    pairing,
    async stop() {
      if (stopped) return;
      stopped = true;
      for (const ws of wsClients) {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      }
      wsClients.clear();
      engine.shutdown();
      try {
        await server.stop(true);
      } catch {
        /* ignore */
      }
      store.close();
    },
  };
}

/** Small helper used by CLI to verify a file is readable (exported for tests). */
export function fileStatSafe(path: string): { size: number } | null {
  try {
    const st = statSync(path);
    return { size: st.size };
  } catch {
    return null;
  }
}

export type { AgentStatus };
