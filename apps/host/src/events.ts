import type { HostEvent, HostEventType } from '@openbot-mobile/contracts';
import type { Logger } from './logger';
import type { Store } from './store';

export type EventListener = (event: HostEvent) => void;

/**
 * Persists domain events (monotonic seq) and fans them out to live WebSocket clients.
 */
export class EventBus {
  private readonly listeners = new Set<EventListener>();

  constructor(
    private readonly store: Store,
    private readonly logger?: Logger,
  ) {}

  emit(type: Exclude<HostEventType, 'hello'>, data: unknown, agentId?: string | null): HostEvent {
    const ts = new Date().toISOString();
    const resolvedAgentId = agentId ?? undefined;
    const seq = this.store.insertEvent(type, agentId ?? null, data, ts);
    const event: HostEvent = {
      seq,
      type,
      ...(resolvedAgentId ? { agentId: resolvedAgentId } : {}),
      data,
      ts,
    };
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        this.logger?.warn('event listener failed', err);
      }
    }
    if (seq % 500 === 0) {
      try {
        this.store.pruneEvents(5000);
      } catch {
        /* non-fatal */
      }
    }
    return event;
  }

  subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  get subscriberCount(): number {
    return this.listeners.size;
  }
}
