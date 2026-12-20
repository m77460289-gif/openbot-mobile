import Constants from 'expo-constants';

export type BuildChannel = 'dev' | 'preview' | 'release';

const rawChannel = (process.env.EXPO_PUBLIC_BUILD_CHANNEL || '').toLowerCase();

export const BUILD_CHANNEL: BuildChannel =
  rawChannel === 'dev' || rawChannel === 'preview' || rawChannel === 'release'
    ? rawChannel
    : __DEV__
      ? 'dev'
      : 'release';

export const IS_DEV_BUILD = BUILD_CHANNEL === 'dev';
export const IS_PREVIEW_BUILD = BUILD_CHANNEL === 'preview';
export const IS_RELEASE_BUILD = BUILD_CHANNEL === 'release';

/** Diagnostics/logs are only compiled into internal debug builds. */
export const DIAGNOSTICS_ENABLED = IS_DEV_BUILD;

export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';
export const BUILD_NUMBER =
  Constants.nativeBuildVersion ??
  (Constants.expoConfig?.android?.versionCode != null
    ? String(Constants.expoConfig.android.versionCode)
    : '');
