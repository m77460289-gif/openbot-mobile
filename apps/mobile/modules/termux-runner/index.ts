import { requireOptionalNativeModule } from 'expo';

export interface TermuxCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  err: number;
  errmsg: string;
}

export interface TermuxRunnerNativeModule {
  isTermuxInstalled(): boolean;
  hasTermuxPermission(): boolean;
  openTermux(): void;
  openAppSettings(): void;
  runTermuxCommand(
    script: string,
    timeoutMs?: number,
    label?: string,
    description?: string,
  ): Promise<TermuxCommandResult>;
  setSecureFlag(enabled: boolean): void;
}

let native: TermuxRunnerNativeModule | null = null;
try {
  native = requireOptionalNativeModule<TermuxRunnerNativeModule>('TermuxRunner');
} catch {
  native = null;
}

export function isNativeAvailable(): boolean {
  return native !== null;
}

function requireNative(): TermuxRunnerNativeModule {
  if (!native) {
    throw new Error('Native module TermuxRunner is unavailable (Expo Go does not include it)');
  }
  return native;
}

export function isTermuxInstalled(): boolean {
  if (!native) return false;
  try {
    return native.isTermuxInstalled();
  } catch {
    return false;
  }
}

export function hasTermuxPermission(): boolean {
  if (!native) return false;
  try {
    return native.hasTermuxPermission();
  } catch {
    return false;
  }
}

export function openTermux(): void {
  requireNative().openTermux();
}

export function openAppSettings(): void {
  requireNative().openAppSettings();
}

export function runTermuxCommand(
  script: string,
  timeoutMs?: number,
  label?: string,
  description?: string,
): Promise<TermuxCommandResult> {
  return requireNative().runTermuxCommand(script, timeoutMs, label, description);
}

export function setSecureFlag(enabled: boolean): void {
  if (!native) return;
  try {
    native.setSecureFlag(enabled);
  } catch {
    /* non-fatal: Expo Go / missing activity */
  }
}
