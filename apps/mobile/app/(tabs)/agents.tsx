import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Agent } from '@openbot-mobile/contracts';
import { Screen } from '../../src/components/Screen';
import { Header } from '../../src/components/Header';
import { Text } from '../../src/components/Text';
import { HostStartPill } from '../../src/components/HostStartPill';
import {
  EmptyState,
  IconBadge,
  IconButton,
  ListRow,
  Segmented,
  Sheet,
  Spinner,
} from '../../src/components/ui';
import { useData } from '../../src/store/data';
import { useSession } from '../../src/store/session';
import { useSettings } from '../../src/store/settings';
import { getApiClient } from '../../src/lib/client';
import { describeApiError } from '../../src/lib/api';
import { formatNumber, translate } from '../../src/lib/i18n';
import { autoTextStyle, isolate } from '../../src/lib/bidi';
import { isLocalHostUrl } from '../../src/lib/hostControl';
import { AGENT_STATUS_KEY, CONN_KEY, agentStatusColor, connColor } from '../../src/lib/status';
import { radius, spacing, usePalette } from '../../src/lib/theme';
import type { AgentStatus } from '@openbot-mobile/contracts';

export default function AgentsScreen() {
  const router = useRouter();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const lang = useSettings((s) => s.language);
  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => translate(lang, key, params),
    [lang],
  );

  const agents = useData((s) => s.agents);
  const statuses = useData((s) => s.statuses);
  const approvals = useData((s) => s.approvals);
  const chatStates = useData((s) => s.chatStates);
  const agentsRefreshing = useData((s) => s.agentsRefreshing);
  const refreshAgents = useData((s) => s.refreshAgents);
  const status = useSession((s) => s.status);
  const connection = useSession((s) => s.connection);
  const localHost = connection ? isLocalHostUrl(connection.url) : false;

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'active' | 'archived'>('active');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshAgents();
    await useData.getState().refreshApprovals();
    setRefreshing(false);
  };

  useEffect(() => {
    if (status === 'connected') {
      void useData.getState().refreshAgents();
      void useData.getState().refreshApprovals();
    }
  }, [status]);

  const pendingByAgent = useMemo(() => {
    const map: Record<string, number> = {};
    for (const approval of approvals) {
      if (approval.status !== 'pending') continue;
      map[approval.agentId] = (map[approval.agentId] ?? 0) + 1;
    }
    return map;
  }, [approvals]);

  const pendingTotal = useMemo(
    () => approvals.filter((a) => a.status === 'pending').length,
    [approvals],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return agents.filter((agent) => {
      if (filter === 'active' && agent.archived) return false;
      if (filter === 'archived' && !agent.archived) return false;
      if (!q) return true;
      return (
        agent.name.toLowerCase().includes(q) ||
        agent.description.toLowerCase().includes(q) ||
        agent.emoji.includes(q)
      );
    });
  }, [agents, filter, query]);

  const selected = selectedId ? agents.find((a) => a.id === selectedId) ?? null : null;

  const openActions = (agent: Agent) => {
    setSelectedId(agent.id);
    setSheetOpen(true);
  };

  const runAction = async (fn: () => Promise<unknown>, successKey?: string) => {
    setSheetOpen(false);
    try {
      await fn();
      await refreshAgents();
      if (successKey) useData.getState().toast(t(successKey), 'success');
    } catch (err) {
      const d = describeApiError(err);
      useData.getState().toast(t(d.key), 'error');
    }
  };

  const togglePin = (agent: Agent) => runAction(() => getApiClient().updateAgent(agent.id, { pinned: !agent.pinned }));

  const toggleArchive = (agent: Agent) =>
    runAction(async () => {
      await getApiClient().updateAgent(agent.id, { archived: !agent.archived });
      return null;
    }, agent.archived ? 'agentRestored' : 'agentArchivedToast');

  const confirmDelete = (agent: Agent) => {
    setSheetOpen(false);
    setTimeout(() => {
      Alert.alert(t('agentDeleteConfirmTitle'), t('agentDeleteConfirmBody', { name: agent.name }), [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('agentDeleteKeepFiles'),
          style: 'destructive',
          onPress: () => {
            void runAction(() => getApiClient().deleteAgent(agent.id, false), 'agentDeleted');
          },
        },
        {
          text: t('agentDeleteWithFiles'),
          style: 'destructive',
          onPress: () => {
            void runAction(() => getApiClient().deleteAgent(agent.id, true), 'agentDeleted');
          },
        },
      ]);
    }, 250);
  };

  const renderAgent = ({ item }: { item: Agent }) => {
    const effectiveStatus: AgentStatus = statuses[item.id] ?? 'idle';
    const pending = pendingByAgent[item.id] ?? 0;
    const statusColor = agentStatusColor(effectiveStatus, palette);
    const chatState = chatStates[item.id];
    const unread = chatState?.unread.length ?? 0;
    const lastMessage = chatState?.lastMessage ?? null;
    const preview = lastMessage
      ? lastMessage.role === 'user'
        ? t('agentsLastMessageYou', { text: lastMessage.preview })
        : lastMessage.preview
      : item.description || t('agentNoDescription');
    return (
      <Pressable
        onPress={() =>
          router.push({ pathname: '/agent/[id]', params: { id: item.id } })
        }
        onLongPress={() => openActions(item)}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            opacity: pressed ? 0.88 : 1,
          },
        ]}
      >
        <IconBadge emoji={item.emoji} color={item.color} size={46} fontSize={23} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.titleRow}>
            {item.pinned ? <Ionicons name="pin" size={12} color={palette.accent} /> : null}
            <Text
              size={15.5}
              weight="bold"
              numberOfLines={1}
              style={[{ flexShrink: 1 }, autoTextStyle(item.name, lang === 'fa' ? 'rtl' : 'ltr')]}
            >
              {item.name}
            </Text>
            {pending > 0 ? (
              <View style={[styles.pendingBadge, { backgroundColor: palette.warningSoft }]}>
                <Ionicons name="shield-checkmark" size={11} color={palette.warning} />
                <Text size={10.5} weight="semi" color={palette.warning}>
                  {pending}
                </Text>
              </View>
            ) : null}
            {unread > 0 ? (
              <View
                accessible
                accessibilityLabel={t('agentsUnread', { count: unread })}
                style={[styles.unreadBadge, { backgroundColor: palette.accent }]}
              >
                <Text size={10.5} weight="bold" color={palette.accentText}>
                  {formatNumber(unread, lang)}
                </Text>
              </View>
            ) : null}
          </View>
          <Text
            size={12.5}
            color={unread > 0 ? palette.text : palette.textMuted}
            weight={unread > 0 ? 'semi' : 'regular'}
            numberOfLines={1}
            style={autoTextStyle(preview, lang === 'fa' ? 'rtl' : 'ltr')}
          >
            {preview}
          </Text>
          <View style={styles.statusRow}>
            {effectiveStatus === 'running' ? (
              <Spinner size="small" color={statusColor} />
            ) : (
              <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            )}
            <Text size={11.5} color={effectiveStatus === 'idle' ? palette.textFaint : statusColor}>
              {t(AGENT_STATUS_KEY[effectiveStatus])}
            </Text>
          </View>
        </View>
        <IconButton
          icon="ellipsis-vertical"
          size={18}
          color={palette.textMuted}
          onPress={() => openActions(item)}
          accessibilityLabel={t('more')}
        />
      </Pressable>
    );
  };

  const listHeader = (
    <View>
      <View style={[styles.search, { backgroundColor: palette.inputBg, borderColor: palette.border }]}>
        <Ionicons name="search-outline" size={17} color={palette.textFaint} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('agentsSearchPlaceholder')}
          placeholderTextColor={palette.textFaint}
          style={[
            styles.searchInput,
            {
              color: palette.text,
              textAlign: lang === 'fa' ? 'right' : 'left',
              writingDirection: lang === 'fa' ? 'rtl' : 'ltr',
            },
          ]}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={17} color={palette.textFaint} />
          </Pressable>
        ) : null}
      </View>

      {pendingTotal > 0 ? (
        <Pressable
          onPress={() => router.push('/approvals')}
          style={[
            styles.approvalsBanner,
            { backgroundColor: palette.warningSoft, borderColor: palette.warning },
          ]}
        >
          <Ionicons name="shield-checkmark-outline" size={19} color={palette.warning} />
          <Text size={13.5} weight="semi" color={palette.warning} style={{ flex: 1 }}>
            {t('agentsPendingApprovals', { count: pendingTotal })}
          </Text>
          <Ionicons name="chevron-forward" size={17} color={palette.warning} />
        </Pressable>
      ) : null}

      {status !== 'connected' && connection ? (
        <View
          style={[
            styles.connBanner,
            {
              backgroundColor: status === 'offline' ? palette.dangerSoft : palette.warningSoft,
              borderColor: status === 'offline' ? palette.danger : palette.warning,
            },
          ]}
        >
          <Pressable
            onPress={() => useSession.getState().reconnect()}
            style={styles.connBannerMain}
            accessibilityRole="button"
            accessibilityLabel={t('retry')}
          >
            <Ionicons
              name={status === 'offline' ? 'cloud-offline-outline' : 'sync-outline'}
              size={17}
              color={status === 'offline' ? palette.danger : palette.warning}
            />
            <Text
              size={12.5}
              color={status === 'offline' ? palette.danger : palette.warning}
              style={{ flex: 1, lineHeight: 19 }}
            >
              {t(
                status === 'offline'
                  ? 'agentsOfflineBanner'
                  : status === 'connecting'
                    ? 'agentsConnectingBanner'
                    : 'agentsReconnectingBanner',
              )}
            </Text>
          </Pressable>
          {localHost && status !== 'connecting' ? (
            <HostStartPill color={status === 'offline' ? palette.danger : palette.warning} />
          ) : null}
        </View>
      ) : null}

      <View style={styles.filterRow}>
        <View style={{ flex: 1 }}>
          <Segmented<'active' | 'archived'>
            compact
            options={[
              { value: 'active', label: t('agentsFilterActive') },
              { value: 'archived', label: t('agentsFilterArchived') },
            ]}
            value={filter}
            onChange={setFilter}
          />
        </View>
      </View>
    </View>
  );

  const listEmpty = (
    <EmptyState
      emoji={filter === 'archived' ? '🗂️' : '🤖'}
      title={filter === 'archived' ? t('agentsEmptyArchivedTitle') : t('agentsEmptyTitle')}
      body={query ? undefined : filter === 'archived' ? undefined : t('agentsEmptyBody')}
      action={
        filter === 'active' && !query ? (
          <Pressable
            onPress={() => router.push('/agent/new')}
            style={[styles.emptyBtn, { backgroundColor: palette.accent }]}
          >
            <Ionicons name="add" size={18} color={palette.accentText} />
            <Text size={14} weight="semi" color={palette.accentText}>
              {t('agentsNew')}
            </Text>
          </Pressable>
        ) : null
      }
    />
  );

  return (
    <Screen edges={['top']}>
      <Header
        title={t('agentsTitle')}
        subtitle={connection ? `${connection.name ? `${connection.name} · ` : ''}${t(CONN_KEY[status])}` : t('statusIdle')}
        left={
          <HeaderStatusDot color={connColor(status, palette)} />
        }
        right={
          <IconButton
            icon="refresh-outline"
            onPress={() => void onRefresh()}
            color={palette.textMuted}
            disabled={agentsRefreshing || refreshing}
          />
        }
      />
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={renderAgent}
        extraData={chatStates}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + 110 },
          filtered.length === 0 && { flexGrow: 1 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            colors={[palette.accent]}
            tintColor={palette.accent}
          />
        }
      />

      <Pressable
        onPress={() => router.push('/agent/new')}
        accessibilityLabel={t('agentsNew')}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: palette.accent,
            bottom: insets.bottom + 22,
            opacity: pressed ? 0.88 : 1,
            shadowColor: palette.shadow,
          },
        ]}
      >
        <Ionicons name="add" size={28} color={palette.accentText} />
      </Pressable>

      <Sheet
        visible={sheetOpen && Boolean(selected)}
        onClose={() => setSheetOpen(false)}
        title={selected?.name}
      >
        {selected ? (
          <View style={{ marginHorizontal: -spacing.md }}>
            <ListRow
              icon={selected.pinned ? 'pin-outline' : 'pin'}
              title={selected.pinned ? t('agentUnpin') : t('agentPin')}
              onPress={() => {
                setSheetOpen(false);
                togglePin(selected);
              }}
            />
            <ListRow
              icon="create-outline"
              title={t('edit')}
              onPress={() => {
                setSheetOpen(false);
                router.push({ pathname: '/agent/[id]/edit', params: { id: selected.id } });
              }}
            />
            <ListRow
              icon={selected.archived ? 'refresh-circle-outline' : 'archive-outline'}
              title={selected.archived ? t('formUnarchive') : t('formArchive')}
              onPress={() => {
                setSheetOpen(false);
                void toggleArchive(selected);
              }}
            />
            <ListRow
              icon="trash-outline"
              title={t('agentDelete')}
              destructive
              last
              onPress={() => confirmDelete(selected)}
            />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}

function HeaderStatusDot({ color }: { color: string }) {
  return (
    <View style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
    </View>
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 10,
  },
  approvalsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginBottom: spacing.md,
  },
  connBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 1,
    marginBottom: spacing.md,
  },
  connBannerMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  filterRow: { flexDirection: 'row', marginBottom: spacing.md },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm + 2,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  unreadBadge: {
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
    borderRadius: radius.md,
  },
  fab: {
    position: 'absolute',
    end: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
});
