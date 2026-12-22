import { rmSync } from 'node:fs';
import { basename, resolve, sep } from 'node:path';
import type {
  Agent,
  AgentStatus,
  Approval,
  ApprovalDecision,
  ApprovalOption,
  FileRef,
  Message,
  MessageStatus,
  MessageUsage,
  QueueItem,
  SendMessageInput,
  SendMessageResponse,
  ToolCallData,
  ToolLocation,
} from '@openbot-mobile/contracts';
import type { OpencodeProvider, OpencodeSession, PermissionRequestParams } from './acp/opencode';
import { pickOptionId } from './acp/opencode';
import type { EventBus } from './events';
import { fileExistsInside, guessMime, normalizeRelPath, statInside } from './files';
import type { Logger } from './logger';
import { randomId, type Store } from './store';

export class EngineError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = 'EngineError';
  }
}

class CancelledError extends Error {
  constructor() {
    super('Turn cancelled');
    this.name = 'CancelledError';
  }
}

interface PendingApproval {
  approvalId: string;
  options: ApprovalOption[];
  resolve: (result: { optionId: string | null }) => void;
}

interface ActiveTurn {
  agentId: string;
  queueId: string;
  userMessageId: string;
  assistantMessageId: string;
  assistantSessionId: string | null;
  cancelled: boolean;
  textPartId: string | null;
  thinkingPartId: string | null;
  pendingApprovals: Map<string, PendingApproval>;
}

interface RuntimeState {
  session: OpencodeSession | null;
  activeTurn: ActiveTurn | null;
  status: AgentStatus;
  idleTimer: ReturnType<typeof setTimeout> | null;
  restartAfterTurn: boolean;
}

export interface EngineOptions {
  store: Store;
  events: EventBus;
  provider: OpencodeProvider;
  logger: Logger;
  workspacesRoot: string;
  maxConcurrentTurns?: number;
  idleTimeoutMs?: number;
}

export interface TurnResult {
  status: 'completed' | 'failed' | 'cancelled';
  error?: string;
  usage?: MessageUsage;
}

function envInt(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
}

export class HostEngine {
  readonly maxConcurrentTurns: number;
  readonly idleTimeoutMs: number;
  private readonly runtimes = new Map<string, RuntimeState>();
  private readonly logger: Logger;

  constructor(private readonly options: EngineOptions) {
    this.logger = options.logger.child('engine');
    this.maxConcurrentTurns = options.maxConcurrentTurns ?? envInt('OPENBOT_MAX_CONCURRENT_TURNS', 2);
    this.idleTimeoutMs = options.idleTimeoutMs ?? envInt('OPENBOT_IDLE_TIMEOUT_MS', 15 * 60 * 1000);
    const recovered = options.store.recoverInterrupted();
    if (recovered.queue || recovered.messages || recovered.approvals) {
      this.logger.warn('recovered interrupted work from a previous run', recovered);
      // Emit fresh snapshots for messages that were marked failed during recovery (users can retry them).
      for (const agent of options.store.listAgents(true)) {
        for (const msg of options.store.listMessages(agent.id, { limit: 50 }).messages) {
          if (msg.status === 'failed' && msg.error?.startsWith('Host restarted')) {
            options.events.emit('message.completed', { message: msg }, agent.id);
          }
        }
      }
    }
  }

  /** Starts processing queued messages left over from a previous run (call after the server is up). */
  resumePending(): void {
    this.pumpWaitingAgents();
  }

  private getRuntime(agentId: string): RuntimeState {
    let rt = this.runtimes.get(agentId);
    if (!rt) {
      rt = { session: null, activeTurn: null, status: 'idle', idleTimer: null, restartAfterTurn: false };
      this.runtimes.set(agentId, rt);
    }
    return rt;
  }

  getStatus(agentId: string): AgentStatus {
    return this.runtimes.get(agentId)?.status ?? 'idle';
  }

  getStatusSnapshot(agentId: string): { status: AgentStatus; activeMessageId: string | null } {
    const rt = this.runtimes.get(agentId);
    return { status: rt?.status ?? 'idle', activeMessageId: rt?.activeTurn?.assistantMessageId ?? null };
  }

  private setStatus(agentId: string, status: AgentStatus): void {
    const rt = this.getRuntime(agentId);
    if (rt.status === status) return;
    rt.status = status;
    this.options.events.emit(
      'agent.status',
      { status, activeMessageId: rt.activeTurn?.assistantMessageId ?? null },
      agentId,
    );
  }

  private countActiveTurns(): number {
    let count = 0;
    for (const rt of this.runtimes.values()) {
      if (rt.activeTurn) count += 1;
    }
    return count;
  }

  private clearIdleTimer(rt: RuntimeState): void {
    if (rt.idleTimer) {
      clearTimeout(rt.idleTimer);
      rt.idleTimer = null;
    }
  }

  private scheduleIdle(agentId: string, rt: RuntimeState): void {
    this.clearIdleTimer(rt);
    if (this.idleTimeoutMs <= 0) return;
    rt.idleTimer = setTimeout(() => {
      rt.idleTimer = null;
      if (rt.activeTurn) return;
      this.disposeSession(rt);
      this.logger.debug('idle session closed', { agentId });
    }, this.idleTimeoutMs);
    try {
      (rt.idleTimer as any).unref?.();
    } catch {
      /* ignore */
    }
  }

  private disposeSession(rt: RuntimeState): void {
    if (rt.session) {
      const session = rt.session;
      rt.session = null;
      try {
        session.dispose();
      } catch {
        /* ignore */
      }
    }
  }

  private emitQueue(agentId: string): void {
    this.options.events.emit('queue.updated', { items: this.options.store.listQueue(agentId, ['queued']) }, agentId);
  }

  private emitPins(agentId: string): void {
    this.options.events.emit(
      'message-pins-changed',
      { agentId, pins: this.options.store.listPinnedMessages(agentId) },
      agentId,
    );
  }

  /* ------------------------------- pumping ------------------------------- */

  private pumpWaitingAgents(): void {
    const candidates: string[] = [];
    for (const [agentId, rt] of this.runtimes) {
      if (!rt.activeTurn) candidates.push(agentId);
    }
    // Also consider agents with queued items that have no runtime state yet.
    for (const item of this.options.store.listQueueByState(['queued'])) {
      if (!candidates.includes(item.agentId)) candidates.push(item.agentId);
    }
    for (const agentId of candidates) {
      this.pumpAgent(agentId);
    }
  }

  private pumpAgent(agentId: string): void {
    const rt = this.getRuntime(agentId);
    if (rt.activeTurn) return;
    const agent = this.options.store.getAgent(agentId);
    if (!agent || agent.archived) {
      this.setStatus(agentId, 'idle');
      return;
    }
    const next = this.options.store.nextQueuedItem(agentId);
    if (!next) {
      this.setStatus(agentId, 'idle');
      return;
    }
    if (this.countActiveTurns() >= this.maxConcurrentTurns) {
      this.setStatus(agentId, 'queued');
      return;
    }
    const claimed = this.options.store.markQueueRunning(next.id);
    if (!claimed) return;
    const userMsg = this.options.store.getMessage(claimed.messageId);
    const assistant = this.options.store.createMessage({
      agentId,
      role: 'assistant',
      status: 'streaming',
      sessionId: null,
    });
    const turn: ActiveTurn = {
      agentId,
      queueId: claimed.id,
      userMessageId: claimed.messageId,
      assistantMessageId: assistant.id,
      assistantSessionId: null,
      cancelled: false,
      textPartId: null,
      thinkingPartId: null,
      pendingApprovals: new Map(),
    };
    rt.activeTurn = turn;
    this.clearIdleTimer(rt);
    if (userMsg && userMsg.status !== 'sent') {
      const updated = this.options.store.updateMessage(userMsg.id, { status: 'sent', error: null });
      if (updated) this.options.events.emit('message.updated', { message: updated }, agentId);
    }
    this.options.events.emit('message.created', { message: assistant }, agentId);
    this.emitQueue(agentId);
    this.setStatus(agentId, 'running');
    void this.runTurn(agent, claimed, userMsg, turn);
  }

  /* ------------------------------- turn run ------------------------------ */

  private async ensureSession(agent: Agent, rt: RuntimeState): Promise<OpencodeSession> {
    if (rt.session && rt.session.isAlive && rt.session.isInitialized) return rt.session;
    if (rt.session) {
      this.disposeSession(rt);
    }
    const existing = this.options.store.getSession(agent.id);
    let sessionRef: OpencodeSession | null = null;
    const session = await this.options.provider.openSession({
      agent,
      existingSessionId: existing?.providerSessionId ?? null,
      handlers: {
        onUpdate: (update) => {
          const current = this.runtimes.get(agent.id)?.activeTurn;
          if (current) this.handleUpdate(agent.id, current, update);
        },
        onPermission: (params) => {
          const current = this.runtimes.get(agent.id)?.activeTurn;
          if (!current) return Promise.resolve({ optionId: null });
          return this.handlePermission(agent.id, current, params);
        },
        onExit: (info) => {
          if (!sessionRef) return;
          const currentRt = this.runtimes.get(agent.id);
          if (currentRt && currentRt.session === sessionRef) {
            currentRt.session = null;
            this.logger.warn('agent session exited', {
              agentId: agent.id,
              code: info.code,
              error: info.error,
            });
          }
        },
      },
    });
    sessionRef = session;
    rt.session = session;
    if (session.sessionId && (session.reset || !existing || existing.providerSessionId !== session.sessionId)) {
      this.options.store.upsertSession(agent.id, 'opencode', session.sessionId, agent.workspace);
    } else if (existing) {
      this.options.store.touchSession(agent.id);
    }
    return session;
  }

  private async runTurn(agent: Agent, item: QueueItem, userMsg: Message | null, turn: ActiveTurn): Promise<void> {
    try {
      const rt = this.getRuntime(agent.id);
      const session = await this.ensureSession(agent, rt);
      if (turn.cancelled) throw new CancelledError();
      if (session.sessionId && turn.assistantSessionId !== session.sessionId) {
        turn.assistantSessionId = session.sessionId;
        this.options.store.updateMessage(turn.assistantMessageId, { sessionId: session.sessionId });
      }
      const promptText = this.buildPromptText(agent, userMsg, item);
      const result = await session.prompt(promptText);
      if (turn.cancelled || result.stopReason === 'cancelled') {
        this.finishTurn(agent.id, turn, { status: 'cancelled', usage: this.normalizeUsage(result.usage, result.stopReason) });
      } else {
        this.finishTurn(agent.id, turn, { status: 'completed', usage: this.normalizeUsage(result.usage, result.stopReason) });
      }
    } catch (err) {
      if (turn.cancelled || err instanceof CancelledError) {
        this.finishTurn(agent.id, turn, { status: 'cancelled' });
      } else {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error('turn failed', { agentId: agent.id, error: message });
        this.finishTurn(agent.id, turn, { status: 'failed', error: message });
      }
    }
  }

  private normalizeUsage(usage: MessageUsage | undefined, stopReason?: string): MessageUsage | undefined {
    if (!usage && !stopReason) return undefined;
    const out: MessageUsage = { ...(usage ?? {}) };
    if (stopReason) out.stopReason = stopReason;
    return out;
  }

  private buildPromptText(agent: Agent, userMsg: Message | null, item: QueueItem): string {
    const textPart = userMsg?.parts.find((p) => p.type === 'text') as { text?: string } | undefined;
    const text = textPart?.text ?? item.text ?? '';
    const attachments = this.options.store.getQueueAttachments(item.id);
    const parts: string[] = [];
    const instructions = agent.instructions.trim();
    if (instructions) {
      parts.push(`## Agent instructions (apply to every response)\n${instructions}`);
    }
    parts.push(text);
    if (attachments.length > 0) {
      const lines = attachments.map((a) => `- ${a.path} (${a.mime}, ${a.size ?? 0} bytes)`);
      parts.push(
        `Attached files saved in your workspace (use your file tools to read them if needed):\n${lines.join('\n')}`,
      );
    }
    return parts.join('\n\n---\n\n');
  }

  private finishTurn(agentId: string, turn: ActiveTurn, result: TurnResult): void {
    const rt = this.runtimes.get(agentId);
    if (rt && rt.activeTurn !== turn) return;
    const store = this.options.store;

    for (const pending of turn.pendingApprovals.values()) {
      const updated = store.resolveApprovalRow(pending.approvalId, 'cancelled', null);
      if (updated) this.options.events.emit('approval.resolved', { approval: updated }, agentId);
      pending.resolve({ optionId: pickOptionId(pending.options, 'deny') });
    }
    turn.pendingApprovals.clear();

    if (rt && rt.activeTurn === turn) {
      rt.activeTurn = null;
    }

    // Agent may have been deleted while the turn was in flight.
    if (!store.getAgent(agentId)) {
      return;
    }

    let assistant = store.getMessage(turn.assistantMessageId);
    if (assistant) {
      if (result.status === 'failed' && result.error) {
        const existingError = store.findPartByType(assistant.id, 'error');
        if (!existingError) {
          const part = store.createPart({
            messageId: assistant.id,
            type: 'error',
            payload: { message: result.error.slice(0, 2000) },
          });
          this.options.events.emit('part.created', { messageId: assistant.id, part }, agentId);
        }
      }
      if (result.usage) {
        // Merge with usage_update values (used/size/cost) collected during streaming.
        store.updateMessage(assistant.id, { usage: { ...(assistant.usage ?? {}), ...result.usage } });
      }
      assistant = store.updateMessage(assistant.id, {
        status: result.status satisfies MessageStatus,
        error: result.error ?? null,
        completedAt: new Date().toISOString(),
        ...(turn.assistantSessionId ? { sessionId: turn.assistantSessionId } : {}),
      });
      if (assistant) {
        this.options.events.emit('message.completed', { message: assistant }, agentId);
      }
    }

    // The user message status mirrors the outcome of its turn so the app can offer Retry.
    const userMsg = store.getMessage(turn.userMessageId);
    if (userMsg && userMsg.role === 'user') {
      const userStatus: MessageStatus =
        result.status === 'completed' ? 'completed' : result.status === 'cancelled' ? 'cancelled' : 'failed';
      const updatedUser = store.updateMessage(userMsg.id, {
        status: userStatus,
        error: result.status === 'failed' ? (result.error ?? 'Failed').slice(0, 2000) : null,
        completedAt: new Date().toISOString(),
      });
      if (updatedUser) this.options.events.emit('message.updated', { message: updatedUser }, agentId);
    }

    const queueState = result.status === 'completed' ? 'done' : result.status === 'cancelled' ? 'cancelled' : 'failed';
    store.finishQueueItem(turn.queueId, queueState, result.error ?? null);
    this.emitQueue(agentId);

    if (rt) {
      if (rt.restartAfterTurn) {
        rt.restartAfterTurn = false;
        this.disposeSession(rt);
      }
      this.scheduleIdle(agentId, rt);
    }

    this.pumpAgent(agentId);
    this.pumpWaitingAgents();
  }

  /* --------------------------- stream translation ------------------------ */

  private handleUpdate(agentId: string, turn: ActiveTurn, update: any): void {
    const type = update?.sessionUpdate;
    if (type === 'agent_message_chunk' || type === 'agent_thought_chunk') {
      const content = update?.content;
      const text = content && content.type === 'text' && typeof content.text === 'string' ? content.text : null;
      if (!text) return;
      const channel = type === 'agent_message_chunk' ? 'text' : 'thinking';
      this.appendStreamPart(agentId, turn, channel, text);
      return;
    }
    if (type === 'tool_call' || type === 'tool_call_update') {
      const data = this.normalizeToolCall(update);
      if (!data.toolCallId) return;
      const { part, created } = this.options.store.upsertToolCallPart(turn.assistantMessageId, data);
      this.options.events.emit(created ? 'part.created' : 'part.updated', { messageId: turn.assistantMessageId, part }, agentId);
      return;
    }
    if (type === 'usage_update') {
      const existing = this.options.store.getMessage(turn.assistantMessageId);
      if (!existing) return;
      const usage: MessageUsage = { ...(existing.usage ?? {}) };
      if (typeof update.used === 'number') usage.used = update.used;
      if (typeof update.size === 'number') usage.size = update.size;
      if (update.cost && typeof update.cost.amount === 'number') {
        usage.cost = { amount: update.cost.amount, currency: String(update.cost.currency ?? 'USD') };
      }
      this.options.store.updateMessage(turn.assistantMessageId, { usage });
      return;
    }
    // Other updates (available_commands_update, session_info_update, plan, ...) are ignored in MVP.
  }

  private appendStreamPart(agentId: string, turn: ActiveTurn, channel: 'text' | 'thinking', delta: string): void {
    const field = channel === 'text' ? 'textPartId' : 'thinkingPartId';
    let partId = turn[field];
    let part = partId ? this.options.store.getPart(partId) : null;
    if (!part) {
      const created = this.options.store.createPart({
        messageId: turn.assistantMessageId,
        type: channel,
        payload: { text: delta },
      });
      turn[field] = created.id;
      partId = created.id;
      this.options.events.emit('part.created', { messageId: turn.assistantMessageId, part: created }, agentId);
    } else {
      const currentText = typeof (part as any).text === 'string' ? ((part as any).text as string) : '';
      const updated = this.options.store.updatePartPayload(part.id, { text: currentText + delta });
      if (updated) part = updated;
    }
    this.options.events.emit(
      'message.delta',
      { messageId: turn.assistantMessageId, partId: partId!, channel, delta },
      agentId,
    );
  }

  private normalizeToolCall(update: any): Partial<ToolCallData> & { toolCallId: string } {
    const data: Partial<ToolCallData> & { toolCallId: string } = {
      toolCallId: typeof update.toolCallId === 'string' ? update.toolCallId : '',
    };
    if (typeof update.name === 'string') data.name = update.name;
    if (typeof update.title === 'string') data.title = update.title;
    if (typeof update.kind === 'string') data.kind = update.kind;
    if (typeof update.status === 'string') {
      const s = update.status;
      data.status = s === 'pending' || s === 'in_progress' || s === 'completed' || s === 'failed' ? s : s;
    }
    if (Array.isArray(update.locations)) {
      data.locations = update.locations
        .filter((l: any) => l && typeof l.path === 'string')
        .map((l: any): ToolLocation => ({ path: l.path, ...(typeof l.line === 'number' ? { line: l.line } : {}) }));
    }
    if ('rawInput' in update) data.rawInput = update.rawInput;
    if ('content' in update) data.content = update.content;
    if ('rawOutput' in update) data.rawOutput = update.rawOutput;
    const childSessionId = update?._meta?.childSessionId ?? update?._meta?.['opencode/childSessionId'];
    if (typeof childSessionId === 'string') data.childSessionId = childSessionId;
    return data;
  }

  /* ------------------------------- approvals ----------------------------- */

  private handlePermission(
    agentId: string,
    turn: ActiveTurn,
    params: PermissionRequestParams,
  ): Promise<{ optionId: string | null }> {
    return new Promise((resolve) => {
      if (turn.cancelled) {
        resolve({ optionId: pickOptionId(params.options, 'deny') });
        return;
      }
      const agent = this.options.store.getAgent(agentId);
      if (agent?.approvalMode === 'auto') {
        resolve({ optionId: pickOptionId(params.options, 'allow_once') });
        return;
      }
      const tc = params.toolCall ?? {};
      const toolCallId = typeof tc.toolCallId === 'string' && tc.toolCallId ? tc.toolCallId : randomId('call');
      const rawTitle = typeof tc.title === 'string' && tc.title.trim() ? tc.title.trim() : tc.name;
      const title = typeof rawTitle === 'string' && rawTitle.trim() ? rawTitle.trim() : 'Tool request';
      const kind = typeof tc.kind === 'string' ? tc.kind : '';
      const approval = this.options.store.createApproval({
        agentId,
        messageId: turn.assistantMessageId,
        toolCallId,
        title: title.slice(0, 500),
        kind,
        detail: {
          rawInput: tc.rawInput,
          locations: Array.isArray(tc.locations) ? tc.locations : [],
          options: params.options,
        },
      });
      turn.pendingApprovals.set(approval.id, {
        approvalId: approval.id,
        options: params.options,
        resolve,
      });
      this.options.events.emit('approval.requested', { approval }, agentId);
      this.setStatus(agentId, 'waiting_approval');
    });
  }

  resolveApproval(approvalId: string, decision: ApprovalDecision): Approval {
    const store = this.options.store;
    const approval = store.getApproval(approvalId);
    if (!approval) throw new EngineError('not_found', 'Approval not found', 404);
    if (approval.status !== 'pending') throw new EngineError('conflict', 'Approval has already been resolved', 409);
    const rt = this.runtimes.get(approval.agentId);
    const turn = rt?.activeTurn;
    const pending = turn?.pendingApprovals.get(approvalId);
    if (!rt || !turn || !pending) {
      const updated = store.resolveApprovalRow(approvalId, 'cancelled', null);
      if (updated) this.options.events.emit('approval.resolved', { approval: updated }, approval.agentId);
      throw new EngineError('conflict', 'Approval is no longer active', 409);
    }
    let optionId = pickOptionId(pending.options, decision);
    if (optionId === null && decision !== 'deny') {
      optionId = pickOptionId(pending.options, 'deny');
    }
    turn.pendingApprovals.delete(approvalId);
    const updated = store.resolveApprovalRow(approvalId, 'resolved', decision);
    if (!updated) throw new EngineError('conflict', 'Approval has already been resolved', 409);
    this.options.events.emit('approval.resolved', { approval: updated }, approval.agentId);
    if (turn.pendingApprovals.size === 0 && !turn.cancelled) {
      this.setStatus(approval.agentId, 'running');
    }
    pending.resolve({ optionId });
    return updated;
  }

  /* ------------------------------- messages ------------------------------ */

  private normalizeAttachments(agent: Agent, raw: unknown): FileRef[] {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw)) throw new EngineError('invalid_body', 'attachments must be an array');
    if (raw.length > 10) throw new EngineError('invalid_body', 'At most 10 attachments are allowed');
    const out: FileRef[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') throw new EngineError('invalid_body', 'Invalid attachment');
      const obj = item as Record<string, unknown>;
      if (typeof obj.path !== 'string') throw new EngineError('invalid_body', 'Attachment path is required');
      let rel: string;
      try {
        rel = normalizeRelPath(obj.path);
      } catch {
        throw new EngineError('invalid_attachment', 'Invalid attachment path');
      }
      if (!fileExistsInside(agent.workspace, rel)) {
        throw new EngineError('attachment_not_found', `Attachment not found in workspace: ${rel}`);
      }
      const stat = statInside(agent.workspace, rel);
      out.push({
        path: rel,
        name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 200) : basename(rel),
        mime: typeof obj.mime === 'string' && obj.mime.trim() ? obj.mime.trim() : guessMime(rel),
        size: stat.size,
      });
    }
    return out;
  }

  sendMessage(agentId: string, input: SendMessageInput): SendMessageResponse {
    const store = this.options.store;
    const agent = store.getAgent(agentId);
    if (!agent || agent.archived) throw new EngineError('not_found', 'Agent not found', 404);
    if (!input || typeof input !== 'object') throw new EngineError('invalid_body', 'Invalid request body');
    const clientMessageId = typeof input.clientMessageId === 'string' ? input.clientMessageId.trim() : '';
    if (!clientMessageId || clientMessageId.length > 120) {
      throw new EngineError('invalid_body', 'clientMessageId is required (max 120 chars)');
    }
    const text = typeof input.text === 'string' ? input.text : '';
    if (text.length > 100_000) throw new EngineError('invalid_body', 'Message is too long');
    const attachments = this.normalizeAttachments(agent, input.attachments);
    if (!text.trim() && attachments.length === 0) {
      throw new EngineError('invalid_body', 'Message text or an attachment is required');
    }
    const existing = store.findMessageByClientId(agentId, clientMessageId);
    if (existing) {
      return { message: existing, queued: false, duplicate: true };
    }
    const message = store.createMessage({
      agentId,
      role: 'user',
      status: 'queued',
      clientMessageId,
    });
    if (text) {
      store.createPart({ messageId: message.id, type: 'text', payload: { text } });
    }
    for (const attachment of attachments) {
      store.createPart({ messageId: message.id, type: 'file', payload: { ...attachment } });
    }
    const full = store.getMessage(message.id)!;
    this.options.events.emit('message.created', { message: full }, agentId);
    store.enqueue({ agentId, messageId: message.id, text, attachments });
    this.emitQueue(agentId);
    this.pumpAgent(agentId);
    return { message: store.getMessage(message.id) ?? full, queued: true, duplicate: false };
  }

  retryMessage(agentId: string, messageId: string): SendMessageResponse {
    const store = this.options.store;
    const agent = store.getAgent(agentId);
    if (!agent || agent.archived) throw new EngineError('not_found', 'Agent not found', 404);
    const message = store.getMessage(messageId);
    if (!message || message.agentId !== agentId) throw new EngineError('not_found', 'Message not found', 404);
    if (message.role !== 'user') throw new EngineError('invalid_request', 'Only user messages can be retried');
    if (message.status !== 'failed' && message.status !== 'cancelled') {
      throw new EngineError('conflict', 'Only failed or cancelled messages can be retried', 409);
    }
    const textPart = message.parts.find((p) => p.type === 'text') as { text?: string } | undefined;
    const text = textPart?.text ?? '';
    const attachments: FileRef[] = message.parts
      .filter((p) => p.type === 'file')
      .map((p: any) => ({ path: p.path, name: p.name, mime: p.mime, size: p.size }));
    if (!text && attachments.length === 0) throw new EngineError('invalid_request', 'Message has no content to retry');
    for (const a of attachments) {
      if (!fileExistsInside(agent.workspace, a.path)) {
        throw new EngineError('attachment_not_found', `Attachment no longer exists: ${a.path}`);
      }
    }
    // A pinned failed/cancelled message becomes in-flight again on retry, so its pin must go.
    const pinCleared = message.pinned && store.setMessagePinned(agentId, message.id, false) === 'changed';
    const updated = store.updateMessage(message.id, { status: 'queued', error: null, completedAt: null });
    if (updated) this.options.events.emit('message.updated', { message: updated }, agentId);
    if (pinCleared) this.emitPins(agentId);
    store.enqueue({ agentId, messageId: message.id, text, attachments });
    this.emitQueue(agentId);
    this.pumpAgent(agentId);
    return { message: store.getMessage(message.id) ?? updated!, queued: true, duplicate: false };
  }

  /* --------------------------------- stop -------------------------------- */

  stop(agentId: string, options: { clearQueue?: boolean } = {}): { ok: true; stopping: boolean; cleared: number } {
    const store = this.options.store;
    const agent = store.getAgent(agentId);
    if (!agent) throw new EngineError('not_found', 'Agent not found', 404);
    const rt = this.runtimes.get(agentId);
    const turn = rt?.activeTurn ?? null;
    if (rt && turn) {
      turn.cancelled = true;
      for (const pending of turn.pendingApprovals.values()) {
        const updated = store.resolveApprovalRow(pending.approvalId, 'cancelled', null);
        if (updated) this.options.events.emit('approval.resolved', { approval: updated }, agentId);
        pending.resolve({ optionId: pickOptionId(pending.options, 'deny') });
      }
      turn.pendingApprovals.clear();
      if (rt.session && rt.session.isAlive) {
        rt.session.cancel();
      }
    }
    let cleared = 0;
    if (options.clearQueue) {
      const cancelled = store.cancelQueuedItems(agentId);
      cleared = cancelled.length;
      for (const item of cancelled) {
        const updated = store.updateMessage(item.messageId, {
          status: 'cancelled',
          error: null,
          completedAt: new Date().toISOString(),
        });
        if (updated) this.options.events.emit('message.updated', { message: updated }, agentId);
      }
      if (cleared > 0) this.emitQueue(agentId);
    }
    if (!turn) {
      this.pumpAgent(agentId);
    }
    return { ok: true, stopping: !!turn, cleared };
  }

  cancelQueueItem(agentId: string, queueId: string): { ok: true } {
    const store = this.options.store;
    const item = store.getQueueItem(queueId);
    if (!item || item.agentId !== agentId) throw new EngineError('not_found', 'Queue item not found', 404);
    if (item.state !== 'queued') throw new EngineError('conflict', 'Only queued messages can be cancelled', 409);
    const cancelled = store.cancelQueuedItems(agentId, queueId);
    for (const c of cancelled) {
      const updated = store.updateMessage(c.messageId, {
        status: 'cancelled',
        error: null,
        completedAt: new Date().toISOString(),
      });
      if (updated) this.options.events.emit('message.updated', { message: updated }, agentId);
    }
    this.emitQueue(agentId);
    const rt = this.runtimes.get(agentId);
    if (!rt?.activeTurn) this.pumpAgent(agentId);
    return { ok: true };
  }

  /* ------------------------------ agent admin ---------------------------- */

  async handleAgentUpdated(
    agent: Agent,
    changes: { approvalModeChanged: boolean; configChanged: boolean },
  ): Promise<void> {
    const rt = this.runtimes.get(agent.id);
    if (changes.approvalModeChanged) {
      try {
        this.options.provider.prepareWorkspace(agent);
      } catch (err) {
        this.logger.warn('failed to rewrite opencode.json', err);
      }
      if (rt) {
        if (rt.activeTurn) {
          if (agent.approvalMode === 'auto') {
            // Pending approvals should not block the turn after switching to auto mode.
            for (const approval of this.options.store.listApprovals({ agentId: agent.id, status: 'pending' })) {
              try {
                this.resolveApproval(approval.id, 'allow_once');
              } catch {
                /* ignore */
              }
            }
          }
          rt.restartAfterTurn = true;
        } else {
          this.disposeSession(rt);
        }
      }
    }
    if (changes.configChanged && rt?.session && rt.session.isAlive && rt.session.isInitialized) {
      const desired: Array<[string, string | null]> = [
        ['model', agent.model],
        ['effort', agent.effort],
        ['mode', agent.mode],
      ];
      if (rt.activeTurn) {
        rt.restartAfterTurn = true;
      } else {
        try {
          for (const [configId, value] of desired) {
            if (value) await rt.session.setConfigOption(configId, value);
          }
        } catch (err) {
          this.logger.warn('failed to apply updated config to live session; will restart', err);
          this.disposeSession(rt);
        }
      }
    }
  }

  deleteAgent(agentId: string, options: { deleteFiles?: boolean } = {}): { ok: true } {
    const store = this.options.store;
    const agent = store.getAgent(agentId);
    if (!agent) throw new EngineError('not_found', 'Agent not found', 404);
    const rt = this.runtimes.get(agentId);
    if (rt) {
      this.clearIdleTimer(rt);
      const turn = rt.activeTurn;
      if (turn) {
        turn.cancelled = true;
        for (const pending of turn.pendingApprovals.values()) {
          pending.resolve({ optionId: null });
        }
        turn.pendingApprovals.clear();
        rt.activeTurn = null;
      }
      this.runtimes.delete(agentId);
      if (rt.session) {
        const session = rt.session;
        rt.session = null;
        try {
          session.dispose();
        } catch {
          /* ignore */
        }
      }
    }
    if (options.deleteFiles) {
      const root = resolve(this.options.workspacesRoot);
      const target = resolve(agent.workspace);
      if (target.startsWith(root + sep)) {
        try {
          rmSync(target, { recursive: true, force: true });
        } catch (err) {
          this.logger.warn('failed to delete workspace files', err);
        }
      }
    }
    store.deleteAgent(agentId);
    this.options.events.emit('agent.deleted', { id: agentId, deleteFiles: !!options.deleteFiles });
    this.pumpWaitingAgents();
    return { ok: true };
  }

  /* -------------------------------- shutdown ----------------------------- */

  shutdown(): void {
    for (const rt of this.runtimes.values()) {
      this.clearIdleTimer(rt);
      const turn = rt.activeTurn;
      if (turn) {
        turn.cancelled = true;
        for (const pending of turn.pendingApprovals.values()) {
          pending.resolve({ optionId: null });
        }
        turn.pendingApprovals.clear();
        rt.activeTurn = null;
      }
      this.disposeSession(rt);
    }
  }
}
