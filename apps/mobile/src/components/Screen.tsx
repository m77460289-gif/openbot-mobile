import { useCallback, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useIsRtl, usePalette } from '../lib/theme';
import { setSecureFlag } from '../../modules/termux-runner';

interface ScreenProps {
  children: ReactNode;
  edges?: Edge[];
  style?: StyleProp<ViewStyle>;
  keyboard?: boolean;
  /** Blocks screenshots/screen recording and app-switcher previews while focused. */
  secure?: boolean;
}

export function Screen({ children, edges = ['top', 'bottom'], style, keyboard = false, secure = false }: ScreenProps) {
  const palette = usePalette();
  const rtl = useIsRtl();

  useFocusEffect(
    useCallback(() => {
      if (!secure) return;
      setSecureFlag(true);
      return () => setSecureFlag(false);
    }, [secure]),
  );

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
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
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
