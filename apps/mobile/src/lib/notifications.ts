import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

let handlerConfigured = false;
let channelConfigured = false;

export function configureNotificationHandler(): void {
  if (handlerConfigured) return;
  handlerConfigured = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  } catch {
    /* notifications may be unavailable (e.g. some Expo Go versions) */
  }
}

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android' || channelConfigured) return;
  channelConfigured = true;
  try {
    await Notifications.setNotificationChannelAsync('openbot', {
      name: 'Openbot Mobile',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 180, 120, 180],
      lightColor: '#6D5DF6',
      sound: null,
    });
  } catch {
    /* ignore */
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    await ensureChannel();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (current.canAskAgain === false) return false;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch {
    return false;
  }
}

export async function notifyLocal(title: string, body: string, data?: Record<string, unknown>): Promise<void> {
  try {
    await ensureChannel();
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: data ?? {},
        ...(Platform.OS === 'android' ? { channelId: 'openbot' } : {}),
      },
      trigger: null,
    });
  } catch {
    /* notifications are best-effort */
  }
}

export function addNotificationTapListener(handler: (data: Record<string, unknown>) => void): () => void {
  try {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data;
      if (data && typeof data === 'object') handler(data as Record<string, unknown>);
    });
    return () => {
      try {
        subscription.remove();
      } catch {
        /* ignore */
      }
    };
  } catch {
    return () => {};
  }
}

export async function getInitialNotificationData(): Promise<Record<string, unknown> | null> {
  try {
    const response = await Notifications.getLastNotificationResponseAsync();
    const data = response?.notification.request.content.data;
    if (data && typeof data === 'object') return data as Record<string, unknown>;
    return null;
  } catch {
    return null;
  }
}
