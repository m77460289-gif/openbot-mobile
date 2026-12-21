import { useEffect, useMemo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { parsePairingPayload } from '@openbot-mobile/contracts';
import { Screen } from '../src/components/Screen';
import { Header } from '../src/components/Header';
import { Text } from '../src/components/Text';
import { Button, Card, Field, Segmented } from '../src/components/ui';
import { AutoHostSetup } from '../src/components/AutoHostSetup';
import { useSession } from '../src/store/session';
import { useData } from '../src/store/data';
import { useSettings } from '../src/store/settings';
import { describeApiError } from '../src/lib/api';
import { autoTextStyle, isolate } from '../src/lib/bidi';
import { translate } from '../src/lib/i18n';
import { monoFont, radius, spacing, usePalette } from '../src/lib/theme';

type Tab = 'quick' | 'manual';

export default function ConnectScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ payload?: string }>();
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const t = (key: string, p?: Record<string, string | number>) => translate(lang, key, p);
  const connecting = useSession((s) => s.connecting);
  const existing = useSession((s) => s.connection);

  const [tab, setTab] = useState<Tab>('quick');
  const [quick, setQuick] = useState('');
  const [url, setUrl] = useState(existing?.url ?? 'http://127.0.0.1:4780');
  const [token, setToken] = useState('');
  const [name, setName] = useState(existing?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    if (typeof params.payload === 'string' && params.payload) {
      const parsed = parsePairingPayload(params.payload);
      if (parsed) {
        setUrl(parsed.url);
        setToken(parsed.token);
        setName(parsed.name ?? '');
        setTab('manual');
        setQuick(params.payload);
      }
    }
  }, [params.payload]);

  const helpCommands = useMemo(
    () => ['openbot-host pair', 'openbot-host start', 'openbot-host token', 'openbot-host status'],
    [],
  );

  const submit = async (input: { url: string; token: string; name?: string }) => {
    setError(null);
    Keyboard.dismiss();
    try {
      await useSession.getState().connect(input);
      const data = useData.getState();
      void data.refreshAgents();
      void data.refreshApprovals();
      router.replace('/(tabs)/agents');
    } catch (err) {
      const d = describeApiError(err);
      setError(translate(lang, d.key));
    }
  };

  const submitQuick = () => {
    const parsed = parsePairingPayload(quick);
    if (!parsed) {
      setError(t('connectErrorInvalidCode'));
      return;
    }
    void submit(parsed);
  };

  const submitManual = () => {
    if (!url.trim()) {
      setError(t('connectNeedUrl'));
      return;
    }
    if (!token.trim()) {
      setError(t('connectNeedToken'));
      return;
    }
    void submit({ url: url.trim(), token: token.trim(), name: name.trim() || undefined });
  };

  return (
    <Screen keyboard secure>
      <Header title={t('connectTitle')} onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text size={14} color={palette.textMuted} style={{ lineHeight: 23, marginBottom: spacing.lg }}>
          {t('connectSubtitle')}
        </Text>

        <AutoHostSetup />

        <Segmented<Tab>
          options={[
            { value: 'quick', label: t('connectTabQuick') },
            { value: 'manual', label: t('connectTabManual') },
          ]}
          value={tab}
          onChange={(next) => {
            setTab(next);
            setError(null);
          }}
        />

        <View style={{ marginTop: spacing.lg }}>
          {tab === 'quick' ? (
            <Card>
              <Field
                label={t('connectQuickLabel')}
                value={quick}
                onChangeText={(value) => {
                  setQuick(value);
                  setError(null);
                }}
                placeholder={t('connectQuickPlaceholder')}
                hint={t('connectQuickHint')}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                inputStyle={{ fontFamily: monoFont, fontSize: 12.5, writingDirection: 'ltr', textAlign: 'left' }}
              />
              <Button
                title={connecting ? t('connectConnecting') : t('connectSubmit')}
                icon="link-outline"
                fullWidth
                loading={connecting}
                onPress={submitQuick}
              />
            </Card>
          ) : (
            <Card>
              <Field
                label={t('connectUrlLabel')}
                value={url}
                onChangeText={(value) => {
                  setUrl(value);
                  setError(null);
                }}
                placeholder={t('connectUrlPlaceholder')}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                inputStyle={{ fontFamily: monoFont, fontSize: 13.5, writingDirection: 'ltr', textAlign: 'left' }}
              />
              <Field
                label={t('connectTokenLabel')}
                value={token}
                onChangeText={(value) => {
                  setToken(value);
                  setError(null);
                }}
                placeholder={t('connectTokenPlaceholder')}
                autoCapitalize="none"
                autoCorrect={false}
                inputStyle={{ fontFamily: monoFont, fontSize: 13, writingDirection: 'ltr', textAlign: 'left' }}
              />
              <Field
                label={t('connectNameLabel')}
                value={name}
                onChangeText={setName}
                placeholder={t('connectNamePlaceholder')}
              />
              <Button
                title={connecting ? t('connectConnecting') : t('connectSubmit')}
                icon="link-outline"
                fullWidth
                loading={connecting}
                onPress={submitManual}
              />
            </Card>
          )}
        </View>

        {error ? (
          <View style={[styles.errorBox, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}>
            <Ionicons name="alert-circle" size={17} color={palette.danger} />
            <Text
              size={13}
              color={palette.danger}
              style={[
                { flex: 1, lineHeight: 20 },
                autoTextStyle(error, lang === 'fa' ? 'rtl' : 'ltr'),
              ]}
            >
              {error}
            </Text>
          </View>
        ) : null}

        {existing ? (
          <Text
            size={12}
            color={palette.textFaint}
            style={[
              { marginTop: spacing.md, lineHeight: 19 },
              autoTextStyle(existing.name || existing.url, lang === 'fa' ? 'rtl' : 'ltr'),
            ]}
          >
            {existing.name ? `${isolate(existing.name)} — ${isolate(existing.url)}` : isolate(existing.url)}
          </Text>
        ) : null}

        <Pressable
          onPress={() => setShowHelp((v) => !v)}
          style={[styles.helpHeader, { borderColor: palette.border, backgroundColor: palette.surface }]}
        >
          <Ionicons name="help-circle-outline" size={18} color={palette.accent} />
          <Text size={14} weight="semi" style={{ flex: 1 }}>
            {t('connectHelpTitle')}
          </Text>
          <Ionicons name={showHelp ? 'chevron-up' : 'chevron-down'} size={17} color={palette.textFaint} />
        </Pressable>
        {showHelp ? (
          <Card style={{ marginTop: spacing.sm }}>
            <Text size={13} color={palette.textMuted} style={{ lineHeight: 21, marginBottom: spacing.sm }}>
              {t('connectHelpBody')}
            </Text>
            {helpCommands.map((command) => (
              <View
                key={command}
                style={[styles.command, { backgroundColor: palette.codeBg, borderColor: palette.border }]}
              >
                <Text
                  size={12}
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
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  helpHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginTop: spacing.xl,
  },
  command: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.xs,
  },
});
