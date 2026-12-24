import { create } from 'zustand';
import { normalizeHostUrl, type InfoResponse } from '@openbot-mobile/contracts';
import { ApiClient } from '../lib/api';
import { getApiClient, setApiClient } from '../lib/client';
import { clearConnection, loadConnection, saveConnection } from '../lib/connection';
import { clearHostData } from '../lib/db';
import { isLocalHostUrl } from '../lib/hostControl';
import { HostSetupError, checkHostSetup, runHostStart } from '../lib/hostSetup';
import { HostSocket } from '../lib/ws';
import { useData } from './data';
import { useSettings } from './settings';
import type { ConnStatus, StoredConnection } from '../lib/types';

let socket: HostSocket | null = null;
const AUTO_START_COOLDOWN_MS = 20_000;

function stopSocket(): void {
  if (socket) {
    socket.close();
    socket = null;
  }
}

function startSocket(conn: StoredConnection): void {
  stopSocket();
  socket = new HostSocket(conn.url, conn.token, {
    onStatus: (status, detail) => {
      useSession.setState(
        status === 'connected'
          ? { status, statusDetail: detail ?? null, lastAutoStartAt: 0 }
          : { status, statusDetail: detail ?? null },
      );
      if (status === 'connected') {
        const data = useData.getState();
        void data.catchUp().then(() => data.flushOutbox());
        void data.refreshAgents();
        void data.refreshApprovals();
      }
    },
    onEvent: (event) => {
      useData.getState().handleEvent(event);
    },
  });
  socket.connect();
}

interface SessionState {
  connection: StoredConnection | null;
  status: ConnStatus;
  statusDetail: string | null;
  info: InfoResponse | null;
  bootstrapped: boolean;
  connecting: boolean;
  hostStarting: boolean;
  lastAutoStartAt: number;
  bootstrap: () => Promise<void>;
  connect: (input: StoredConnection) => Promise<InfoResponse>;
  disconnect: () => Promise<void>;
  reconnect: () => void;
  startHost: (options?: { auto?: boolean }) => Promise<boolean>;
  refreshInfo: () => Promise<{ info: InfoResponse } | { error: unknown }>;
  setStatus: (status: ConnStatus, detail?: string | null) => void;
}

export const useSession = create<SessionState>((set, get) => ({
  connection: null,
  status: 'idle',
  statusDetail: null,
  info: null,
  bootstrapped: false,
  connecting: false,
  hostStarting: false,
  lastAutoStartAt: 0,

  bootstrap: async () => {
    if (get().bootstrapped) return;
    const conn = await loadConnection();
    if (!conn) {
      set({ bootstrapped: true });
      return;
    }
    const url = normalizeHostUrl(conn.url);
    const normalized: StoredConnection = { ...conn, url };
    setApiClient(new ApiClient(url, conn.token));
    set({ connection: normalized, status: 'connecting', bootstrapped: true });
    await useData.getState().loadCache();
    let initialError = false;
    try {
      const info = await getApiClient().info();
      set({ info });
    } catch (err) {
      initialError = true;
      set({
        status: 'offline',
        statusDetail: err instanceof Error ? err.message : null,
      });
    }
    startSocket(normalized);
    // Local host unreachable on launch: try to start it in Termux silently.
    if (initialError && isLocalHostUrl(url)) {
      void get().startHost({ auto: true }).catch(() => {});
    }
  },

  connect: async (input) => {
    const url = normalizeHostUrl(input.url);
    const token = input.token.trim();
    const api = new ApiClient(url, token);
    set({ connecting: true });
    try {
      const info = await api.info();
      const previous = get().connection;
      const switching = !previous || previous.url !== url || previous.token !== token;
      if (switching) {
        useData.getState().reset();
        await clearHostData();
      }
      setApiClient(api);
      const conn: StoredConnection = {
        url,
        token,
        ...(input.name?.trim() || info.name ? { name: input.name?.trim() || info.name } : {}),
      };
      await saveConnection(conn);
      set({
        connection: conn,
        info,
        status: 'connecting',
        statusDetail: null,
        connecting: false,
        bootstrapped: true,
        lastAutoStartAt: 0,
      });
      await useData.getState().loadCache();
      startSocket(conn);
      return info;
    } catch (err) {
      set({ connecting: false });
      throw err;
    }
  },

  disconnect: async () => {
    stopSocket();
    await clearConnection();
    setApiClient(null);
    set({
      connection: null,
      status: 'idle',
      statusDetail: null,
      info: null,
      lastAutoStartAt: 0,
    });
    useData.getState().reset();
    await clearHostData();
  },

  reconnect: () => {
    if (socket) {
      socket.reconnectNow();
      return;
    }
    const conn = get().connection;
    if (conn) startSocket(conn);
  },

  startHost: async (options) => {
    const auto = options?.auto === true;
    if (get().hostStarting) return false;
    const conn = get().connection;
    if (!conn || !isLocalHostUrl(conn.url)) return false;
    if (auto) {
      if (!useSettings.getState().autoStartHost) return false;
      if (get().status === 'connected') return false;
      const now = Date.now();
      if (now - get().lastAutoStartAt < AUTO_START_COOLDOWN_MS) return false;
      if (!checkHostSetup().ok) return false;
      set({ lastAutoStartAt: now });
      // The host may simply have been unreachable from the socket; skip the
      // Termux command when HTTP already answers.
      try {
        const info = await getApiClient().info();
        set({ info });
        get().reconnect();
        return true;
      } catch {
        /* unreachable — start the installed host below */
      }
      if (get().hostStarting) return false;
      const current = get().connection;
      if (!current || !isLocalHostUrl(current.url)) return false;
    }
    set({ hostStarting: true });
    try {
      await runHostStart();
      const refreshed = await get().refreshInfo();
      get().reconnect();
      if ('error' in refreshed) {
        throw new HostSetupError('host_start_unreachable', 'host_start_unreachable');
      }
      return true;
    } finally {
      set({ hostStarting: false });
    }
  },

  refreshInfo: async () => {
    try {
      const info = await getApiClient().info();
      set({ info });
      return { info };
    } catch (err) {
      set({
        status: get().status === 'connected' ? 'reconnecting' : get().status,
        statusDetail: err instanceof Error ? err.message : null,
      });
      return { error: err };
    }
  },

  setStatus: (status, detail = null) => set({ status, statusDetail: detail }),
}));
