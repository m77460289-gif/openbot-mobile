import { create } from 'zustand';
import { normalizeHostUrl, type InfoResponse } from '@openbot-mobile/contracts';
import { ApiClient } from '../lib/api';
import { getApiClient, setApiClient } from '../lib/client';
import { clearConnection, loadConnection, saveConnection } from '../lib/connection';
import { clearHostData } from '../lib/db';
import { HostSocket } from '../lib/ws';
import { useData } from './data';
import type { ConnStatus, StoredConnection } from '../lib/types';

let socket: HostSocket | null = null;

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
      useSession.setState({ status, statusDetail: detail ?? null });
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
  bootstrap: () => Promise<void>;
  connect: (input: StoredConnection) => Promise<InfoResponse>;
  disconnect: () => Promise<void>;
  reconnect: () => void;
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
    try {
      const info = await getApiClient().info();
      set({ info });
    } catch (err) {
      set({
        status: 'offline',
        statusDetail: err instanceof Error ? err.message : null,
      });
    }
    startSocket(normalized);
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
