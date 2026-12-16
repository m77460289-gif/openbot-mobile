import * as SecureStore from 'expo-secure-store';
import type { StoredConnection } from './types';

const CONNECTION_KEY = 'openbot.connection.v1';

export async function saveConnection(conn: StoredConnection): Promise<void> {
  try {
    await SecureStore.setItemAsync(CONNECTION_KEY, JSON.stringify(conn));
  } catch {
    /* secure store can fail on unsupported devices; connection still lives in memory */
  }
}

export async function loadConnection(): Promise<StoredConnection | null> {
  try {
    const raw = await SecureStore.getItemAsync(CONNECTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredConnection>;
    if (typeof parsed.url !== 'string' || typeof parsed.token !== 'string') return null;
    if (!parsed.url || !parsed.token) return null;
    return {
      url: parsed.url,
      token: parsed.token,
      ...(typeof parsed.name === 'string' && parsed.name ? { name: parsed.name } : {}),
    };
  } catch {
    return null;
  }
}

export async function clearConnection(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(CONNECTION_KEY);
  } catch {
    /* ignore */
  }
}
