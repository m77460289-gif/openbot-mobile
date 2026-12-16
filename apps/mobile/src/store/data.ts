import { create } from 'zustand';
import type {
  Agent,
  AgentStatus,
  Approval,
  ApprovalDecision,
  FileRef,
  HostEvent,
  Message,
  MessagePart,
  QueueItem,
  TextPart,
  ThinkingPart,
  ToolCallPart,
} from '@openbot-mobile/contracts';
import { translate } from '../lib/i18n';
import { useSettings } from './settings';
import { getApiClient, makeClientMessageId, randomId } from '../lib/client';
import { ApiError, describeApiError } from '../lib/api';
import {
  cacheAgents,
  cacheApprovals,
  cacheMessages,
  kvGetJson,
  kvSetJson,
  loadCachedAgents,
  loadCachedApprovals,
  loadCachedMessages,
  outboxDelete,
  outboxLoad,
  outboxPut,
} from '../lib/db';
import { notifyLocal } from '../lib/notifications';
import type { OutboxItem, ToastItem } from '../lib/types';

const LAST_SEQ_KEY = 'events.lastSeq.v1';
const EVENT_LOG_LIMIT = 200;

interface LoadOptions {
  force?: boolean;
}

interface DataState {
  agents: Agent[];
  agentsLoaded: boolean;
  agentsRefreshing: boolean;
  messages: Record<string, Message[]>;
  hasMore: Record<string, boolean>;
  nextCursor: Record<string, string | null>;
  messagesLoaded: Record<string, boolean>;
  messagesLoading: Record<string, boolean>;
  approvals: Approval[];
  approvalsLoaded: boolean;
  queue: Record<string, QueueItem[]>;
  statuses: Record<string, AgentStatus>;
  activeMessageIds: Record<string, string | null>;
  outbox: OutboxItem[];
  events: HostEvent[];
  lastSeq: number;
  catchingUp: boolean;
  pendingEvents: HostEvent[];
  toasts: ToastItem[];
  currentAgentId: string | null;
  appActive: boolean;

  refreshAgents: () => Promise<void>;
  refreshApprovals: () => Promise<void>;
  loadMessages: (agentId: string, options?: LoadOptions) => Promise<void>;
  loadOlder: (agentId: string) => Promise<void>;
  sendMessage: (agentId: string, text: string, attachments?: FileRef[]) => Promise<void>;
  flushOutbox: () => Promise<void>;
  discardOutbox: (clientMessageId: string) => Promise<void>;
  retryLocalMessage: (agentId: string, messageId: string) => Promise<void>;
  retryMessage: (agentId: string, messageId: string) => Promise<void>;
  stopAgent: (agentId: string, clearQueue?: boolean) => Promise<void>;
  cancelQueueItem: (agentId: string, queueId: string) => Promise<void>;
  resolveApproval: (id: string, decision: ApprovalDecision) => Promise<void>;
  handleEvent: (event: HostEvent) => void;
  catchUp: () => Promise<void>;
  loadCache: () => Promise<void>;
  reset: () => void;
  toast: (text: string, kind?: ToastItem['kind']) => void;
  dismissToast: (id: string) => void;
  setCurrentAgent: (id: string | null) => void;
  setAppActive: (active: boolean) => void;
}

/* ------------------------------- utilities ------------------------------- */

function sortAgents(agents: Agent[]): Agent[] {
  return [...agents].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

function upsertAgent(list: Agent[], agent: Agent): Agent[] {
  const idx = list.findIndex((a) => a.id === agent.id);
  if (idx >= 0) {
    const next = [...list];
    next[idx] = agent;
    return sortAgents(next);
  }
  return sortAgents([...list, agent]);
}

function mergeMessage(list: Message[], message: Message): Message[] {
  if (message.role === 'user' && message.clientMessageId) {
    const localIdx = list.findIndex(
      (m) => m.id !== message.id && m.id.startsWith('local:') && m.clientMessageId === message.clientMessageId,
    );
    if (localIdx >= 0) {
      const next = [...list];
      next[localIdx] = message;
      return next;
    }
  }
  const idx = list.findIndex((m) => m.id === message.id);
  if (idx >= 0) {
    const next = [...list];
    next[idx] = message;
    return next;
  }
  return [...list, message];
}

function updatePart(list: Message[], messageId: string, part: MessagePart): Message[] {
  const idx = list.findIndex((m) => m.id === messageId);
  if (idx < 0) return list;
  const message = list[idx]!;
  const parts = [...message.parts];
  const pIdx = parts.findIndex((p) => p.id === part.id);
  if (pIdx >= 0) parts[pIdx] = part;
  else parts.push(part);
  const next = [...list];
  next[idx] = { ...message, parts };
  return next;
}

function appendDelta(
  list: Message[],
  messageId: string,
  partId: string,
  channel: 'text' | 'thinking',
  delta: string,
): Message[] {
  const idx = list.findIndex((m) => m.id === messageId);
  if (idx < 0) return list;
  const message = list[idx]!;
  const parts = [...message.parts];
  const pIdx = parts.findIndex((p) => p.id === partId);
  const now = new Date().toISOString();
  if (pIdx < 0) {
    const part: TextPart | ThinkingPart = {
      id: partId,
      messageId,
      idx: parts.length,
      type: channel,
      text: delta,
      createdAt: now,
      updatedAt: now,
    };
    parts.push(part);
  } else {
    const existing = parts[pIdx]!;
    if (existing.type !== 'text' && existing.type !== 'thinking') return list;
    parts[pIdx] = { ...existing, text: existing.text + delta, updatedAt: now };
  }
  const next = [...list];
  next[idx] = {
    ...message,
    parts,
    status: message.status === 'completed' ? 'completed' : 'streaming',
  };
  return next;
}

function messageText(message: Message, limit = 180): string {
  const text = message.parts
    .filter((p): p is TextPart => p.type === 'text')
    .map((p) => p.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function findMessageAgent(state: DataState, messageId: string): { agentId: string; message: Message } | null {
  for (const [agentId, list] of Object.entries(state.messages)) {
    const message = list.find((m) => m.id === messageId);
    if (message) return { agentId, message };
  }
  return null;
}

/* --------------------------------- store --------------------------------- */

export const useData = create<DataState>((set, get) => {
  const notifyIfBackground = (agentId: string): boolean => {
    const settings = useSettings.getState();
    if (!settings.notifications) return false;
    const state = get();
    return !state.appActive || state.currentAgentId !== agentId;
  };

  const persistSeq = (seq: number | undefined, eventType: string): void => {
    if (!seq) return;
    if (eventType === 'message.completed' || eventType === 'approval.requested' || seq % 20 === 0) {
      void kvSetJson(LAST_SEQ_KEY, seq);
    }
  };

  const applyEventNow = (event: HostEvent): void => {
    const type = event.type;
    const seq = event.seq;
    const agentId = event.agentId;
    if (type === 'hello') return;

    if (type === 'agent.created' || type === 'agent.updated') {
      const agent = (event.data as { agent: Agent }).agent;
      if (!agent) return;
      set((state) => ({ agents: upsertAgent(state.agents, agent) }));
      void cacheAgents(get().agents);
    } else if (type === 'agent.deleted') {
      const id = (event.data as { id: string }).id;
      set((state) => {
        const messages = { ...state.messages };
        delete messages[id];
        const queue = { ...state.queue };
        delete queue[id];
        const statuses = { ...state.statuses };
        delete statuses[id];
        const active = { ...state.activeMessageIds };
        delete active[id];
        return {
          agents: state.agents.filter((a) => a.id !== id),
          messages,
          queue,
          statuses,
          activeMessageIds: active,
          approvals: state.approvals.filter((a) => a.agentId !== id),
        };
      });
      void cacheAgents(get().agents);
    } else if (type === 'message.created' || type === 'message.updated' || type === 'message.completed') {
      const message = (event.data as { message: Message }).message;
      if (!message) return;
      set((state) => {
        const list = state.messages[message.agentId];
        if (!list) return {};
        return { messages: { ...state.messages, [message.agentId]: mergeMessage(list, message) } };
      });
      if (type === 'message.completed') {
        const list = get().messages[message.agentId];
        if (list) void cacheMessages(message.agentId, list);
        if (message.role === 'assistant' && message.status === 'completed' && notifyIfBackground(message.agentId)) {
          const agent = get().agents.find((a) => a.id === message.agentId);
          const lang = useSettings.getState().language;
          const body = messageText(message) || translate(lang, 'done');
          void notifyLocal(agent?.name ?? translate(lang, 'appName'), body, { agentId: message.agentId });
        }
        if (message.role === 'assistant' && message.status === 'failed' && notifyIfBackground(message.agentId)) {
          const agent = get().agents.find((a) => a.id === message.agentId);
          const lang = useSettings.getState().language;
          void notifyLocal(
            agent?.name ?? translate(lang, 'appName'),
            message.error || translate(lang, 'chatFailed'),
            { agentId: message.agentId },
          );
        }
      }
    } else if (type === 'part.created' || type === 'part.updated') {
      const data = event.data as { messageId: string; part: MessagePart };
      set((state) => {
        const found = findMessageAgent(state, data.messageId);
        if (!found) return {};
        return {
          messages: {
            ...state.messages,
            [found.agentId]: updatePart(state.messages[found.agentId]!, data.messageId, data.part),
          },
        };
      });
    } else if (type === 'message.delta') {
      const data = event.data as {
        messageId: string;
        partId: string;
        channel: 'text' | 'thinking';
        delta: string;
      };
      set((state) => {
        const found = findMessageAgent(state, data.messageId);
        if (!found) return {};
        return {
          messages: {
            ...state.messages,
            [found.agentId]: appendDelta(
              state.messages[found.agentId]!,
              data.messageId,
              data.partId,
              data.channel,
              data.delta,
            ),
          },
        };
      });
    } else if (type === 'approval.requested') {
      const approval = (event.data as { approval: Approval }).approval;
      if (!approval) return;
      set((state) => {
        const idx = state.approvals.findIndex((a) => a.id === approval.id);
        const approvals = [...state.approvals];
        if (idx >= 0) approvals[idx] = approval;
        else approvals.unshift(approval);
        return { approvals };
      });
      void cacheApprovals(get().approvals);
      if (notifyIfBackground(approval.agentId)) {
        const agent = get().agents.find((a) => a.id === approval.agentId);
        const lang = useSettings.getState().language;
        void notifyLocal(
          agent?.name ?? translate(lang, 'appName'),
          translate(lang, 'chatApprovalTitle'),
          { agentId: approval.agentId, approvalId: approval.id },
        );
      }
    } else if (type === 'approval.resolved') {
      const approval = (event.data as { approval: Approval }).approval;
      if (!approval) return;
      set((state) => ({
        approvals: state.approvals.map((a) => (a.id === approval.id ? approval : a)),
      }));
      void cacheApprovals(get().approvals);
    } else if (type === 'queue.updated') {
      const items = (event.data as { items: QueueItem[] }).items;
      const id = agentId ?? items[0]?.agentId;
      if (!id) return;
      set((state) => ({ queue: { ...state.queue, [id]: items } }));
    } else if (type === 'agent.status') {
      const data = event.data as { status: AgentStatus; activeMessageId?: string | null };
      const id = agentId;
      if (!id) return;
      set((state) => ({
        statuses: { ...state.statuses, [id]: data.status },
        activeMessageIds: { ...state.activeMessageIds, [id]: data.activeMessageId ?? null },
      }));
    }

    if (seq) {
      set((state) => ({
        lastSeq: Math.max(state.lastSeq, seq),
        events: [...state.events, event].slice(-EVENT_LOG_LIMIT),
      }));
      persistSeq(seq, type);
    }
  };

  return {
    agents: [],
    agentsLoaded: false,
    agentsRefreshing: false,
    messages: {},
    hasMore: {},
    nextCursor: {},
    messagesLoaded: {},
    messagesLoading: {},
    approvals: [],
    approvalsLoaded: false,
    queue: {},
    statuses: {},
    activeMessageIds: {},
    outbox: [],
    events: [],
    lastSeq: 0,
    catchingUp: false,
    pendingEvents: [],
    toasts: [],
    currentAgentId: null,
    appActive: true,

    refreshAgents: async () => {
      set({ agentsRefreshing: true });
      try {
        const res = await getApiClient().listAgents(true);
        set({ agents: sortAgents(res.agents), agentsLoaded: true });
        await cacheAgents(res.agents);
      } catch (err) {
        if (!(err instanceof ApiError && err.isNetworkError)) {
          const d = describeApiError(err);
          get().toast(translate(useSettings.getState().language, d.key), 'error');
        }
      } finally {
        set({ agentsRefreshing: false });
      }
    },

    refreshApprovals: async () => {
      try {
        const res = await getApiClient().listApprovals({ status: 'pending' });
        set({ approvals: res.approvals, approvalsLoaded: true });
        await cacheApprovals(res.approvals);
      } catch {
        /* offline: cached approvals remain */
      }
    },

    loadMessages: async (agentId, options) => {
      const state = get();
      if (state.messagesLoading[agentId]) return;
      if (!options?.force && state.messagesLoaded[agentId]) return;
      set((s) => ({ messagesLoading: { ...s.messagesLoading, [agentId]: true } }));
      if (!get().messages[agentId]) {
        const cached = await loadCachedMessages(agentId, 50);
        if (cached.length && !get().messages[agentId]) {
          set((s) => ({ messages: { ...s.messages, [agentId]: cached } }));
        }
      }
      try {
        const res = await getApiClient().getMessages(agentId, { limit: 50 });
        const existing = get().messages[agentId] ?? [];
        // Keep optimistic local messages that the server has not echoed yet.
        const locals = existing.filter((m) => m.id.startsWith('local:'));
        const serverIds = new Set(res.messages.map((m) => m.id));
        const serverClientIds = new Set(res.messages.map((m) => m.clientMessageId).filter(Boolean));
        const pendingLocals = locals.filter(
          (m) => !serverIds.has(m.id) && !(m.clientMessageId && serverClientIds.has(m.clientMessageId)),
        );
        const merged = [...res.messages, ...pendingLocals];
        set((s) => ({
          messages: { ...s.messages, [agentId]: merged },
          hasMore: { ...s.hasMore, [agentId]: res.hasMore },
          nextCursor: { ...s.nextCursor, [agentId]: res.nextCursor },
          messagesLoaded: { ...s.messagesLoaded, [agentId]: true },
        }));
        await cacheMessages(agentId, merged);
      } catch (err) {
        if (err instanceof ApiError && err.isNetworkError) {
          set((s) => ({
            messagesLoaded: { ...s.messagesLoaded, [agentId]: (s.messages[agentId]?.length ?? 0) > 0 },
          }));
        } else {
          const d = describeApiError(err);
          get().toast(translate(useSettings.getState().language, d.key), 'error');
        }
      } finally {
        set((s) => ({ messagesLoading: { ...s.messagesLoading, [agentId]: false } }));
      }
    },

    loadOlder: async (agentId) => {
      const state = get();
      if (state.messagesLoading[agentId]) return;
      const cursor = state.nextCursor[agentId];
      if (!cursor) return;
      set((s) => ({ messagesLoading: { ...s.messagesLoading, [agentId]: true } }));
      try {
        const res = await getApiClient().getMessages(agentId, { limit: 50, before: cursor });
        set((s) => {
          const existing = s.messages[agentId] ?? [];
          const ids = new Set(existing.map((m) => m.id));
          const older = res.messages.filter((m) => !ids.has(m.id));
          return {
            messages: { ...s.messages, [agentId]: [...older, ...existing] },
            hasMore: { ...s.hasMore, [agentId]: res.hasMore },
            nextCursor: { ...s.nextCursor, [agentId]: res.nextCursor },
          };
        });
      } catch (err) {
        const d = describeApiError(err);
        get().toast(translate(useSettings.getState().language, d.key), 'error');
      } finally {
        set((s) => ({ messagesLoading: { ...s.messagesLoading, [agentId]: false } }));
      }
    },

    sendMessage: async (agentId, rawText, attachments = []) => {
      const text = rawText.trim();
      if (!text && attachments.length === 0) return;
      const cmid = makeClientMessageId();
      const now = new Date().toISOString();
      const localId = `local:${cmid}`;
      const parts: MessagePart[] = [];
      if (text) {
        parts.push({
          id: `localpart:${cmid}:0`,
          messageId: localId,
          idx: 0,
          type: 'text',
          text,
          createdAt: now,
          updatedAt: now,
        });
      }
      attachments.forEach((file, index) => {
        parts.push({
          id: `localpart:${cmid}:${index + 1}`,
          messageId: localId,
          idx: parts.length,
          type: 'file',
          ...file,
          createdAt: now,
          updatedAt: now,
        });
      });
      const local: Message = {
        id: localId,
        agentId,
        sessionId: null,
        role: 'user',
        status: 'queued',
        clientMessageId: cmid,
        error: null,
        usage: null,
        createdAt: now,
        completedAt: null,
        parts,
      };
      set((s) => ({
        messages: { ...s.messages, [agentId]: [...(s.messages[agentId] ?? []), local] },
      }));

      try {
        const res = await getApiClient().sendMessage(agentId, {
          clientMessageId: cmid,
          text,
          attachments,
        });
        set((s) => ({
          messages: {
            ...s.messages,
            [agentId]: mergeMessage(s.messages[agentId] ?? [], res.message),
          },
        }));
      } catch (err) {
        if (err instanceof ApiError && err.isNetworkError) {
          const item: OutboxItem = {
            clientMessageId: cmid,
            agentId,
            text,
            attachments,
            createdAt: now,
            state: 'pending',
            error: null,
          };
          set((s) => ({
            outbox: [...s.outbox.filter((o) => o.clientMessageId !== cmid), item],
          }));
          await outboxPut(item);
          const lang = useSettings.getState().language;
          get().toast(translate(lang, 'chatOfflineQueued'), 'info');
        } else {
          const d = describeApiError(err);
          const message = translate(useSettings.getState().language, d.key);
          set((s) => ({
            messages: {
              ...s.messages,
              [agentId]: (s.messages[agentId] ?? []).map((m) =>
                m.id === localId ? { ...m, status: 'failed', error: message } : m,
              ),
            },
          }));
          get().toast(message, 'error');
        }
      }
    },

    flushOutbox: async () => {
      if (flushInFlight) return;
      flushInFlight = true;
      try {
        const items = get().outbox.filter((o) => o.state !== 'sending');
        for (const item of items) {
          set((s) => ({
            outbox: s.outbox.map((o) =>
              o.clientMessageId === item.clientMessageId ? { ...o, state: 'sending' } : o,
            ),
          }));
          try {
            const res = await getApiClient().sendMessage(item.agentId, {
              clientMessageId: item.clientMessageId,
              text: item.text,
              attachments: item.attachments,
            });
            set((s) => ({
              outbox: s.outbox.filter((o) => o.clientMessageId !== item.clientMessageId),
              messages: {
                ...s.messages,
                [item.agentId]: mergeMessage(s.messages[item.agentId] ?? [], res.message),
              },
            }));
            await outboxDelete(item.clientMessageId);
          } catch (err) {
            if (err instanceof ApiError && err.isNetworkError) {
              set((s) => ({
                outbox: s.outbox.map((o) =>
                  o.clientMessageId === item.clientMessageId ? { ...o, state: 'pending' } : o,
                ),
              }));
              break;
            }
            const d = describeApiError(err);
            const message = translate(useSettings.getState().language, d.key);
            set((s) => ({
              outbox: s.outbox.map((o) =>
                o.clientMessageId === item.clientMessageId
                  ? { ...o, state: 'pending', error: message }
                  : o,
              ),
            }));
          }
        }
      } finally {
        flushInFlight = false;
      }
    },

    discardOutbox: async (clientMessageId) => {
      const item = get().outbox.find((o) => o.clientMessageId === clientMessageId);
      set((s) => ({ outbox: s.outbox.filter((o) => o.clientMessageId !== clientMessageId) }));
      await outboxDelete(clientMessageId);
      if (item) {
        set((s) => ({
          messages: {
            ...s.messages,
            [item.agentId]: (s.messages[item.agentId] ?? []).filter(
              (m) => m.clientMessageId !== clientMessageId,
            ),
          },
        }));
      }
    },

    retryLocalMessage: async (agentId, messageId) => {
      const list = get().messages[agentId] ?? [];
      const message = list.find((m) => m.id === messageId);
      if (!message || !message.clientMessageId) return;
      const cmid = message.clientMessageId;
      const textPart = message.parts.find((p): p is TextPart => p.type === 'text');
      const attachments: FileRef[] = message.parts
        .filter((p) => p.type === 'file')
        .map((p) => ({ path: p.path, name: p.name, mime: p.mime, size: p.size }));
      const item: OutboxItem = {
        clientMessageId: cmid,
        agentId,
        text: textPart?.text ?? '',
        attachments,
        createdAt: message.createdAt,
        state: 'pending',
        error: null,
      };
      set((s) => ({
        messages: {
          ...s.messages,
          [agentId]: (s.messages[agentId] ?? []).map((m) =>
            m.id === messageId ? { ...m, status: 'queued', error: null } : m,
          ),
        },
        outbox: [...s.outbox.filter((o) => o.clientMessageId !== cmid), item],
      }));
      await outboxPut(item);
      await get().flushOutbox();
    },

    retryMessage: async (agentId, messageId) => {
      try {
        const res = await getApiClient().retryMessage(agentId, messageId);
        set((s) => ({
          messages: {
            ...s.messages,
            [agentId]: mergeMessage(s.messages[agentId] ?? [], res.message),
          },
        }));
        const lang = useSettings.getState().language;
        get().toast(translate(lang, 'chatRetrySent'), 'success');
      } catch (err) {
        const d = describeApiError(err);
        get().toast(translate(useSettings.getState().language, d.key), 'error');
      }
    },

    stopAgent: async (agentId, clearQueue = false) => {
      try {
        await getApiClient().stopAgent(agentId, clearQueue);
        const lang = useSettings.getState().language;
        get().toast(translate(lang, clearQueue ? 'chatClearQueueToast' : 'chatStoppedToast'), 'info');
      } catch (err) {
        const d = describeApiError(err);
        get().toast(translate(useSettings.getState().language, d.key), 'error');
      }
    },

    cancelQueueItem: async (agentId, queueId) => {
      try {
        await getApiClient().cancelQueueItem(queueId);
        set((s) => ({
          queue: {
            ...s.queue,
            [agentId]: (s.queue[agentId] ?? []).filter((q) => q.id !== queueId),
          },
        }));
      } catch (err) {
        const d = describeApiError(err);
        get().toast(translate(useSettings.getState().language, d.key), 'error');
      }
    },

    resolveApproval: async (id, decision) => {
      const previous = get().approvals;
      set((s) => ({
        approvals: s.approvals.map((a) =>
          a.id === id
            ? { ...a, status: decision === 'deny' ? 'cancelled' : 'resolved', decision }
            : a,
        ),
      }));
      try {
        const res = await getApiClient().resolveApproval(id, decision);
        set((s) => ({ approvals: s.approvals.map((a) => (a.id === id ? res.approval : a)) }));
        void cacheApprovals(get().approvals);
      } catch (err) {
        set({ approvals: previous });
        const d = describeApiError(err);
        const lang = useSettings.getState().language;
        get().toast(
          err instanceof ApiError && err.status === 409
            ? translate(lang, 'chatApprovalExpired')
            : translate(lang, d.key),
          'error',
        );
      }
    },

    handleEvent: (event) => {
      if (event.type === 'hello') return;
      if (event.seq && event.seq <= get().lastSeq) return;
      if (get().catchingUp) {
        set((s) => ({ pendingEvents: [...s.pendingEvents, event] }));
        return;
      }
      applyEventNow(event);
    },

    catchUp: async () => {
      if (get().catchingUp) return;
      const since = get().lastSeq;
      set({ catchingUp: true, pendingEvents: [] });
      try {
        if (since > 0) {
          const res = await getApiClient().getEvents(since, 500);
          for (const event of res.events) {
            if (event.seq && event.seq <= get().lastSeq) continue;
            applyEventNow(event);
          }
        }
      } catch {
        /* offline: the socket will retry */
      }
      set({ catchingUp: false });
      const pending = [...get().pendingEvents].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
      set({ pendingEvents: [] });
      for (const event of pending) {
        if (event.seq && event.seq <= get().lastSeq) continue;
        applyEventNow(event);
      }
    },

    loadCache: async () => {
      const [agents, approvals, outbox, seq] = await Promise.all([
        loadCachedAgents(),
        loadCachedApprovals(),
        outboxLoad(),
        kvGetJson<number>(LAST_SEQ_KEY, 0),
      ]);
      set({
        agents: sortAgents(agents),
        agentsLoaded: agents.length > 0,
        approvals,
        approvalsLoaded: approvals.length > 0,
        outbox,
        lastSeq: typeof seq === 'number' && Number.isFinite(seq) ? seq : 0,
      });
    },

    reset: () => {
      set({
        agents: [],
        agentsLoaded: false,
        messages: {},
        hasMore: {},
        nextCursor: {},
        messagesLoaded: {},
        messagesLoading: {},
        approvals: [],
        approvalsLoaded: false,
        queue: {},
        statuses: {},
        activeMessageIds: {},
        outbox: [],
        events: [],
        lastSeq: 0,
        catchingUp: false,
        pendingEvents: [],
        toasts: [],
        currentAgentId: null,
      });
    },

    toast: (text, kind = 'info') => {
      const id = randomId(8);
      set((s) => ({ toasts: [...s.toasts.slice(-2), { id, kind, text }] }));
      setTimeout(() => get().dismissToast(id), 3800);
    },

    dismissToast: (id) => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    setCurrentAgent: (id) => set({ currentAgentId: id }),
    setAppActive: (active) => set({ appActive: active }),
  };
});

let flushInFlight = false;

/* ------------------------- selectors & small hooks ----------------------- */

export function useAgent(agentId: string | undefined | null): Agent | undefined {
  return useData((s) => (agentId ? s.agents.find((a) => a.id === agentId) : undefined));
}

export function pendingApprovalsForAgent(agentId: string | undefined | null): Approval[] {
  if (!agentId) return [];
  return useData
    .getState()
    .approvals.filter((a) => a.agentId === agentId && a.status === 'pending');
}

/** Exposed for the chat screen to pick text parts safely. */
export function textOf(part: MessagePart): string {
  return part.type === 'text' || part.type === 'thinking' ? part.text : '';
}

export type { ToolCallPart };
