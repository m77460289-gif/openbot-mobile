import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { useData } from '../store/data';
import { radius, spacing, useIsRtl, usePalette } from '../lib/theme';
import { autoTextStyle } from '../lib/bidi';

export function Toasts() {
  const toasts = useData((s) => s.toasts);
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const rtl = useIsRtl();
  if (toasts.length === 0) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + 82 }]}>
      {toasts.map((toast) => {
        const color =
          toast.kind === 'success'
            ? palette.success
            : toast.kind === 'error'
              ? palette.danger
              : palette.accent;
        const icon: React.ComponentProps<typeof Ionicons>['name'] =
          toast.kind === 'success' ? 'checkmark-circle' : toast.kind === 'error' ? 'alert-circle' : 'information-circle';
        return (
          <View
            key={toast.id}
            style={[
              styles.toast,
              {
                backgroundColor: palette.elevated,
                borderColor: palette.border,
                shadowColor: palette.shadow,
              },
            ]}
          >
            <Ionicons name={icon} size={18} color={color} />
            <Text
              size={13.5}
              weight="medium"
              style={[{ flex: 1 }, autoTextStyle(toast.text, rtl ? 'rtl' : 'ltr')]}
            >
              {toast.text}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    gap: spacing.sm,
    zIndex: 100,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
