import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { IconButton } from './ui';
import { spacing, useIsRtl, usePalette } from '../lib/theme';
import { autoTextStyle } from '../lib/bidi';

interface HeaderProps {
  title: string;
  subtitle?: string | null;
  onBack?: () => void;
  right?: ReactNode;
  left?: ReactNode;
  border?: boolean;
}

export function Header({ title, subtitle, onBack, right, left, border = false }: HeaderProps) {
  const palette = usePalette();
  const rtl = useIsRtl();
  return (
    <View
      style={[
        styles.header,
        {
          borderBottomColor: palette.border,
          borderBottomWidth: border ? StyleSheet.hairlineWidth : 0,
        },
      ]}
    >
      <View style={styles.side}>
        {onBack ? (
          <IconButton
            icon={rtl ? 'arrow-forward' : 'arrow-back'}
            onPress={onBack}
            accessibilityLabel="back"
          />
        ) : (
          left
        )}
      </View>
      <View style={styles.titleWrap}>
        <Text
          size={17}
          weight="bold"
          align="center"
          numberOfLines={1}
          style={autoTextStyle(title, rtl ? 'rtl' : 'ltr')}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            size={11.5}
            color={palette.textMuted}
            align={autoTextStyle(subtitle, rtl ? 'rtl' : 'ltr').textAlign}
            numberOfLines={1}
            style={autoTextStyle(subtitle, rtl ? 'rtl' : 'ltr')}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={[styles.side, styles.sideEnd]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    paddingHorizontal: spacing.sm,
    gap: 4,
  },
  side: {
    width: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  sideEnd: { justifyContent: 'flex-end' },
  titleWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
