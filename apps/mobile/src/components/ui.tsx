import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { radius, spacing, useIsRtl, usePalette, type FontWeight } from '../lib/theme';
import { autoTextStyle } from '../lib/bidi';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

/* --------------------------------- Button -------------------------------- */

interface ButtonProps {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
}: ButtonProps) {
  const palette = usePalette();
  const isDisabled = disabled || loading;
  const heights = { sm: 36, md: 46, lg: 52 } as const;
  const fontSizes = { sm: 13, md: 15, lg: 16 } as const;
  const backgrounds = {
    primary: palette.accent,
    secondary: palette.surfaceAlt,
    ghost: 'transparent',
    danger: palette.dangerSoft,
  } as const;
  const textColors = {
    primary: palette.accentText,
    secondary: palette.text,
    ghost: palette.accent,
    danger: palette.danger,
  } as const;
  const borders = {
    primary: 'transparent',
    secondary: palette.border,
    ghost: 'transparent',
    danger: 'transparent',
  } as const;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={isDisabled ? undefined : onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: backgrounds[variant],
          borderColor: borders[variant],
          height: heights[size],
          opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
          paddingHorizontal: size === 'sm' ? 12 : 18,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColors[variant]} size="small" />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={fontSizes[size] + 3} color={textColors[variant]} /> : null}
          <Text
            weight="semi"
            size={fontSizes[size]}
            color={textColors[variant]}
            align="center"
            style={styles.buttonText}
          >
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

interface IconButtonProps {
  icon: IconName;
  onPress?: () => void;
  size?: number;
  color?: string;
  background?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function IconButton({
  icon,
  onPress,
  size = 20,
  color,
  background,
  disabled,
  style,
  accessibilityLabel,
}: IconButtonProps) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        styles.iconButton,
        {
          backgroundColor: background ?? 'transparent',
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      <Ionicons name={icon} size={size} color={color ?? palette.text} />
    </Pressable>
  );
}

/* ---------------------------------- Card --------------------------------- */

interface CardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  padded?: boolean;
}

export function Card({ children, style, onPress, padded = true }: CardProps) {
  const palette = usePalette();
  const base = [
    styles.card,
    {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      padding: padded ? spacing.lg : 0,
    },
    style,
  ];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  );
}

/* ---------------------------------- Chip ---------------------------------- */

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  tone?: 'default' | 'accent' | 'success' | 'warning' | 'danger';
}

export function Chip({ label, selected, onPress, icon, tone = 'default' }: ChipProps) {
  const palette = usePalette();
  const toneColor =
    tone === 'accent'
      ? palette.accent
      : tone === 'success'
        ? palette.success
        : tone === 'warning'
          ? palette.warning
          : tone === 'danger'
            ? palette.danger
            : palette.textMuted;
  const bg = selected ? palette.accentSoft : palette.surfaceAlt;
  const border = selected ? palette.accentBorder : palette.border;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: bg, borderColor: border, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={14} color={selected ? palette.accent : toneColor} /> : null}
      <Text size={13} weight={selected ? 'semi' : 'regular'} color={selected ? palette.accent : toneColor}>
        {label}
      </Text>
    </Pressable>
  );
}

/* --------------------------------- Badge ---------------------------------- */

export function Badge({
  label,
  color,
  background,
}: {
  label: string;
  color?: string;
  background?: string;
}) {
  const palette = usePalette();
  return (
    <View style={[styles.badge, { backgroundColor: background ?? palette.accentSoft }]}>
      <Text size={11} weight="semi" color={color ?? palette.accent} align="center">
        {label}
      </Text>
    </View>
  );
}

export function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
      }}
    />
  );
}

/* --------------------------------- Field ---------------------------------- */

interface FieldProps extends TextInputProps {
  label?: string;
  hint?: string;
  error?: string | null;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  right?: ReactNode;
}

export function Field({
  label,
  hint,
  error,
  containerStyle,
  inputStyle,
  right,
  multiline,
  style,
  ...rest
}: FieldProps) {
  const palette = usePalette();
  const rtl = useIsRtl();
  return (
    <View style={[styles.field, containerStyle]}>
      {label ? (
        <Text size={13} weight="semi" color={palette.textMuted} style={styles.fieldLabel}>
          {label}
        </Text>
      ) : null}
      <View
        style={[
          styles.inputWrap,
          {
            backgroundColor: palette.inputBg,
            borderColor: error ? palette.danger : palette.border,
            alignItems: multiline ? 'flex-start' : 'center',
          },
        ]}
      >
        <TextInput
          placeholderTextColor={palette.textFaint}
          multiline={multiline}
          style={[
            styles.input,
            {
              color: palette.text,
              textAlign: rtl ? 'right' : 'left',
              writingDirection: rtl ? 'rtl' : 'ltr',
              minHeight: multiline ? 96 : undefined,
              textAlignVertical: multiline ? 'top' : 'center',
            },
            inputStyle,
            style,
          ]}
          {...rest}
        />
        {right}
      </View>
      {error ? (
        <Text size={12} color={palette.danger} style={styles.hint}>
          {error}
        </Text>
      ) : hint ? (
        <Text size={12} color={palette.textFaint} style={styles.hint}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/* ------------------------------- SwitchRow -------------------------------- */

export function SwitchRow({
  label,
  description,
  value,
  onValueChange,
  disabled,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const palette = usePalette();
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchText}>
        <Text size={15} weight="medium">
          {label}
        </Text>
        {description ? (
          <Text size={12.5} color={palette.textMuted} style={{ marginTop: 2 }}>
            {description}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ true: palette.accent, false: palette.borderStrong }}
        thumbColor={value ? palette.accentText : palette.surface}
      />
    </View>
  );
}

/* ------------------------------- Segmented -------------------------------- */

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  compact = false,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  compact?: boolean;
}) {
  const palette = usePalette();
  return (
    <View style={[styles.segmented, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[
              styles.segment,
              compact && styles.segmentCompact,
              active && { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Text
              size={compact ? 12.5 : 14}
              weight={active ? 'semi' : 'regular'}
              color={active ? palette.text : palette.textMuted}
              align="center"
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ------------------------------- EmptyState ------------------------------- */

export function EmptyState({
  emoji,
  icon,
  title,
  body,
  action,
}: {
  emoji?: string;
  icon?: IconName;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  const palette = usePalette();
  const rtl = useIsRtl();
  return (
    <View style={styles.empty}>
      {emoji ? (
        <Text size={46} align="center" style={{ marginBottom: spacing.md }}>
          {emoji}
        </Text>
      ) : icon ? (
        <View
          style={[
            styles.emptyIcon,
            { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder },
          ]}
        >
          <Ionicons name={icon} size={30} color={palette.accent} />
        </View>
      ) : null}
      <Text size={18} weight="bold" align="center">
        {title}
      </Text>
      {body ? (
        <Text
          size={14}
          color={palette.textMuted}
          style={[
            { marginTop: spacing.sm, lineHeight: 22 },
            autoTextStyle(body, rtl ? 'rtl' : 'ltr'),
            { textAlign: 'center' },
          ]}
        >
          {body}
        </Text>
      ) : null}
      {action ? <View style={{ marginTop: spacing.lg }}>{action}</View> : null}
    </View>
  );
}

/* --------------------------------- Sheet ---------------------------------- */

export function Sheet({
  visible,
  onClose,
  title,
  children,
  scroll = false,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  scroll?: boolean;
}) {
  const palette = usePalette();
  const rtl = useIsRtl();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView
        style={styles.sheetKav}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={[styles.sheetBackdrop, { backgroundColor: palette.overlay }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View
            style={[
              styles.sheetPanel,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                direction: rtl ? 'rtl' : 'ltr',
              },
            ]}
          >
            <View style={[styles.sheetHandle, { backgroundColor: palette.borderStrong }]} />
            {title ? (
              <View style={styles.sheetHeader}>
                <Text size={17} weight="bold" style={autoTextStyle(title, rtl ? 'rtl' : 'ltr')}>
                  {title}
                </Text>
                <IconButton icon="close" onPress={onClose} color={palette.textMuted} />
              </View>
            ) : null}
            {scroll ? (
              <ScrollView
                style={{ maxHeight: 460 }}
                contentContainerStyle={{ paddingBottom: spacing.lg }}
                keyboardShouldPersistTaps="handled"
              >
                {children}
              </ScrollView>
            ) : (
              children
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* -------------------------------- Misc ------------------------------------ */

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const palette = usePalette();
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: palette.border }, style]} />;
}

export function SectionTitle({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const palette = usePalette();
  return (
    <Text
      size={12}
      weight="semi"
      color={palette.textFaint}
      style={[{ letterSpacing: 0.6, marginBottom: spacing.sm }, style]}
    >
      {children}
    </Text>
  );
}

export function ListRow({
  icon,
  iconColor,
  title,
  subtitle,
  right,
  onPress,
  destructive = false,
  last = false,
}: {
  icon: IconName;
  iconColor?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  destructive?: boolean;
  last?: boolean;
}) {
  const palette = usePalette();
  const rtl = useIsRtl();
  const fallbackDir = rtl ? 'rtl' : 'ltr';
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.listRow,
        { borderBottomColor: palette.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth },
        pressed && { backgroundColor: palette.surfaceAlt },
      ]}
    >
      <View
        style={[
          styles.listIcon,
          {
            backgroundColor: destructive ? palette.dangerSoft : palette.accentSoft,
          },
        ]}
      >
        <Ionicons
          name={icon}
          size={18}
          color={destructive ? palette.danger : (iconColor ?? palette.accent)}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text
          size={15}
          weight="medium"
          color={destructive ? palette.danger : palette.text}
          style={autoTextStyle(title, fallbackDir)}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            size={12.5}
            color={palette.textMuted}
            style={[{ marginTop: 2 }, autoTextStyle(subtitle, fallbackDir)]}
            numberOfLines={2}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={palette.textFaint} /> : null)}
    </Pressable>
  );
}

export function Spinner({ color, size = 'small' }: { color?: string; size?: 'small' | 'large' }) {
  const palette = usePalette();
  return <ActivityIndicator color={color ?? palette.accent} size={size} />;
}

export function StatusDot({ color, label }: { color: string; label?: string }) {
  const palette = usePalette();
  return (
    <View style={styles.statusDot}>
      <Dot color={color} />
      {label ? (
        <Text size={12} weight="medium" color={palette.textMuted}>
          {label}
        </Text>
      ) : null}
    </View>
  );
}

export function IconBadge({
  emoji,
  color,
  size = 44,
  fontSize = 22,
}: {
  emoji: string;
  color: string;
  size?: number;
  fontSize?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2.6,
        backgroundColor: `${color}26`,
        borderWidth: 1,
        borderColor: `${color}55`,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text size={fontSize} align="center">
        {emoji}
      </Text>
    </View>
  );
}

export function weightToStyle(weight: FontWeight): TextStyle {
  return { fontWeight: weight === 'bold' ? '700' : weight === 'semi' ? '600' : weight === 'medium' ? '500' : '400' };
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  buttonText: { includeFontPadding: false },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    minWidth: 22,
  },
  field: { marginBottom: spacing.lg },
  fieldLabel: { marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 12,
    paddingHorizontal: 0,
  },
  hint: { marginTop: 5, lineHeight: 18 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: spacing.md,
  },
  switchText: { flex: 1 },
  segmented: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: 3,
  },
  segment: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segmentCompact: { paddingVertical: 6 },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xxl,
  },
  emptyIcon: {
    width: 68,
    height: 68,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: spacing.lg,
  },
  sheetKav: {
    flex: 1,
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetPanel: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: spacing.md,
  },
  listIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDot: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
