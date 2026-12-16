import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSettings } from '../../src/store/settings';
import { useFont, usePalette } from '../../src/lib/theme';
import { translate } from '../../src/lib/i18n';

export default function TabsLayout() {
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const font = useFont('medium');

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.textFaint,
        tabBarStyle: {
          backgroundColor: palette.tabBar,
          borderTopColor: palette.border,
          height: 62,
          paddingTop: 4,
        },
        tabBarLabelStyle: {
          fontFamily: font,
          fontSize: 11,
          marginBottom: 4,
        },
        sceneStyle: { backgroundColor: palette.background },
      }}
    >
      <Tabs.Screen
        name="agents"
        options={{
          title: translate(lang, 'tabAgents'),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'chatbubbles' : 'chatbubbles-outline'} size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: translate(lang, 'tabSettings'),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'settings' : 'settings-outline'} size={size} color={color as string} />
          ),
        }}
      />
    </Tabs>
  );
}
