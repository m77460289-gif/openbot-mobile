import type { AgentStatus } from '@openbot-mobile/contracts';
import type { Palette } from './theme';
import type { ConnStatus } from './types';

export const CONN_KEY: Record<ConnStatus, string> = {
  idle: 'statusIdle',
  connecting: 'statusConnecting',
  connected: 'statusConnected',
  reconnecting: 'statusReconnecting',
  offline: 'statusOffline',
};

export function connColor(status: ConnStatus, palette: Palette): string {
  switch (status) {
    case 'connected':
      return palette.success;
    case 'connecting':
    case 'reconnecting':
      return palette.warning;
    case 'offline':
      return palette.danger;
    default:
      return palette.textFaint;
  }
}

export const AGENT_STATUS_KEY: Record<AgentStatus, string> = {
  idle: 'agentStatusIdle',
  queued: 'agentStatusQueued',
  running: 'agentStatusRunning',
  waiting_approval: 'agentStatusWaitingApproval',
  error: 'agentStatusError',
};

export function agentStatusColor(status: AgentStatus, palette: Palette): string {
  switch (status) {
    case 'running':
      return palette.accent;
    case 'queued':
      return palette.warning;
    case 'waiting_approval':
      return palette.warning;
    case 'error':
      return palette.danger;
    default:
      return palette.textFaint;
  }
}
