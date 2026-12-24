import { useEffect, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  Vazirmatn_400Regular,
  Vazirmatn_500Medium,
  Vazirmatn_600SemiBold,
  Vazirmatn_700Bold,
} from '@expo-google-fonts/vazirmatn';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { Toasts } from '../src/components/Toasts';
import { useSettings } from '../src/store/settings';
import { useSession } from '../src/store/session';
import { useData } from '../src/store/data';
import { usePalette, useIsRtl } from '../src/lib/theme';
import {
  addNotificationTapListener,
  configureNotificationHandler,
  getInitialNotificationData,
} from '../src/lib/notifications';

SplashScreen.preventAutoHideAsync().catch(() => {});

configureNotificationHandler();

function openFromNotification(data: Record<string, unknown>, router: ReturnType<typeof useRouter>): void {
  const agentId = typeof data.agentId === 'string' ? data.agentId : null;
  if (agentId) {
    router.push({ pathname: '/agent/[id]', params: { id: agentId } });
  }
}

export default function RootLayout() {
  const palette = usePalette();
  const rtl = useIsRtl();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    Vazirmatn_400Regular,
    Vazirmatn_500Medium,
    Vazirmatn_600SemiBold,
    Vazirmatn_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await useSettings.getState().load().catch(() => {});
      await useSession.getState().bootstrap().catch(() => {});
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const fontsReady = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    if (ready && fontsReady) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready, fontsReady]);

  // App foreground/background tracking (drives notifications) and socket recovery.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      const active = next === 'active';
      useData.getState().setAppActive(active);
      if (active) {
        const session = useSession.getState();
        if (session.connection && session.status !== 'connected') {
          session.reconnect();
          // If the local host was stopped while we were away, bring it back
          // automatically (no-op when disabled, remote, or already trying).
          void session.startHost({ auto: true }).catch(() => {});
        } else if (session.status === 'connected') {
          void useData.getState().refreshAgents();
        }
      }
    });
    return () => sub.remove();
  }, []);

  // Pairing deep links: openbotmobile://pair?url=...&token=...&name=...
  useEffect(() => {
    const handle = (url: string | null) => {
      if (!url) return;
      if (/^openbotmobile:\/\/pair/i.test(url)) {
        router.push({ pathname: '/connect', params: { payload: url } });
      }
    };
    Linking.getInitialURL()
      .then((url) => {
        if (url) {
          setTimeout(() => handle(url), 500);
        }
      })
      .catch(() => {});
    const sub = Linking.addEventListener('url', (event) => handle(event.url));
    return () => sub.remove();
  }, [router]);

  // Notification taps navigate to the relevant chat.
  useEffect(() => {
    const remove = addNotificationTapListener((data) => openFromNotification(data, router));
    getInitialNotificationData()
      .then((data) => {
        if (data) setTimeout(() => openFromNotification(data, router), 600);
      })
      .catch(() => {});
    return remove;
  }, [router]);

  if (!ready || !fontsReady) {
    return <View style={{ flex: 1, backgroundColor: palette.background }} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.background, direction: rtl ? 'rtl' : 'ltr' }}>
      <StatusBar style={palette.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.background },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="connect" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="agent/new" />
        <Stack.Screen name="agent/[id]/index" />
        <Stack.Screen name="agent/[id]/edit" />
        <Stack.Screen name="agent/[id]/files" />
        <Stack.Screen name="agent/[id]/file" />
        <Stack.Screen name="approvals" />
        <Stack.Screen name="logs" />
      </Stack>
      <Toasts />
    </View>
  );
}
