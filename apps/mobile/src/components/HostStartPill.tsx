import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { Spinner } from './ui';
import { useSettings } from '../store/settings';
import { translate } from '../lib/i18n';
import { useHostStart } from '../lib/useHostStart';
import { radius, spacing, usePalette } from '../lib/theme';

/** Compact one-tap “Start host” action shown inside offline banners. */
export function HostStartPill({ color }: { color: string }) {
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const t = (key: string) => translate(lang, key);
  const { hostStarting, start } = useHostStart();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('hostStartAction')}
      disabled={hostStarting}
      onPress={() => void start()}
      style={({ pressed }) => [
        styles.pill,
        {
          borderColor: color,
          backgroundColor: palette.surface,
          opacity: hostStarting ? 0.75 : pressed ? 0.65 : 1,
        },
      ]}
    >
      {hostStarting ? (
        <Spinner size="small" color={color} />
      ) : (
        <Ionicons name="play" size={12} color={color} />
      )}
      <Text size={11.5} weight="semi" color={color} numberOfLines={1}>
        {t(hostStarting ? 'hostStartingShort' : 'hostStartAction')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 1,
    paddingVertical: 6,
    flexShrink: 0,
  },
});
