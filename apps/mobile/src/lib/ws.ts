import type { HostEvent } from '@openbot-mobile/contracts';
import { normalizeHostUrl } from '@openbot-mobile/contracts';
import type { ConnStatus } from './types';

export interface HostSocketCallbacks {
  onEvent: (event: HostEvent) => void;
  onStatus: (status: ConnStatus, detail?: string) => void;
  onOpen?: () => void;
}

const MAX_BACKOFF_MS = 15_000;
const PING_INTERVAL_MS = 20_000;
const STALE_AFTER_MS = 55_000;

/**
 * WebSocket client with exponential backoff, heartbeat and a token query param
 * (React Native WebSocket implementations vary in header support).
 */
export class HostSocket {
  private ws: WebSocket | null = null;
  private attempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastMessageAt = 0;
  private closedByUser = false;
  private connecting = false;
  private readonly url: string;

  constructor(
    baseUrl: string,
    private readonly token: string,
    private readonly callbacks: HostSocketCallbacks,
  ) {
    const httpUrl = normalizeHostUrl(baseUrl);
    this.url = `${httpUrl.replace(/^http/i, 'ws')}/v1/ws?token=${encodeURIComponent(token)}`;
  }

  connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    if (this.connecting) return;
    this.closedByUser = false;
    this.connecting = true;
    this.callbacks.onStatus(this.attempts === 0 ? 'connecting' : 'reconnecting');
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      this.connecting = false;
      this.scheduleReconnect();
      return;
    }
    this.ws = socket;

    socket.onopen = () => {
      this.connecting = false;
      this.attempts = 0;
      this.lastMessageAt = Date.now();
      this.callbacks.onStatus('connected');
      this.startHeartbeat();
      try {
        this.callbacks.onOpen?.();
      } catch {
        /* ignore */
      }
    };

    socket.onmessage = (message) => {
      this.lastMessageAt = Date.now();
      try {
        const data = JSON.parse(typeof message.data === 'string' ? message.data : String(message.data));
        if (data && data.type && data.type !== 'pong') {
          this.callbacks.onEvent(data as HostEvent);
        }
      } catch {
        /* ignore malformed frames */
      }
    };

    socket.onerror = () => {
      // onclose will handle reconnection; nothing to do here.
    };

    socket.onclose = () => {
      this.connecting = false;
      this.stopHeartbeat();
      if (this.ws === socket) this.ws = null;
      if (this.closedByUser) {
        this.callbacks.onStatus('idle');
        return;
      }
      this.callbacks.onStatus('reconnecting');
      this.scheduleReconnect();
    };
  }

  /** Force a reconnect attempt (e.g. when the app returns to the foreground). */
  reconnectNow(): void {
    if (this.closedByUser) return;
    this.attempts = 0;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    this.clearReconnectTimer();
    this.connect();
  }

  close(): void {
    this.closedByUser = true;
    this.clearReconnectTimer();
    this.stopHeartbeat();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    this.connecting = false;
    this.callbacks.onStatus('idle');
  }

  private scheduleReconnect(): void {
    if (this.closedByUser) return;
    this.clearReconnectTimer();
    this.attempts += 1;
    const base = Math.min(MAX_BACKOFF_MS, 700 * 2 ** Math.min(this.attempts, 5));
    const delay = base + Math.floor(Math.random() * 400);
    this.callbacks.onStatus('reconnecting');
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastMessageAt > STALE_AFTER_MS) {
        // The socket is silently dead (doze, network change). Force a reconnect.
        try {
          this.ws.close();
        } catch {
          /* ignore */
        }
        return;
      }
      try {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      } catch {
        /* ignore */
      }
    }, PING_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
