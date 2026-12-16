import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  EFFORT_VALUES,
  HOST_VERSION,
  MODE_VALUES,
  type Agent,
  type ApprovalDecision,
  type ApprovalOption,
  type MessageUsage,
  type ModelOption,
  type ModelsResponse,
  type ProviderStatus,
  type ToolLocation,
} from '@openbot-mobile/contracts';
import type { Logger } from '../logger';
import { AcpClient, AcpError, type AcpExitInfo } from './client';

export interface OpencodeConfigOption {
  id: string;
  name?: string;
  category?: string;
  type?: string;
  currentValue?: string;
  options?: Array<string | { value: string; name?: string; description?: string }>;
}

export interface PermissionToolCall {
  toolCallId?: string;
  name?: string;
  title?: string;
  kind?: string;
  status?: string;
  locations?: ToolLocation[];
  rawInput?: unknown;
  [key: string]: unknown;
}

export interface PermissionRequestParams {
  sessionId: string;
  toolCall: PermissionToolCall;
  options: ApprovalOption[];
}

export interface SessionHandlers {
  onUpdate: (update: any) => void;
  onPermission: (params: PermissionRequestParams) => Promise<{ optionId: string | null }>;
  onExit?: (info: AcpExitInfo) => void;
}

export interface PromptResult {
  stopReason: string;
  usage?: MessageUsage;
}

const ASK_PERMISSIONS = [
  { action: 'shell', resource: '*', effect: 'ask' },
  { action: 'edit', resource: '*', effect: 'ask' },
  { action: 'webfetch', resource: '*', effect: 'ask' },
  { action: 'websearch', resource: '*', effect: 'ask' },
];

function promptTimeoutMs(): number {
  const raw = Number(process.env.OPENBOT_PROMPT_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 1000 ? raw : 30 * 60 * 1000;
}

export function pickOptionId(options: ApprovalOption[], decision: ApprovalDecision | 'cancel'): string | null {
  if (decision === 'cancel') return null;
  const kinds =
    decision === 'allow_once'
      ? ['allow_once', 'allow_always']
      : decision === 'allow_always'
        ? ['allow_always', 'allow_once']
        : ['reject_once', 'reject_always'];
  for (const kind of kinds) {
    const match = options.find((o) => o.kind === kind);
    if (match?.optionId) return match.optionId;
  }
  if (decision === 'deny') {
    const fallback = options.find((o) => o.kind.startsWith('reject'));
    if (fallback?.optionId) return fallback.optionId;
    return null;
  }
  const fallback = options.find((o) => o.kind.startsWith('allow'));
  return fallback?.optionId ?? null;
}

/* -------------------------------------------------------------------------- */
/*  OpencodeSession                                                            */
/* -------------------------------------------------------------------------- */

export class OpencodeSession {
  private initialized = false;
  private activeTurn = false;
  private disposed = false;
  private lastNotificationAt = 0;
  private configOptions: OpencodeConfigOption[] = [];
  agentInfo: { name?: string; version?: string } | null = null;
  /** True when a fresh provider session was created (previous session id is stale). */
  reset = false;

  private constructor(
    private readonly client: AcpClient,
    public sessionId: string | null,
    private readonly cwd: string,
    private readonly handlers: SessionHandlers,
    private readonly logger: Logger,
  ) {}

  static async open(options: {
    command: string;
    existingSessionId?: string | null;
    agent: Agent;
    handlers: SessionHandlers;
    logger: Logger;
  }): Promise<OpencodeSession> {
    const { command, existingSessionId, agent, handlers, logger } = options;
    let session!: OpencodeSession;
    const client = new AcpClient({
      command,
      args: ['acp'],
      cwd: agent.workspace,
      logger: logger.child('acp'),
      onRequest: (method, params) => session.handleRequest(method, params),
      onNotification: (method, params) => session.handleNotification(method, params),
      onExit: (info) => {
        session.disposed = true;
        try {
          handlers.onExit?.(info);
        } catch {
          /* ignore */
        }
      },
    });
    session = new OpencodeSession(client, null, agent.workspace, handlers, logger.child('session'));
    client.start();
    try {
      await session.initialize(agent, existingSessionId);
      return session;
    } catch (err) {
      session.dispose();
      throw err;
    }
  }

  get isAlive(): boolean {
    return !this.disposed && this.client.isAlive;
  }

  get isInitialized(): boolean {
    return this.initialized;
  }

  get currentConfigOptions(): OpencodeConfigOption[] {
    return this.configOptions;
  }

  private async initialize(agent: Agent, existingSessionId?: string | null): Promise<void> {
    const init = await this.client.request(
      'initialize',
      {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'openbot-mobile-host', version: HOST_VERSION },
      },
      { timeoutMs: 20_000 },
    );
    this.agentInfo = init?.agentInfo ?? null;

    let loaded = false;
    if (existingSessionId) {
      try {
        const res = await this.client.request(
          'session/load',
          { sessionId: existingSessionId, cwd: this.cwd, mcpServers: [] },
          { timeoutMs: 60_000 },
        );
        this.sessionId = existingSessionId;
        this.configOptions = Array.isArray(res?.configOptions) ? (res.configOptions as OpencodeConfigOption[]) : [];
        this.reset = false;
        loaded = true;
        await this.waitQuiet(140, 1500);
      } catch (err) {
        this.logger.warn('session/load failed; starting a new session', err instanceof Error ? err.message : String(err));
      }
    }
    if (!loaded) {
      const res = await this.client.request('session/new', { cwd: this.cwd, mcpServers: [] }, { timeoutMs: 60_000 });
      const sid = res?.sessionId;
      if (typeof sid !== 'string' || !sid) {
        throw new AcpError('session/new did not return a sessionId', 'protocol_error');
      }
      this.sessionId = sid;
      this.configOptions = Array.isArray(res?.configOptions) ? (res.configOptions as OpencodeConfigOption[]) : [];
      this.reset = true;
      await this.waitQuiet(25, 250);
    }
    this.initialized = true;
    await this.applyAgentConfig(agent);
  }

  private async waitQuiet(quietMs: number, maxMs: number): Promise<void> {
    const started = Date.now();
    while (Date.now() - started < maxMs) {
      const sinceLast = Date.now() - this.lastNotificationAt;
      if (this.lastNotificationAt === 0 || sinceLast >= quietMs) return;
      await Bun.sleep(30);
    }
  }

  private async applyAgentConfig(agent: Agent): Promise<void> {
    const desired: Array<[string, string | null]> = [
      ['model', agent.model],
      ['effort', agent.effort],
      ['mode', agent.mode],
    ];
    for (const [configId, value] of desired) {
      if (!value) continue;
      const current = this.configOptions.find((c) => c.id === configId)?.currentValue;
      if (current === value) continue;
      try {
        await this.setConfigOption(configId, value);
      } catch (err) {
        this.logger.warn(
          `Could not apply ${configId}=${value}`,
          err instanceof Error ? err.message : String(err),
        );
      }
    }
  }

  async setConfigOption(configId: string, value: string): Promise<void> {
    if (!this.initialized && !this.sessionId) throw new AcpError('Session is not ready', 'not_ready');
    const res = await this.client.request(
      'session/set_config_option',
      { sessionId: this.sessionId, configId, value },
      { timeoutMs: 15_000 },
    );
    if (Array.isArray(res?.configOptions)) {
      this.configOptions = res.configOptions as OpencodeConfigOption[];
    }
  }

  async prompt(text: string): Promise<PromptResult> {
    if (!this.initialized || this.disposed || !this.sessionId) {
      throw new AcpError('Session is not ready', 'not_ready');
    }
    this.activeTurn = true;
    try {
      const res = await this.client.request(
        'session/prompt',
        { sessionId: this.sessionId, prompt: [{ type: 'text', text }] },
        { timeoutMs: promptTimeoutMs() },
      );
      const stopReason = typeof res?.stopReason === 'string' ? res.stopReason : 'end_turn';
      const usage = res?.usage && typeof res.usage === 'object' ? (res.usage as MessageUsage) : undefined;
      return { stopReason, usage };
    } finally {
      this.activeTurn = false;
    }
  }

  /** Sends the ACP `session/cancel` notification (it is not a request). */
  cancel(): void {
    if (this.disposed) return;
    try {
      this.client.notify('session/cancel', { sessionId: this.sessionId });
    } catch (err) {
      this.logger.debug('cancel notify failed', err);
    }
  }

  dispose(): void {
    if (this.disposed) {
      try {
        this.client.kill();
      } catch {
        /* ignore */
      }
      return;
    }
    this.disposed = true;
    this.client.kill();
  }

  private handleNotification(method: string, params: any): void {
    this.lastNotificationAt = Date.now();
    if (this.disposed) return;
    if (method !== 'session/update') return;
    // Notifications received while no turn is active are replays from session/load or irrelevant.
    if (!this.activeTurn) return;
    const update = params?.update;
    if (update && typeof update === 'object') {
      try {
        this.handlers.onUpdate(update);
      } catch (err) {
        this.logger.warn('update handler failed', err);
      }
    }
  }

  private async handleRequest(method: string, params: any): Promise<unknown> {
    if (method === 'session/request_permission') {
      const raw = params ?? {};
      const toolCall: PermissionToolCall = raw.toolCall && typeof raw.toolCall === 'object' ? raw.toolCall : {};
      const options: ApprovalOption[] = Array.isArray(raw.options)
        ? raw.options.filter((o: any) => o && typeof o.optionId === 'string')
        : [];
      let decision: { optionId: string | null } = { optionId: null };
      try {
        decision = await this.handlers.onPermission({
          sessionId: typeof raw.sessionId === 'string' ? raw.sessionId : (this.sessionId ?? ''),
          toolCall,
          options,
        });
      } catch (err) {
        this.logger.warn('permission handler failed', err);
      }
      if (decision.optionId) {
        return { outcome: { outcome: 'selected', optionId: decision.optionId } };
      }
      return { outcome: { outcome: 'cancelled' } };
    }
    if (method.startsWith('fs/') || method.startsWith('terminal/') || method.startsWith('elicitation/')) {
      throw new AcpError(`Client capability not supported: ${method}`, -32601);
    }
    throw new AcpError(`Method not found: ${method}`, -32601);
  }
}

/* -------------------------------------------------------------------------- */
/*  OpencodeProvider                                                           */
/* -------------------------------------------------------------------------- */

export class OpencodeProvider {
  readonly id = 'opencode';
  readonly displayName = 'OpenCode';
  readonly command: string;
  private detection: { at: number; status: ProviderStatus } | null = null;
  private modelsCache: { at: number; result: ModelsResponse } | null = null;
  private readonly logger: Logger;

  constructor(options: { command?: string; logger: Logger }) {
    this.command = options.command || process.env.OPENBOT_OPENCODE_CMD || 'opencode';
    this.logger = options.logger.child('opencode');
  }

  /** Rewrites the host-managed OpenCode project config for this agent (permission policy). */
  prepareWorkspace(agent: Agent): void {
    mkdirSync(agent.workspace, { recursive: true, mode: 0o700 });
    const permissions = agent.approvalMode === 'ask' ? ASK_PERMISSIONS : [];
    const config = {
      $schema: 'https://opencode.ai/config.json',
      permissions,
    };
    writeFileSync(join(agent.workspace, 'opencode.json'), `${JSON.stringify(config, null, 2)}\n`, { encoding: 'utf8' });
  }

  async detect(force = false): Promise<ProviderStatus> {
    if (!force && this.detection && Date.now() - this.detection.at < 60_000) {
      return this.detection.status;
    }
    const resolved = Bun.which(this.command);
    let status: ProviderStatus;
    if (!resolved) {
      status = {
        id: this.id,
        name: this.displayName,
        available: false,
        version: null,
        command: this.command,
        error: `${this.command} CLI not found in PATH`,
      };
    } else {
      try {
        const proc = Bun.spawn([resolved, '--version'], { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          try {
            proc.kill();
          } catch {
            /* ignore */
          }
        }, 8000);
        const [stdout, stderr, code] = await Promise.all([
          new Response(proc.stdout as ReadableStream).text(),
          new Response(proc.stderr as ReadableStream).text(),
          proc.exited,
        ]);
        clearTimeout(timer);
        const clean = `${stdout}\n${stderr}`.replace(/\x1b\[[0-9;]*m/g, '').trim();
        if (code !== 0 || timedOut) {
          status = {
            id: this.id,
            name: this.displayName,
            available: false,
            version: null,
            command: this.command,
            error: timedOut ? 'opencode --version timed out' : clean || `opencode --version exited with code ${code}`,
          };
        } else {
          const match = /(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)/.exec(clean);
          status = {
            id: this.id,
            name: this.displayName,
            available: true,
            version: match ? match[1]! : clean.split('\n')[0]?.slice(0, 40) || null,
            command: this.command,
          };
        }
      } catch (err) {
        status = {
          id: this.id,
          name: this.displayName,
          available: false,
          version: null,
          command: this.command,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
    this.detection = { at: Date.now(), status };
    return status;
  }

  async openSession(options: {
    agent: Agent;
    existingSessionId?: string | null;
    handlers: SessionHandlers;
  }): Promise<OpencodeSession> {
    this.prepareWorkspace(options.agent);
    return OpencodeSession.open({
      command: this.command,
      existingSessionId: options.existingSessionId ?? null,
      agent: options.agent,
      handlers: options.handlers,
      logger: this.logger,
    });
  }

  async probeModels(tmpRoot: string, force = false): Promise<ModelsResponse> {
    const cacheTtl = this.modelsCache?.result.available ? 300_000 : 15_000;
    if (!force && this.modelsCache && Date.now() - this.modelsCache.at < cacheTtl) {
      return this.modelsCache.result;
    }
    const status = await this.detect();
    let result: ModelsResponse;
    if (!status.available) {
      result = {
        provider: this.id,
        available: false,
        error: status.error ?? 'OpenCode CLI is not available',
        models: [],
        efforts: [...EFFORT_VALUES],
        modes: [...MODE_VALUES],
        defaultModel: null,
        defaultEffort: null,
        defaultMode: null,
      };
      this.modelsCache = { at: Date.now(), result };
      return result;
    }
    mkdirSync(tmpRoot, { recursive: true, mode: 0o700 });
    const workDir = mkdtempSync(join(tmpRoot, 'probe-'));
    const client = new AcpClient({
      command: this.command,
      args: ['acp'],
      cwd: workDir,
      logger: this.logger.child('probe'),
    });
    try {
      client.start();
      await client.request(
        'initialize',
        {
          protocolVersion: 1,
          clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
          clientInfo: { name: 'openbot-mobile-host', version: HOST_VERSION },
        },
        { timeoutMs: 20_000 },
      );
      const res = await client.request('session/new', { cwd: workDir, mcpServers: [] }, { timeoutMs: 45_000 });
      const configOptions: OpencodeConfigOption[] = Array.isArray(res?.configOptions) ? res.configOptions : [];
      const findOption = (id: string) => configOptions.find((c) => c.id === id);
      const toValues = (opt: OpencodeConfigOption | undefined): string[] =>
        Array.isArray(opt?.options)
          ? opt!.options!.map((o) => (typeof o === 'string' ? o : o.value)).filter((v): v is string => typeof v === 'string')
          : [];
      const modelOpt = findOption('model');
      const models: ModelOption[] = Array.isArray(modelOpt?.options)
        ? modelOpt!.options!.map((o) =>
            typeof o === 'string' ? { value: o, name: o } : { value: o.value, name: o.name ?? o.value },
          )
        : [];
      const efforts = toValues(findOption('effort'));
      const modes = toValues(findOption('mode'));
      result = {
        provider: this.id,
        available: true,
        models,
        efforts: efforts.length ? efforts : [...EFFORT_VALUES],
        modes: modes.length ? modes : [...MODES_FALLBACK],
        defaultModel: modelOpt?.currentValue ?? null,
        defaultEffort: findOption('effort')?.currentValue ?? null,
        defaultMode: findOption('mode')?.currentValue ?? null,
      };
    } catch (err) {
      result = {
        provider: this.id,
        available: false,
        error: err instanceof Error ? err.message : String(err),
        models: [],
        efforts: [...EFFORT_VALUES],
        modes: [...MODE_VALUES],
        defaultModel: null,
        defaultEffort: null,
        defaultMode: null,
      };
    } finally {
      try {
        client.kill();
      } catch {
        /* ignore */
      }
      try {
        rmSync(workDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
    this.modelsCache = { at: Date.now(), result };
    return result;
  }
}

const MODES_FALLBACK = MODE_VALUES;
