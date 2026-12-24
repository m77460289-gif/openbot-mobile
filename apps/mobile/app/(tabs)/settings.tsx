import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Screen } from '../../src/components/Screen';
import { Header } from '../../src/components/Header';
import { OpenCodeSetup } from '../../src/components/OpenCodeSetup';
import { Text } from '../../src/components/Text';
import {
  Button,
  Card,
  Divider,
  ListRow,
  SectionTitle,
  Segmented,
  Sheet,
  Spinner,
  SwitchRow,
} from '../../src/components/ui';
import { useSettings } from '../../src/store/settings';
import { useSession } from '../../src/store/session';
import { useData } from '../../src/store/data';
import { clearAllCache } from '../../src/lib/db';
import { APP_VERSION, DIAGNOSTICS_ENABLED } from '../../src/lib/build';
import { describeApiError } from '../../src/lib/api';
import { isLocalHostUrl } from '../../src/lib/hostControl';
import { useHostStart } from '../../src/lib/useHostStart';
import { requestNotificationPermission } from '../../src/lib/notifications';
import { translate } from '../../src/lib/i18n';
import { autoTextStyle, isolateLtr as l } from '../../src/lib/bidi';
import { CONN_KEY, connColor } from '../../src/lib/status';
import { monoFont, radius, spacing, usePalette } from '../../src/lib/theme';
import type { Language } from '../../src/lib/i18n';
import type { ThemeMode } from '../../src/lib/types';
import type { ApprovalMode } from '@openbot-mobile/contracts';

function maskToken(token: string): string {
  if (token.length <= 12) return '••••••';
  return `${token.slice(0, 5)}…${token.slice(-4)}`;
}

export default function SettingsScreen() {
  const router = useRouter();
  const palette = usePalette();
  const settings = useSettings();
  const lang = settings.language;
  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => translate(lang, key, params),
    [lang],
  );

  const connection = useSession((s) => s.connection);
  const status = useSession((s) => s.status);
  const info = useSession((s) => s.info);
  const outboxCount = useData((s) => s.outbox.length);
  const localHost = connection ? isLocalHostUrl(connection.url) : false;
  const { hostStarting, start: startHost } = useHostStart();

  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<
    { ok: true; version: string } | { ok: false; errorKey: string } | null
  >(null);
  const [rotateOpen, setRotateOpen] = useState(false);

  const checkConnection = async () => {
    setChecking(true);
    setCheckResult(null);
    const result = await useSession.getState().refreshInfo();
    setChecking(false);
    if ('info' in result) {
      setCheckResult({ ok: true, version: result.info.version });
      void useData.getState().refreshAgents();
    } else {
      setCheckResult({ ok: false, errorKey: describeApiError(result.error).key });
    }
  };

  const checkText = checkResult
    ? checkResult.ok
      ? t('settingsConnectionOk', { version: checkResult.version })
      : checkResult.errorKey === 'errNetwork'
        ? t('errNetwork')
        : t('settingsConnectionFailed', { error: t(checkResult.errorKey) })
    : null;

  const toggleNotifications = async (next: boolean) => {
    if (!next) {
      await settings.update({ notifications: false });
      useData.getState().toast(t('settingsNotificationsOff'), 'info');
      return;
    }
    const granted = await requestNotificationPermission();
    if (!granted) {
      useData.getState().toast(t('settingsNotificationsDenied'), 'error');
      return;
    }
    await settings.update({ notifications: true });
    useData.getState().toast(t('settingsNotificationsOn'), 'success');
  };

  const disconnect = () => {
    Alert.alert(t('settingsDisconnectConfirmTitle'), t('settingsDisconnectConfirmBody'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('settingsDisconnect'),
        style: 'destructive',
        onPress: async () => {
          await useSession.getState().disconnect();
          useData.getState().toast(t('settingsDisconnected'), 'info');
          router.replace('/onboarding');
        },
      },
    ]);
  };

  const clearCache = async () => {
    await clearAllCache();
    const data = useData.getState();
    data.reset();
    await data.loadCache();
    if (status === 'connected') {
      void data.refreshAgents();
      void data.refreshApprovals();
    }
    data.toast(t('settingsCacheCleared'), 'success');
  };

  const rotateCommands = ['openbot-host token rotate', 'openbot-host pair'];

  return (
    <Screen edges={['top']} secure>
      <Header title={t('settingsTitle')} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Connection */}
        <SectionTitle>{t('settingsConnection')}</SectionTitle>
        <Card padded={false} style={{ marginBottom: spacing.lg }}>
          <View style={styles.connHead}>
            <View
              style={[
                styles.connIcon,
                { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder },
              ]}
            >
              <Ionicons name="server-outline" size={20} color={palette.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                size={15.5}
                weight="bold"
                numberOfLines={1}
                style={autoTextStyle(connection?.name || t('settingsHost'), lang === 'fa' ? 'rtl' : 'ltr')}
              >
                {connection?.name || t('settingsHost')}
              </Text>
              <Text
                size={12}
                color={palette.textMuted}
                style={{ fontFamily: monoFont, writingDirection: 'ltr', textAlign: 'left' }}
                align="left"
                numberOfLines={1}
              >
                {connection?.url ?? '—'}
              </Text>
            </View>
            <View style={[styles.statusPill, { backgroundColor: palette.surfaceAlt }]}>
              <View style={[styles.dot, { backgroundColor: connColor(status, palette) }]} />
              <Text size={11.5} weight="medium" color={palette.textMuted}>
                {t(CONN_KEY[status])}
              </Text>
            </View>
          </View>

          <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: 6 }}>
            <InfoLine label={t('settingsProvider')} value={
              info?.provider
                ? `${l(`OpenCode ${info.provider.version ?? ''}`.trim())} — ${info.provider.available ? t('done') : t('errNoProvider')}`
                : '—'
            } />
            <InfoLine
              label={t('settingsTokenLabel')}
              value={connection ? maskToken(connection.token) : '—'}
              ltr
            />
          </View>

          {localHost ? (
            <>
              <Divider />
              <View style={{ paddingHorizontal: spacing.lg }}>
                <SwitchRow
                  label={t('hostStartAutoLabel')}
                  description={t('hostStartAutoDescription')}
                  value={settings.autoStartHost}
                  onValueChange={(next) => void settings.update({ autoStartHost: next })}
                />
              </View>
            </>
          ) : null}

          {localHost && status !== 'connected' ? (
            <>
              <Divider />
              <ListRow
                icon="play-circle-outline"
                title={hostStarting ? t('hostStarting') : t('hostStartAction')}
                subtitle={t('hostStartSettingsSubtitle')}
                onPress={hostStarting ? undefined : () => void startHost()}
                right={hostStarting ? <Spinner size="small" /> : undefined}
              />
            </>
          ) : null}

          <Divider />
          <ListRow
            icon="pulse-outline"
            title={checking ? t('settingsChecking') : t('settingsCheckConnection')}
            onPress={() => {
              if (!checking) void checkConnection();
            }}
            last
          />
          {checkResult ? (
            <View
              style={[
                styles.checkResult,
                {
                  backgroundColor: checkResult.ok ? palette.successSoft : palette.dangerSoft,
                  borderColor: checkResult.ok ? palette.success : palette.danger,
                },
              ]}
            >
              <Ionicons
                name={checkResult.ok ? 'checkmark-circle' : 'alert-circle'}
                size={16}
                color={checkResult.ok ? palette.success : palette.danger}
              />
              <Text size={12.5} color={checkResult.ok ? palette.success : palette.danger} style={{ flex: 1, lineHeight: 19 }}>
                {checkText}
              </Text>
            </View>
          ) : null}
          <Divider />
          <ListRow
            icon="swap-horizontal-outline"
            title={t('settingsChangeConnection')}
            onPress={() => router.push('/connect')}
            last
          />
          <Divider />
          <ListRow
            icon="log-out-outline"
            title={t('settingsDisconnect')}
            destructive
            onPress={disconnect}
            last
          />
        </Card>

        {/* OpenCode */}
        <SectionTitle>{t('settingsOpenCode')}</SectionTitle>
        <OpenCodeSetup />

        {/* Appearance */}
        <SectionTitle>{t('settingsAppearance')}</SectionTitle>
        <Card style={{ marginBottom: spacing.lg, gap: spacing.md }}>
          <View>
            <Text size={13.5} weight="semi" style={{ marginBottom: 6 }}>
              {t('settingsLanguage')}
            </Text>
            <Segmented<Language>
              options={[
                { value: 'fa', label: t('settingsLanguageFa') },
                { value: 'en', label: t('settingsLanguageEn') },
              ]}
              value={settings.language}
              onChange={(next) => void settings.update({ language: next })}
            />
          </View>
          <View>
            <Text size={13.5} weight="semi" style={{ marginBottom: 6 }}>
              {t('settingsTheme')}
            </Text>
            <Segmented<ThemeMode>
              options={[
                { value: 'system', label: t('settingsThemeSystem') },
                { value: 'light', label: t('settingsThemeLight') },
                { value: 'dark', label: t('settingsThemeDark') },
              ]}
              value={settings.theme}
              onChange={(next) => void settings.update({ theme: next })}
            />
          </View>
        </Card>

        {/* Defaults */}
        <SectionTitle>{t('settingsDefaults')}</SectionTitle>
        <Card style={{ marginBottom: spacing.lg }}>
          <Text size={13.5} weight="semi" style={{ marginBottom: 6 }}>
            {t('settingsDefaultApproval')}
          </Text>
          <Segmented<ApprovalMode>
            options={[
              { value: 'ask', label: t('formApprovalAsk') },
              { value: 'auto', label: t('formApprovalAuto') },
            ]}
            value={settings.defaultApprovalMode}
            onChange={(next) => void settings.update({ defaultApprovalMode: next })}
          />
          <Text size={12} color={palette.textMuted} style={{ marginTop: spacing.sm, lineHeight: 19 }}>
            {t(settings.defaultApprovalMode === 'ask' ? 'formApprovalAskDesc' : 'formApprovalAutoDesc')}
          </Text>
        </Card>

        {/* Notifications */}
        <SectionTitle>{t('settingsNotifications')}</SectionTitle>
        <Card style={{ marginBottom: spacing.lg, paddingVertical: 2 }}>
          <SwitchRow
            label={t('settingsNotificationsLabel')}
            value={settings.notifications}
            onValueChange={(next) => void toggleNotifications(next)}
          />
        </Card>

        {/* Security & data */}
        <SectionTitle>{t('settingsSecurityData')}</SectionTitle>
        <Card padded={false} style={{ marginBottom: spacing.lg }}>
          <ListRow
            icon="key-outline"
            title={t('settingsRotateToken')}
            onPress={() => setRotateOpen(true)}
          />
          <ListRow
            icon="trash-bin-outline"
            title={t('settingsClearCache')}
            subtitle={outboxCount > 0 ? t('settingsOutboxCount', { count: outboxCount }) : undefined}
            onPress={() => void clearCache()}
            last
          />
        </Card>

        {/* Diagnostics (internal debug builds only) */}
        {DIAGNOSTICS_ENABLED ? (
          <>
            <SectionTitle>{t('settingsDiagnostics')}</SectionTitle>
            <Card padded={false} style={{ marginBottom: spacing.lg }}>
              <ListRow
                icon="document-text-outline"
                title={t('settingsLogs')}
                onPress={() => router.push('/logs')}
                last
              />
            </Card>
          </>
        ) : null}

        {/* About */}
        <SectionTitle>{t('settingsAbout')}</SectionTitle>
        <Card style={{ marginBottom: spacing.xxl }}>
          <Text size={16} weight="bold">
            {t('settingsAboutTitle')}
          </Text>
          <Text size={12.5} color={palette.textMuted} style={{ lineHeight: 21, marginTop: spacing.sm }}>
            {t('settingsAboutText', { version: APP_VERSION })}
          </Text>
          <Text size={12} color={palette.textFaint} style={{ marginTop: spacing.sm }}>
            {t('settingsTech')}
          </Text>
        </Card>
      </ScrollView>

      <Sheet visible={rotateOpen} onClose={() => setRotateOpen(false)} title={t('settingsRotateTokenTitle')}>
        <Text size={13.5} color={palette.textMuted} style={{ lineHeight: 22, marginBottom: spacing.md }}>
          {t('settingsRotateTokenBody')}
        </Text>
        {rotateCommands.map((command) => (
          <View
            key={command}
            style={[styles.command, { backgroundColor: palette.codeBg, borderColor: palette.border }]}
          >
            <Text
              size={12.5}
              color={palette.codeText}
              style={{ fontFamily: monoFont, flex: 1, writingDirection: 'ltr', textAlign: 'left' }}
              align="left"
              selectable
            >
              {command}
            </Text>
            <Pressable
              hitSlop={8}
              onPress={async () => {
                await Clipboard.setStringAsync(command);
                useData.getState().toast(t('copied'), 'success');
              }}
            >
              <Ionicons name="copy-outline" size={16} color={palette.textMuted} />
            </Pressable>
          </View>
        ))}
        <Text size={12.5} color={palette.textMuted} style={{ lineHeight: 21, marginTop: spacing.md, marginBottom: spacing.md }}>
          {t('settingsRotateTokenAfter')}
        </Text>
        <Button
          title={t('cancel')}
          variant="secondary"
          fullWidth
          onPress={() => setRotateOpen(false)}
        />
      </Sheet>
    </Screen>
  );
}

function InfoLine({ label, value, ltr }: { label: string; value: string; ltr?: boolean }) {
  const palette = usePalette();
  return (
    <View style={styles.infoLine}>
      <Text size={12} color={palette.textFaint}>
        {label}
      </Text>
      <Text
        size={12}
        color={palette.textMuted}
        numberOfLines={1}
        style={[{ flex: 1 }, ltr ? { fontFamily: monoFont, textAlign: 'left', writingDirection: 'ltr' } : null]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  connHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    paddingBottom: spacing.md,
  },
  connIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  infoLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  checkResult: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
  },
  command: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.xs,
  },
});
