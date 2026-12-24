import { useCallback } from 'react';
import { Alert, Linking } from 'react-native';
import { useSettings } from '../store/settings';
import { useSession } from '../store/session';
import { useData } from '../store/data';
import { translate, type Language } from './i18n';
import {
  ALLOW_EXTERNAL_APPS_COMMANDS,
  describeHostStartError,
  type HostStartErrorAction,
} from './hostControl';
import {
  HostSetupError,
  checkHostSetup,
  redactSetupOutput,
  requestTermuxPermission,
  tailLines,
} from './hostSetup';
import { openAppSettings, openTermux } from '../../modules/termux-runner';

function openFdroidTermux(): void {
  Linking.openURL('https://f-droid.org/packages/com.termux/').catch(() => {});
}

function openTermuxSafe(): void {
  try {
    openTermux();
  } catch {
    openFdroidTermux();
  }
}

function openSettingsSafe(): void {
  try {
    openAppSettings();
  } catch {
    /* ignore */
  }
}

function showHostStartError(err: unknown, lang: Language): void {
  const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);
  const code = err instanceof HostSetupError ? err.code : 'unknown';
  const info = describeHostStartError(code);
  let message = t(info.messageKey);
  if (info.showCommands) {
    message += `\n\n${ALLOW_EXTERNAL_APPS_COMMANDS}`;
  }
  if (info.showDetail && err instanceof HostSetupError) {
    const detail = err.stderr
      ? tailLines(err.stderr)
      : err.message && !err.code.startsWith('ERR_') && err.code !== err.message
        ? redactSetupOutput(err.message)
        : '';
    if (detail) message += `\n\n${detail}`;
  }

  const actions: HostStartErrorAction[] = [];
  if (info.action) actions.push(info.action);
  const runAction = (action: HostStartErrorAction) => {
    if (action === 'install-termux') openFdroidTermux();
    else if (action === 'app-settings') openSettingsSafe();
    else openTermuxSafe();
  };
  const buttons: Array<{ text: string; style?: 'cancel' | 'default'; onPress?: () => void }> = [
    { text: t('cancel'), style: 'cancel' },
  ];
  for (const action of actions) {
    buttons.push({
      text:
        action === 'install-termux'
          ? t('autoSetupInstallTermux')
          : action === 'app-settings'
            ? t('autoSetupOpenSettings')
            : t('autoSetupOpenTermux'),
      onPress: () => runAction(action),
    });
  }
  if (actions.length === 0) {
    Alert.alert(t('hostStartFailedTitle'), message, [{ text: t('ok') }]);
    return;
  }
  Alert.alert(t('hostStartFailedTitle'), message, buttons);
}

/**
 * Manual start-host flow shared by the offline banners and Settings:
 * request Termux RUN_COMMAND permission if needed, then start the installed
 * local host, reconnect, and surface translated errors with follow-up actions.
 */
export function useHostStart() {
  const lang = useSettings((s) => s.language);
  const hostStarting = useSession((s) => s.hostStarting);

  const start = useCallback(async () => {
    const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);
    if (useSession.getState().hostStarting) return;
    const check = checkHostSetup();
    if (!check.ok) {
      if (check.reason === 'native-unavailable') {
        Alert.alert(t('hostStartFailedTitle'), t('autoSetupNativeUnavailable'), [{ text: t('ok') }]);
        return;
      }
      if (check.reason === 'termux-missing') {
        Alert.alert(t('autoSetupTermuxMissingTitle'), t('autoSetupTermuxMissingBody'), [
          { text: t('cancel'), style: 'cancel' },
          { text: t('autoSetupInstallTermux'), onPress: openFdroidTermux },
        ]);
        return;
      }
      const granted = await requestTermuxPermission();
      if (!granted) {
        Alert.alert(t('autoSetupPermissionTitle'), t('autoSetupPermissionBody'), [
          { text: t('cancel'), style: 'cancel' },
          { text: t('autoSetupOpenSettings'), onPress: openSettingsSafe },
        ]);
        return;
      }
    }
    try {
      const started = await useSession.getState().startHost();
      if (started) {
        useData.getState().toast(t('hostStartSuccess'), 'success');
      }
    } catch (err) {
      showHostStartError(err, lang);
    }
  }, [lang]);

  return { hostStarting, start };
}
