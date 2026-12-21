import { useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card } from './ui';
import { Text } from './Text';
import { useSettings } from '../store/settings';
import { useSession } from '../store/session';
import { useData } from '../store/data';
import { describeApiError } from '../lib/api';
import { translate } from '../lib/i18n';
import { autoTextStyle, isolate } from '../lib/bidi';
import { monoFont, spacing, radius, usePalette } from '../lib/theme';
import {
  HostSetupError,
  checkHostSetup,
  redactSetupOutput,
  requestTermuxPermission,
  runHostSetup,
} from '../lib/hostSetup';
import { openAppSettings, openTermux } from '../../modules/termux-runner';

type Busy = 'idle' | 'running' | 'connecting';

export function AutoHostSetup() {
  const router = useRouter();
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);
  const [busy, setBusy] = useState<Busy>('idle');
  const [error, setError] = useState<{ message: string; detail?: string; commands?: string[] } | null>(null);

  const execute = async () => {
    setError(null);
    setBusy('running');
    try {
      const result = await runHostSetup();
      setBusy('connecting');
      await useSession.getState().connect({
        url: result.pairing.url,
        token: result.pairing.token,
        name: result.pairing.name,
      });
      const data = useData.getState();
      void data.refreshAgents();
      void data.refreshApprovals();
      setBusy('idle');
      router.replace('/(tabs)/agents');
    } catch (err) {
      setBusy('idle');
      if (err instanceof HostSetupError) {
        let message = t('autoSetupFailed');
        if (err.code === 'termux_missing') message = t('autoSetupTermuxMissingBody');
        else if (err.code === 'termux_permission_missing' || err.code === 'ERR_TERMUX_PERMISSION') {
          message = t('autoSetupPermissionBody');
        } else if (err.code === 'termux_external_apps') message = t('autoSetupExternalAppsBody');
        else if (err.code === 'ERR_TERMUX_TIMEOUT') message = t('autoSetupTimeout');
        else if (err.code === 'host_pairing_missing') message = t('autoSetupPairingMissing');
        else if (err.code === 'ERR_TERMUX_NOT_INSTALLED') message = t('autoSetupTermuxMissingBody');
        else if (err.code !== 'host_setup_failed' && err.message && !err.code.startsWith('ERR_')) {
          message = `${t('autoSetupFailed')} (${isolate(redactSetupOutput(err.message))})`;
        }
        setError({
          message,
          detail: err.stderr ? redactSetupOutput(err.stderr) : undefined,
          commands:
            err.code === 'termux_external_apps'
              ? [
                  "echo 'allow-external-apps=true' >> ~/.termux/termux.properties",
                  'termux-reload-settings',
                ]
              : undefined,
        });
      } else {
        const described = describeApiError(err);
        setError({ message: translate(lang, described.key) });
      }
    }
  };

  const start = async () => {
    setError(null);
    const check = checkHostSetup();
    if (!check.ok) {
      if (check.reason === 'native-unavailable') {
        Alert.alert(t('autoSetupTitle'), t('autoSetupNativeUnavailable'));
        return;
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
        return;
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
        return;
      }
    }
    Alert.alert(t('autoSetupConfirmTitle'), t('autoSetupConfirmBody'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('autoSetupConfirmStart'), onPress: () => void execute() },
    ]);
  };

  const running = busy !== 'idle';

  return (
    <Card style={{ marginBottom: spacing.lg }}>
      <View style={styles.header}>
        <View style={[styles.iconWrap, { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder }]}>
          <Ionicons name="rocket-outline" size={20} color={palette.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text size={15.5} weight="bold">
            {t('autoSetupTitle')}
          </Text>
          <Text size={12.5} color={palette.textMuted} style={{ lineHeight: 20, marginTop: 4 }}>
            {t('autoSetupBody')}
          </Text>
        </View>
      </View>

      {running ? (
        <View style={[styles.note, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
          <Ionicons name="hourglass-outline" size={16} color={palette.accent} />
          <Text size={12.5} color={palette.textMuted} style={{ flex: 1, lineHeight: 20 }}>
            {busy === 'connecting' ? t('autoSetupConnecting') : t('autoSetupRunning')}
            {'\n'}
            {t('autoSetupStepNote')}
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
                      style={{ fontFamily: monoFont, lineHeight: 17, writingDirection: 'ltr', textAlign: 'left' }}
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
              {t('autoSetupManualHint')}
            </Text>
          </View>
        </View>
      ) : null}

      <Button
        title={running ? (busy === 'connecting' ? t('autoSetupConnecting') : t('autoSetupRunning')) : t('autoSetupButton')}
        icon="flash-outline"
        size="lg"
        fullWidth
        loading={running}
        disabled={running}
        onPress={() => void start()}
        style={{ marginTop: spacing.md }}
      />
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
  errorDetail: {
    fontFamily: monoFont,
    lineHeight: 17,
    marginTop: 6,
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  links: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  command: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
    marginTop: spacing.sm,
  },
});
