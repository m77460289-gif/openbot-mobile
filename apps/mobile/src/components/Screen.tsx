import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useIsRtl, usePalette } from '../lib/theme';

interface ScreenProps {
  children: ReactNode;
  edges?: Edge[];
  style?: StyleProp<ViewStyle>;
  keyboard?: boolean;
}

export function Screen({ children, edges = ['top', 'bottom'], style, keyboard = false }: ScreenProps) {
  const palette = usePalette();
  const rtl = useIsRtl();
  const body = (
    <View
      style={[
        styles.body,
        { backgroundColor: palette.background, direction: rtl ? 'rtl' : 'ltr' },
        style,
      ]}
    >
      {children}
    </View>
  );
  return (
    <SafeAreaView
      edges={edges}
      style={[styles.body, { backgroundColor: palette.background }]}
    >
      {keyboard ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.body}
        >
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
});
