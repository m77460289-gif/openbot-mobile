import { ApiClient } from './api';

let client: ApiClient | null = null;

export function setApiClient(next: ApiClient | null): void {
  client = next;
}

export function getApiClient(): ApiClient {
  if (!client) throw new Error('Not connected to a host');
  return client;
}

export function hasApiClient(): boolean {
  return client !== null;
}

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export function randomId(length = 20): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return out;
}

/** Client message ids only need to be unique per device; timestamp prefix keeps them sortable. */
export function makeClientMessageId(): string {
  return `cm_${Date.now().toString(36)}_${randomId(10)}`;
}

export function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
