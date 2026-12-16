import { useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { parsePairingPayload } from '@openbot-mobile/contracts';
import { Text } from '../src/components/Text';
import { Button } from '../src/components/ui';
import { useSettings } from '../src/store/settings';
import { translate } from '../src/lib/i18n';
import { radius, spacing, usePalette } from '../src/lib/theme';

export default function ScanScreen() {
  const router = useRouter();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const lang = useSettings((s) => s.language);
  const t = (key: string) => translate(lang, key);
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const lockRef = useRef(false);

  const onScanned = (data: string) => {
    if (lockRef.current) return;
    const parsed = parsePairingPayload(data);
    if (!parsed) {
      lockRef.current = true;
      setHint(t('scanInvalid'));
      setTimeout(() => {
        lockRef.current = false;
        setHint(null);
      }, 1800);
      return;
    }
    lockRef.current = true;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    router.replace({ pathname: '/connect', params: { payload: data } });
  };

  if (!permission) {
    return <View style={[styles.center, { backgroundColor: '#05060C' }]} />;
  }

  if (!permission.granted) {
    const blocked = permission.canAskAgain === false;
    return (
      <View style={[styles.center, { backgroundColor: palette.background, paddingTop: insets.top + 40 }]}>
        <View style={[styles.permIcon, { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder }]}>
          <Ionicons name="qr-code-outline" size={34} color={palette.accent} />
        </View>
        <Text size={19} weight="bold" align="center">
          {t('scanPermissionTitle')}
        </Text>
        <Text size={14} color={palette.textMuted} align="center" style={{ marginTop: spacing.sm, lineHeight: 22 }}>
          {t('scanPermissionBody')}
        </Text>
        <Button
          title={t('scanGrant')}
          icon="camera-outline"
          style={{ marginTop: spacing.xl }}
          onPress={() => {
            if (blocked) {
              Linking.openSettings().catch(() => {});
            } else {
              requestPermission().catch(() => {});
            }
          }}
        />
        <Button
          title={t('back')}
          variant="ghost"
          style={{ marginTop: spacing.sm }}
          onPress={() => router.back()}
        />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => onScanned(data)}
      />
      <View style={styles.overlay} pointerEvents="box-none">
        <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
          <Pressable
            onPress={() => router.back()}
            style={[styles.roundBtn, { backgroundColor: 'rgba(8,10,20,0.6)' }]}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </Pressable>
          <Text size={16} weight="bold" color="#FFFFFF" align="center" style={{ flex: 1 }}>
            {t('scanTitle')}
          </Text>
          <View style={{ width: 42 }} />
        </View>

        <View style={styles.frameWrap}>
          <View style={styles.frame}>
            <View style={[styles.corner, styles.tl]} />
            <View style={[styles.corner, styles.tr]} />
            <View style={[styles.corner, styles.bl]} />
            <View style={[styles.corner, styles.br]} />
          </View>
          <Text size={13} color="#FFFFFF" align="center" style={{ marginTop: spacing.lg, paddingHorizontal: 32, lineHeight: 21 }}>
            {hint ?? t('scanHint')}
          </Text>
          {hint ? (
            <View style={[styles.hintBox, { backgroundColor: palette.danger }]}>
              <Ionicons name="alert-circle" size={16} color="#FFFFFF" />
            </View>
          ) : null}
        </View>

        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + spacing.xl }]}>
          <Pressable
            onPress={() => setTorch((v) => !v)}
            style={[
              styles.torchBtn,
              { backgroundColor: torch ? palette.accent : 'rgba(8,10,20,0.6)' },
            ]}
          >
            <Ionicons name={torch ? 'flash' : 'flash-outline'} size={19} color="#FFFFFF" />
            <Text size={13} weight="medium" color="#FFFFFF">
              {t('scanTorch')}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#05060C' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  permIcon: {
    width: 76,
    height: 76,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  overlay: { flex: 1, justifyContent: 'space-between' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frameWrap: { alignItems: 'center', justifyContent: 'center' },
  frame: {
    width: 240,
    height: 240,
    borderRadius: radius.xl,
    backgroundColor: 'rgba(124,108,255,0.06)',
  },
  corner: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderColor: '#FFFFFF',
  },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 18 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 18 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 18 },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 18 },
  hintBox: {
    position: 'absolute',
    top: 190,
    padding: 8,
    borderRadius: radius.pill,
  },
  bottomBar: { alignItems: 'center' },
  torchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: radius.pill,
  },
});
