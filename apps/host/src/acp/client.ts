import type { Logger } from '../logger';

export type JsonRpcId = number | string;

export class AcpError extends Error {
  constructor(
    message: string,
    public readonly code: number | string = 'acp_error',
    public readonly data?: unknown,
  ) {
    super(message);
    this.name = 'AcpError';
  }
}

export interface AcpRequestContext {
  method: string;
  params: any;
}

export type AcpRequestHandler = (method: string, params: any) => Promise<unknown> | unknown;
export type AcpNotificationHandler = (method: string, params: any) => void;

export interface AcpExitInfo {
  code: number | null;
  signal: string | null;
  error?: string;
}

export interface AcpClientOptions {
  command: string;
  args?: string[];
  cwd: string;
  env?: Record<string, string | undefined>;
  logger?: Logger;
  onRequest?: AcpRequestHandler;
  onNotification?: AcpNotificationHandler;
  onExit?: (info: AcpExitInfo) => void;
}

interface PendingRequest {
  method: string;
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

/**
 * Minimal ACP (Agent Client Protocol) client: JSON-RPC 2.0 over newline-delimited
 * JSON on the child process stdio.
 */
interface StdioSink {
  write(chunk: string | Uint8Array): unknown;
  flush(): unknown;
  end(): unknown;
}

export class AcpClient {
  private proc: ReturnType<typeof Bun.spawn> | null = null;
  private nextId = 1;
  private readonly pending = new Map<string, PendingRequest>();
  private readonly stderrLines: string[] = [];
  private alive = false;
  private starting = false;
  private exitHandled = false;
  private intentionalKill = false;
  private readonly logger?: Logger;

  onRequest?: AcpRequestHandler;
  onNotification?: AcpNotificationHandler;
  onExit?: (info: AcpExitInfo) => void;

  constructor(private readonly options: AcpClientOptions) {
    this.logger = options.logger;
    this.onRequest = options.onRequest;
    this.onNotification = options.onNotification;
    this.onExit = options.onExit;
  }

  get isAlive(): boolean {
    return this.alive;
  }

  get recentStderr(): string {
    return this.stderrLines.slice(-12).join('\n');
  }

  start(): void {
    if (this.alive || this.starting) return;
    this.starting = true;
    try {
      const env: Record<string, string> = {};
      for (const [key, value] of Object.entries({ ...process.env, ...(this.options.env ?? {}) })) {
        // Never leak host-specific configuration (tokens, ports, data paths) into agent processes.
        if (key.startsWith('OPENBOT_')) continue;
        if (typeof value === 'string') env[key] = value;
      }
      const proc = Bun.spawn([this.options.command, ...(this.options.args ?? [])], {
        cwd: this.options.cwd,
        env,
        stdin: 'pipe',
        stdout: 'pipe',
        stderr: 'pipe',
      });
      this.proc = proc;
      this.alive = true;
      void this.readStdout(proc.stdout as ReadableStream<Uint8Array>);
      void this.readStderr(proc.stderr as ReadableStream<Uint8Array>);
      void proc.exited.then(
        (code) => this.handleExit(code, null),
        (err) => this.handleExit(null, null, err instanceof Error ? err.message : String(err)),
      );
    } catch (err) {
      this.starting = false;
      this.alive = false;
      this.proc = null;
      throw new AcpError(
        `Failed to start ACP agent (${this.options.command}): ${err instanceof Error ? err.message : String(err)}`,
        'spawn_failed',
      );
    }
    this.starting = false;
  }

  async request<T = any>(
    method: string,
    params: unknown,
    options: { timeoutMs?: number } = {},
  ): Promise<T> {
    if (!this.alive || !this.proc) {
      throw new AcpError('ACP connection is closed', 'closed');
    }
    const id = this.nextId++;
    const key = String(id);
    const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    return new Promise<T>((resolve, reject) => {
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              if (this.pending.delete(key)) {
                reject(new AcpError(`ACP request timed out: ${method}`, 'timeout'));
              }
            }, timeoutMs)
          : null;
      this.pending.set(key, { method, resolve, reject, timer });
      const ok = this.writeMessage({ jsonrpc: '2.0', id, method, params: params ?? {} });
      if (!ok) {
        const pending = this.pending.get(key);
        if (pending?.timer) clearTimeout(pending.timer);
        this.pending.delete(key);
        reject(new AcpError('Failed to write to ACP process', 'write_failed'));
      }
    });
  }

  notify(method: string, params: unknown): void {
    if (!this.alive) return;
    this.writeMessage({ jsonrpc: '2.0', method, params: params ?? {} });
  }

  respond(id: JsonRpcId, result: unknown): void {
    if (!this.alive) return;
    this.writeMessage({ jsonrpc: '2.0', id, result: result ?? {} });
  }

  respondError(id: JsonRpcId, code: number, message: string, data?: unknown): void {
    if (!this.alive) return;
    this.writeMessage({ jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } });
  }

  /** Closes the connection and terminates the child process. */
  kill(): void {
    this.intentionalKill = true;
    if (!this.proc) {
      this.alive = false;
      return;
    }
    const proc = this.proc;
    try {
      (proc.stdin as unknown as StdioSink | undefined)?.end();
    } catch {
      /* ignore */
    }
    try {
      if (proc.exitCode === null) proc.kill();
    } catch {
      /* ignore */
    }
    // If the process does not exit promptly, force-kill it.
    const timer = setTimeout(() => {
      try {
        if (proc.exitCode === null) proc.kill(9);
      } catch {
        /* ignore */
      }
    }, 1500);
    try {
      (timer as any).unref?.();
    } catch {
      /* ignore */
    }
    this.handleExit(proc.exitCode ?? null, null);
  }

  private writeMessage(message: unknown): boolean {
    if (!this.proc || !this.alive) return false;
    try {
      const line = `${JSON.stringify(message)}\n`;
      const stdin = this.proc.stdin as unknown as StdioSink | undefined;
      if (!stdin) return false;
      stdin.write(line);
      void stdin.flush();
      return true;
    } catch (err) {
      this.logger?.warn('ACP write failed', err);
      return false;
    }
  }

  private async readStdout(stream: ReadableStream<Uint8Array>): Promise<void> {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx).replace(/\r$/, '');
          buffer = buffer.slice(idx + 1);
          if (line.trim()) this.handleLine(line);
        }
      }
      if (buffer.trim()) this.handleLine(buffer.replace(/\r$/, ''));
    } catch (err) {
      this.logger?.warn('ACP stdout read failed', err);
    }
  }

  private async readStderr(stream: ReadableStream<Uint8Array>): Promise<void> {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (line) this.pushStderr(line);
        }
      }
      if (buffer.trim()) this.pushStderr(buffer.trim());
    } catch {
      /* ignore */
    }
  }

  private pushStderr(line: string): void {
    this.stderrLines.push(line.slice(0, 500));
    if (this.stderrLines.length > 50) this.stderrLines.shift();
    this.logger?.debug('acp stderr', line.slice(0, 300));
  }

  private handleLine(line: string): void {
    let message: any;
    try {
      message = JSON.parse(line);
    } catch {
      this.logger?.debug('acp non-json output', line.slice(0, 200));
      return;
    }
    if (!message || typeof message !== 'object') return;

    // Incoming request from the agent (e.g. session/request_permission).
    if (typeof message.method === 'string' && message.id !== undefined && message.id !== null) {
      void this.handleIncomingRequest(message.method, message.params, message.id);
      return;
    }
    // Notification from the agent.
    if (typeof message.method === 'string') {
      try {
        this.onNotification?.(message.method, message.params);
      } catch (err) {
        this.logger?.warn('ACP notification handler failed', err);
      }
      return;
    }
    // Response to one of our requests.
    if (message.id !== undefined && message.id !== null) {
      const key = String(message.id);
      const pending = this.pending.get(key);
      if (!pending) return;
      this.pending.delete(key);
      if (pending.timer) clearTimeout(pending.timer);
      if (message.error) {
        const err = message.error as { code?: number; message?: string; data?: unknown };
        pending.reject(new AcpError(err.message || 'ACP request failed', err.code ?? 'acp_error', err.data));
      } else {
        pending.resolve(message.result ?? null);
      }
    }
  }

  private async handleIncomingRequest(method: string, params: any, id: JsonRpcId): Promise<void> {
    if (!this.onRequest) {
      this.respondError(id, -32601, `Method not found: ${method}`);
      return;
    }
    try {
      const result = await this.onRequest(method, params ?? {});
      this.respond(id, result);
    } catch (err) {
      const code = err instanceof AcpError && typeof err.code === 'number' ? err.code : -32603;
      const message = err instanceof Error ? err.message : String(err);
      this.respondError(id, code, message);
    }
  }

  private handleExit(code: number | null, signal: string | null, error?: string): void {
    if (this.exitHandled) return;
    this.exitHandled = true;
    this.alive = false;
    const stderr = this.recentStderr;
    const detail =
      error ??
      (stderr ? `Agent process exited (code ${code ?? 'null'}). ${stderr}` : `Agent process exited (code ${code ?? 'null'})`);
    for (const [key, pending] of this.pending) {
      this.pending.delete(key);
      if (pending.timer) clearTimeout(pending.timer);
      pending.reject(new AcpError(detail, 'process_exited'));
    }
    this.proc = null;
    if (!this.intentionalKill || code !== 0) {
      this.logger?.debug('ACP process exited', { code, signal, error });
    }
    try {
      this.onExit?.({ code, signal, error });
    } catch {
      /* ignore */
    }
  }
}
