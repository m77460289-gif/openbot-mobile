import type { ApprovalMode, FileRef } from '@openbot-mobile/contracts';
import type { Language } from './i18n';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface Settings {
  language: Language;
  theme: ThemeMode;
  notifications: boolean;
  defaultApprovalMode: ApprovalMode;
  /** Automatically start the local host when the app opens and it is unreachable. */
  autoStartHost: boolean;
}

export interface StoredConnection {
  url: string;
  token: string;
  name?: string;
}

export type ConnStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'offline';

export interface OutboxItem {
  clientMessageId: string;
  agentId: string;
  text: string;
  attachments: FileRef[];
  createdAt: string;
  state: 'pending' | 'sending';
  error?: string | null;
}

/** Result of handing a Composer message to the data store. */
export type SendOutcome = 'sent' | 'queued' | 'failed';

export interface ToastItem {
  id: string;
  kind: 'info' | 'success' | 'error';
  text: string;
}

export interface PickedFile {
  uri: string;
  name: string;
  mimeType?: string | null;
  size?: number | null;
}
