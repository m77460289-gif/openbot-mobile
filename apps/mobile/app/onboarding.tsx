import { ScrollView, StyleSheet, View, Pressable, Image } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Screen } from '../src/components/Screen';
import { Text } from '../src/components/Text';
import { Button, Card } from '../src/components/ui';
import { useSettings } from '../src/store/settings';
import { useData } from '../src/store/data';
import { translate } from '../src/lib/i18n';
import { monoFont, radius, spacing, usePalette } from '../src/lib/theme';

const iconSource = require('../assets/icon.png');

function CommandBlock({ command }: { command: string }) {
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  return (
    <View style={[styles.code, { backgroundColor: palette.codeBg, borderColor: palette.border }]}>
      <Text size={12} color={palette.codeText} style={{ fontFamily: monoFont, lineHeight: 18, flex: 1 }} align="left" selectable>
        {command}
      </Text>
      <Pressable
        hitSlop={8}
        onPress={async () => {
          await Clipboard.setStringAsync(command);
          useData.getState().toast(translate(lang, 'copied'), 'success');
        }}
      >
        <Ionicons name="copy-outline" size={17} color={palette.textMuted} />
      </Pressable>
    </View>
  );
}

function Step({ index, title, body, commands }: { index: number; title: string; body: string; commands: string[] }) {
  const palette = usePalette();
  return (
    <Card style={{ marginBottom: spacing.md }}>
      <View style={styles.stepHeader}>
        <View style={[styles.stepNumber, { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder }]}>
          <Text size={14} weight="bold" color={palette.accent} align="center">
            {index}
          </Text>
        </View>
        <Text size={15.5} weight="bold" style={{ flex: 1 }}>
          {title}
        </Text>
      </View>
      <Text size={13.5} color={palette.textMuted} style={{ lineHeight: 22, marginTop: spacing.sm }}>
        {body}
      </Text>
      {commands.map((command) => (
        <CommandBlock key={command} command={command} />
      ))}
    </Card>
  );
}

export default function OnboardingScreen() {
  const router = useRouter();
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const t = (key: string) => translate(lang, key);

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={[styles.badge, { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder }]}>
            <Ionicons name="phone-portrait-outline" size={13} color={palette.accent} />
            <Text size={12} weight="semi" color={palette.accent}>
              {t('onboardingBadge')}
            </Text>
          </View>
          <Image source={iconSource} style={styles.logo} />
          <Text size={25} weight="bold" align="center" style={{ lineHeight: 38, marginTop: spacing.lg }}>
            {t('onboardingTitle')}
          </Text>
          <Text size={14.5} color={palette.textMuted} align="center" style={{ lineHeight: 24, marginTop: spacing.sm }}>
            {t('onboardingSubtitle')}
          </Text>
        </View>

        <Step
          index={1}
          title={t('onboardingStep1Title')}
          body={t('onboardingStep1Body')}
          commands={[
            'pkg update && pkg install -y git',
            'curl -fsSL https://bun.sh/install | bash',
            'curl -fsSL https://opencode.ai/install | bash',
          ]}
        />
        <Step
          index={2}
          title={t('onboardingStep2Title')}
          body={t('onboardingStep2Body')}
          commands={['cd ~/Openbot_mobile && ./scripts/install-host.sh', 'openbot-host start']}
        />
        <Step
          index={3}
          title={t('onboardingStep3Title')}
          body={t('onboardingStep3Body')}
          commands={['openbot-host pair']}
        />

        <View style={[styles.note, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Ionicons name="information-circle-outline" size={17} color={palette.textMuted} />
          <Text size={12.5} color={palette.textMuted} style={{ flex: 1, lineHeight: 20 }}>
            {t('onboardingOpenCodeNote')}
          </Text>
        </View>

        <Button
          title={t('onboardingStart')}
          icon="link-outline"
          size="lg"
          fullWidth
          onPress={() => router.push('/connect')}
        />
        <Button
          title={t('onboardingScan')}
          icon="qr-code-outline"
          variant="secondary"
          size="lg"
          fullWidth
          onPress={() => router.push('/scan')}
          style={{ marginTop: spacing.sm }}
        />
        <View style={styles.hintRow}>
          <Ionicons name="lock-closed-outline" size={13} color={palette.textFaint} />
          <Text size={12} color={palette.textFaint} style={{ flex: 1, lineHeight: 19 }}>
            {t('onboardingHint')}
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  hero: { alignItems: 'center', marginBottom: spacing.xl },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: spacing.lg,
  },
  logo: { width: 92, height: 92, borderRadius: 26 },
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  code: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginTop: spacing.sm,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xs,
  },
});
