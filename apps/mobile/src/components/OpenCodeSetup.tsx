import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Button, Card } from './ui';
import { Text } from './Text';
import { useSettings } from '../store/settings';
import { useData } from '../store/data';
import { translate, formatNumber } from '../lib/i18n';
import { monoFont, radius, spacing, usePalette } from '../lib/theme';
import { checkHostSetup, redactSetupOutput } from '../lib/hostSetup';
import { autoTextStyle, isolate, isolateLtr as l } from '../lib/bidi';
import { openAppSettings, openTermux } from '../../modules/termux-runner';
import {
  OpenCodeSetupError,
  requestTermuxPermission,
  runOpenCodeCheck,
  runOpenCodeInstall,
  type OpenCodeDetection,
} from '../lib/opencodeSetup';

type Busy = 'idle' | 'checking' | 'installing';

interface SetupState {
  detection: OpenCodeDetection;
  action: 'check' | 'install';
  already?: boolean;
}

interface SetupError {
  message: string;
  detail?: string;
  commands?: string[];
}

const METHODS = [
  {
    key: 'pkg',
    titleKey: 'opencodeMethodPkgTitle',
    bodyKey: 'opencodeMethodPkgBody',
    command: 'pkg update && pkg install -y opencode',
  },
  {
    key: 'apt',
    titleKey: 'opencodeMethodAptTitle',
    bodyKey: 'opencodeMethodAptBody',
    command: 'apt update && apt install -y opencode',
  },
  {
    key: 'deb',
    titleKey: 'opencodeMethodDebTitle',
    bodyKey: 'opencodeMethodDebBody',
    command: 'pkg update && apt-get download opencode && pkg install -y ./opencode_*.deb',
  },
] as const;

export function OpenCodeSetup() {
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);
  const [busy, setBusy] = useState<Busy>('idle');
  const [state, setState] = useState<SetupState | null>(null);
  const [error, setError] = useState<SetupError | null>(null);

  const ensureReady = async (): Promise<boolean> => {
    const check = checkHostSetup();
    if (check.ok) return true;
    if (check.reason === 'native-unavailable') {
      Alert.alert(t('opencodeTitle'), t('autoSetupNativeUnavailable'));
      return false;
    }
    if (check.reason === 'termux-missing') {
      Alert.alert(t('autoSetupTermuxMissingTitle'), t('autoSetupTermuxMissingBody'), [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('autoSetupInstallTermux'),
          onPress: () => {
            Linking.openURL('https://f-droid.org/packages/com.termux/').catch(() => {});
          },
        },
      ]);
      return false;
    }
    const granted = await requestTermuxPermission();
    if (!granted) {
      Alert.alert(t('autoSetupPermissionTitle'), t('autoSetupPermissionBody'), [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('autoSetupOpenSettings'),
          onPress: () => {
            try {
              openAppSettings();
            } catch {
              /* ignore */
            }
          },
        },
      ]);
      return false;
    }
    return true;
  };

  const describeError = (err: unknown, action: 'check' | 'install'): SetupError => {
    const fallback = action === 'install' ? t('opencodeInstallFailed') : t('opencodeCheckFailed');
    if (!(err instanceof OpenCodeSetupError)) return { message: fallback };
    let message = fallback;
    if (err.code === 'termux_missing' || err.code === 'ERR_TERMUX_NOT_INSTALLED') {
      message = t('autoSetupTermuxMissingBody');
    } else if (err.code === 'termux_permission_missing' || err.code === 'ERR_TERMUX_PERMISSION') {
      message = t('autoSetupPermissionBody');
    } else if (err.code === 'termux_external_apps') {
      message = t('autoSetupExternalAppsBody');
    } else if (err.code === 'ERR_TERMUX_TIMEOUT') {
      message = t('opencodeTimeout');
    } else if (err.code === 'pkg-not-found') {
      message = t('opencodePkgMissing');
    } else if (err.code.startsWith('pkg-install-failed') || err.code === 'verify-failed-after-install') {
      message = `${fallback}: ${t('opencodeInstallFailedHint')}`;
    } else if (!err.code.startsWith('ERR_') && err.message && err.code !== 'opencode_scan_invalid') {
      message = `${fallback} (${isolate(redactSetupOutput(err.message))})`;
    }
    return {
      message,
      detail: err.stderr ? redactSetupOutput(err.stderr) : undefined,
      commands:
        err.code === 'termux_external_apps'
          ? ["echo 'allow-external-apps=true' >> ~/.termux/termux.properties", 'termux-reload-settings']
          : undefined,
    };
  };

  const check = async () => {
    setError(null);
    if (!(await ensureReady())) return;
    setBusy('checking');
    try {
      const detection = await runOpenCodeCheck();
      setState({ detection, action: 'check' });
    } catch (err) {
      setState(null);
      setError(describeError(err, 'check'));
    } finally {
      setBusy('idle');
    }
  };

  const executeInstall = async () => {
    setError(null);
    setBusy('installing');
    try {
      const result = await runOpenCodeInstall();
      setState({ detection: result.detection, action: 'install', already: result.already });
    } catch (err) {
      setState(null);
      setError(describeError(err, 'install'));
    } finally {
      setBusy('idle');
    }
  };

  const install = async () => {
    setError(null);
    if (!(await ensureReady())) return;
    Alert.alert(t('opencodeConfirmTitle'), t('opencodeConfirmBody'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('opencodeConfirmStart'), onPress: () => void executeInstall() },
    ]);
  };

  const running = busy !== 'idle';
  const detection = state?.detection ?? null;
  const found = detection?.found === true;

  const methodLabel = (method: string | null) => {
    if (method === 'termux-pkg') return t('opencodeMethodTermuxPkg');
    if (method === 'path') return l(t('opencodeMethodPath'));
    if (method === 'filesystem') return t('opencodeMethodFilesystem');
    return method ? l(method) : '—';
  };

  const reasonLabel = (reason: string) => {
    if (reason === 'version-marker-missing') return t('opencodeReasonVersionMarker');
    if (reason === 'help-marker-missing') return t('opencodeReasonHelpMarker');
    if (reason === 'acp-marker-missing') return t('opencodeReasonAcpMarker');
    if (reason === 'version-timeout') return t('opencodeReasonVersionTimeout');
    if (reason === 'help-timeout') return t('opencodeReasonHelpTimeout');
    if (reason === 'not-executable') return t('opencodeReasonNotExecutable');
    if (reason === 'not-a-file') return t('opencodeReasonNotFile');
    const exit = /^(version|help)-exit-(-?\d+)$/.exec(reason);
    if (exit) return t('opencodeReasonExit', { flag: `--${exit[1]}`, code: exit[2] });
    return reason;
  };

  return (
    <Card style={{ marginBottom: spacing.lg }}>
      <View style={styles.header}>
        <View style={[styles.iconWrap, { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder }]}>
          <Ionicons name="terminal-outline" size={20} color={palette.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text size={15.5} weight="bold">
            {t('opencodeTitle')}
          </Text>
          <Text size={12.5} color={palette.textMuted} style={{ lineHeight: 20, marginTop: 4 }}>
            {t('opencodeBody')}
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        <Button
          title={busy === 'checking' ? t('opencodeChecking') : t('opencodeCheckButton')}
          icon="search-outline"
          variant="secondary"
          fullWidth
          loading={busy === 'checking'}
          disabled={running}
          onPress={() => void check()}
        />
        <Button
          title={busy === 'installing' ? t('opencodeInstalling') : t('opencodeInstallButton')}
          icon="cloud-download-outline"
          fullWidth
          loading={busy === 'installing'}
          disabled={running}
          onPress={() => void install()}
        />
      </View>

      {running ? (
        <View style={[styles.note, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
          <Ionicons name="hourglass-outline" size={16} color={palette.accent} />
          <Text size={12.5} color={palette.textMuted} style={{ flex: 1, lineHeight: 20 }}>
            {busy === 'installing' ? t('opencodeInstalling') : t('opencodeChecking')}
            {'\n'}
            {t('opencodeBusyNote')}
          </Text>
        </View>
      ) : null}

      {error ? (
        <View style={[styles.errorBox, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}>
          <Ionicons name="alert-circle" size={17} color={palette.danger} />
          <View style={{ flex: 1 }}>
            <Text
              size={13}
              color={palette.danger}
              style={[
                { lineHeight: 20 },
                autoTextStyle(error.message, lang === 'fa' ? 'rtl' : 'ltr'),
              ]}
            >
              {error.message}
            </Text>
            {error.commands
              ? error.commands.map((command) => (
                  <View
                    key={command}
                    style={[styles.command, { backgroundColor: palette.codeBg, borderColor: palette.border }]}
                  >
                    <Text
                      size={11.5}
                      color={palette.codeText}
                      style={styles.commandText}
                      align="left"
                      selectable
                    >
                      {command}
                    </Text>
                  </View>
                ))
              : null}
            {error.detail ? (
              <Text size={11} color={palette.danger} style={styles.errorDetail} align="left" selectable>
                {error.detail}
              </Text>
            ) : null}
            <Text size={11.5} color={palette.textMuted} style={{ lineHeight: 18, marginTop: 6 }}>
              {t('opencodeManualHint')}
            </Text>
          </View>
        </View>
      ) : null}

      {detection ? (
        <View
          style={[
            styles.resultBox,
            {
              backgroundColor: found ? palette.successSoft : palette.warningSoft,
              borderColor: found ? palette.success : palette.warning,
            },
          ]}
        >
          <Ionicons
            name={found ? 'checkmark-circle' : 'help-circle-outline'}
            size={17}
            color={found ? palette.success : palette.warning}
          />
          <View style={{ flex: 1 }}>
            <Text
              size={13}
              weight="semi"
              color={found ? palette.success : palette.warning}
              style={{ lineHeight: 20 }}
            >
              {found
                ? t('opencodeFoundTitle', { version: detection.version ?? '?' })
                : t('opencodeNotFound')}
            </Text>
            <Text size={11.5} color={palette.textMuted} style={{ lineHeight: 18, marginTop: 3 }}>
              {t('opencodeScanSummary', {
                checked: formatNumber(detection.checked, lang),
                rejected: formatNumber(detection.rejectedCount, lang),
              })}
            </Text>
            {found && detection.path ? (
              <Text
                size={10.5}
                color={palette.textMuted}
                style={styles.monoLine}
                align="left"
                selectable
              >
                {detection.path}
              </Text>
            ) : null}
            {found ? (
              <Text size={11.5} color={palette.textMuted} style={{ lineHeight: 18, marginTop: 3 }}>
                {`${t('opencodeMethodLabel')}: ${methodLabel(detection.method)}`}
                {detection.packageVersion ? ` · ${t('opencodePackageLabel')}: ${l(detection.packageVersion)}` : ''}
              </Text>
            ) : null}
            {state?.action === 'install' ? (
              <Text size={11.5} color={found ? palette.success : palette.danger} style={{ lineHeight: 18, marginTop: 3 }}>
                {state.already ? t('opencodeAlreadyInstalled') : found ? t('opencodeInstalled') : ''}
              </Text>
            ) : null}
            {detection.rejected.length > 0 ? (
              <View style={styles.rejected}>
                <Text size={11} weight="semi" color={palette.textMuted}>
                  {t('opencodeRejectedTitle')}
                </Text>
                {detection.rejected.slice(0, 8).map((item) => (
                  <View key={`${item.path}|${item.reason}`} style={styles.rejectedItem}>
                    <Text
                      size={10.5}
                      color={palette.textFaint}
                      style={styles.rejectedPath}
                      align="left"
                      selectable
                      numberOfLines={2}
                      ellipsizeMode="middle"
                    >
                      {item.path}
                    </Text>
                    <Text size={11} color={palette.textFaint} style={{ lineHeight: 17 }}>
                      {reasonLabel(item.reason)}
                    </Text>
                  </View>
                ))}
                {detection.rejected.length > 8 ? (
                  <Text size={10.5} color={palette.textFaint} style={{ marginTop: 4 }}>
                    {l(`+${formatNumber(detection.rejected.length - 8, lang)}`)}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={[styles.methods, { borderTopColor: palette.border }]}>
        <Text size={13} weight="semi">
          {t('opencodeMethodsTitle')}
        </Text>
        <Text size={11.5} color={palette.textMuted} style={{ lineHeight: 18, marginTop: 4 }}>
          {t('opencodeMethodsBody')}
        </Text>
        {METHODS.map((method) => (
          <View key={method.key} style={styles.method}>
            <Text size={12.5} weight="semi">
              {t(method.titleKey)}
            </Text>
            <Text size={11.5} color={palette.textMuted} style={{ lineHeight: 18, marginTop: 2 }}>
              {t(method.bodyKey)}
            </Text>
            <View style={[styles.command, { backgroundColor: palette.codeBg, borderColor: palette.border }]}>
              <Text size={11.5} color={palette.codeText} style={styles.commandText} align="left" selectable>
                {method.command}
              </Text>
              <Pressable
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('copy')}
                onPress={async () => {
                  await Clipboard.setStringAsync(method.command);
                  useData.getState().toast(t('copied'), 'success');
                }}
              >
                <Ionicons name="copy-outline" size={16} color={palette.textMuted} />
              </Pressable>
            </View>
          </View>
        ))}
        <View style={[styles.methodsNote, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
          <Ionicons name="information-circle-outline" size={15} color={palette.textMuted} />
          <Text size={11} color={palette.textMuted} style={{ flex: 1, lineHeight: 17 }}>
            {t('opencodeMethodsNote')}
          </Text>
        </View>
      </View>

      <View style={styles.links}>
        <Button
          title={t('autoSetupOpenTermux')}
          icon="terminal-outline"
          variant="ghost"
          onPress={() => {
            try {
              openTermux();
            } catch {
              Linking.openURL('https://f-droid.org/packages/com.termux/').catch(() => {});
            }
          }}
          style={{ flex: 1 }}
        />
        <Button
          title={t('autoSetupOpenSettings')}
          icon="settings-outline"
          variant="ghost"
          onPress={() => {
            try {
              openAppSettings();
            } catch {
              /* ignore */
            }
          }}
          style={{ flex: 1 }}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { gap: spacing.sm, marginTop: spacing.md },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    marginTop: spacing.md,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    marginTop: spacing.md,
  },
  resultBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    marginTop: spacing.md,
  },
  rejected: { gap: 2, marginTop: spacing.sm },
  rejectedItem: { marginTop: 5, gap: 1 },
  rejectedPath: {
    fontFamily: monoFont,
    lineHeight: 16,
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  methods: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    gap: 2,
  },
  method: { marginTop: spacing.sm },
  command: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
    marginTop: spacing.xs,
  },
  commandText: {
    fontFamily: monoFont,
    lineHeight: 17,
    flex: 1,
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  monoLine: {
    fontFamily: monoFont,
    lineHeight: 16,
    marginTop: 4,
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  errorDetail: {
    fontFamily: monoFont,
    lineHeight: 17,
    marginTop: 6,
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  methodsNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    marginTop: spacing.md,
  },
  links: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
});
