import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '../src/components/Screen';
import { Header } from '../src/components/Header';
import { Text } from '../src/components/Text';
import { ApprovalCard } from '../src/components/ApprovalCard';
import { EmptyState } from '../src/components/ui';
import { useData } from '../src/store/data';
import { useSettings } from '../src/store/settings';
import { translate } from '../src/lib/i18n';
import { spacing, usePalette } from '../src/lib/theme';

export default function ApprovalsScreen() {
  const router = useRouter();
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);
  const approvals = useData((s) => s.approvals);
  const agents = useData((s) => s.agents);
  const [refreshing, setRefreshing] = useState(false);

  const pending = useMemo(() => approvals.filter((a) => a.status === 'pending'), [approvals]);

  const agentName = (agentId: string): string | undefined => {
    const agent = agents.find((a) => a.id === agentId);
    return agent ? `${agent.emoji} ${agent.name}` : undefined;
  };

  const refresh = async () => {
    setRefreshing(true);
    await useData.getState().refreshApprovals();
    setRefreshing(false);
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('approvalsTitle')} onBack={() => router.back()} border />
      <ScrollView
        contentContainerStyle={[styles.content, pending.length === 0 && { flexGrow: 1 }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            colors={[palette.accent]}
            tintColor={palette.accent}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {pending.length === 0 ? (
          <EmptyState emoji="🛡️" title={t('approvalsEmpty')} />
        ) : (
          pending.map((approval) => (
            <View key={approval.id} style={{ marginBottom: spacing.md }}>
              <ApprovalCard
                approval={approval}
                agentName={agentName(approval.agentId)}
                onDecide={(decision) => useData.getState().resolveApproval(approval.id, decision)}
              />
              <Pressable
                onPress={() => router.push({ pathname: '/agent/[id]', params: { id: approval.agentId } })}
                style={[styles.openChat, { backgroundColor: palette.surface, borderColor: palette.border }]}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={15} color={palette.accent} />
                <Text size={12.5} weight="medium" color={palette.accent} style={{ flex: 1 }}>
                  {t('approvalsOpenChat')}
                </Text>
                <Ionicons name="chevron-forward" size={15} color={palette.textFaint} />
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  openChat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.xs,
  },
});
