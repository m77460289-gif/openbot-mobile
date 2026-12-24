import { create } from 'zustand';
import { kvGetJson, kvSetJson } from '../lib/db';
import type { Settings } from '../lib/types';

const SETTINGS_KEY = 'settings.v1';

export const DEFAULT_SETTINGS: Settings = {
  language: 'fa',
  theme: 'system',
  notifications: true,
  defaultApprovalMode: 'ask',
  autoStartHost: true,
};

interface SettingsState extends Settings {
  loaded: boolean;
  load: () => Promise<void>;
  update: (patch: Partial<Settings>) => Promise<void>;
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...DEFAULT_SETTINGS,
  loaded: false,

  load: async () => {
    const stored = await kvGetJson<Partial<Settings>>(SETTINGS_KEY, {});
    const merged: Settings = {
      language: stored.language === 'en' ? 'en' : 'fa',
      theme:
        stored.theme === 'light' || stored.theme === 'dark' || stored.theme === 'system'
          ? stored.theme
          : DEFAULT_SETTINGS.theme,
      notifications:
        typeof stored.notifications === 'boolean' ? stored.notifications : DEFAULT_SETTINGS.notifications,
      defaultApprovalMode: stored.defaultApprovalMode === 'auto' ? 'auto' : 'ask',
      autoStartHost:
        typeof stored.autoStartHost === 'boolean' ? stored.autoStartHost : DEFAULT_SETTINGS.autoStartHost,
    };
    set({ ...merged, loaded: true });
  },

  update: async (patch) => {
    const next: Settings = {
      language: patch.language ?? get().language,
      theme: patch.theme ?? get().theme,
      notifications: patch.notifications ?? get().notifications,
      defaultApprovalMode: patch.defaultApprovalMode ?? get().defaultApprovalMode,
      autoStartHost: patch.autoStartHost ?? get().autoStartHost,
    };
    set(next);
    await kvSetJson(SETTINGS_KEY, next);
  },
}));
