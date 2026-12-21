import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  NativeSyntheticEvent,
  NativeScrollEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { FileRef, Message, QueueItem } from '@openbot-mobile/contracts';
import { Screen } from '../../../src/components/Screen';
import { Header } from '../../../src/components/Header';
import { Text } from '../../../src/components/Text';
import { MessageBubble } from '../../../src/components/MessageBubble';
import { ApprovalCard } from '../../../src/components/ApprovalCard';
import { Composer } from '../../../src/components/Composer';
import { EmptyState, IconButton, Spinner } from '../../../src/components/ui';
import { useData } from '../../../src/store/data';
import { useSession } from '../../../src/store/session';
import { useSettings } from '../../../src/store/settings';
import { translate } from '../../../src/lib/i18n';
import { autoTextStyle } from '../../../src/lib/bidi';
import { AGENT_STATUS_KEY, CONN_KEY } from '../../../src/lib/status';
import { radius, spacing, usePalette } from '../../../src/lib/theme';

const EMPTY_MESSAGES: Message[] = [];
const EMPTY_QUEUE: QueueItem[] = [];

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const agentId = typeof id === 'string' ? id : '';
  const router = useRouter();
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => translate(lang, key, params),
    [lang],
  );

  const agent = useData((s) => s.agents.find((a) => a.id === agentId));
  const agentsLoaded = useData((s) => s.agentsLoaded);
  const messages = useData((s) => s.messages[agentId] ?? EMPTY_MESSAGES);
  const hasMore = useData((s) => s.hasMore[agentId] ?? false);
  const loaded = useData((s) => s.messagesLoaded[agentId] ?? false);
  const loadingOlder = useData((s) => s.messagesLoading[agentId] ?? false);
  const agentStatus = useData((s) => s.statuses[agentId] ?? 'idle');
  const queue = useData((s) => s.queue[agentId] ?? EMPTY_QUEUE);
  const allApprovals = useData((s) => s.approvals);
  const connStatus = useSession((s) => s.status);

  const pendingApprovals = useMemo(
    () => allApprovals.filter((a) => a.agentId === agentId && a.status === 'pending'),
    [allApprovals, agentId],
  );

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const atBottomRef = useRef(true);
  const [clearingQueue, setClearingQueue] = useState(false);
  const settingUpRef = useRef(false);

  useEffect(() => {
    if (!agentId) return;
    useData.getState().setCurrentAgent(agentId);
    void useData.getState().loadMessages(agentId);
    return () => {
      if (useData.getState().currentAgentId === agentId) {
        useData.getState().setCurrentAgent(null);
      }
    };
  }, [agentId]);

  useEffect(() => {
    if (agentId && connStatus === 'connected' && !loaded) {
      void useData.getState().loadMessages(agentId);
    }
  }, [agentId, connStatus, loaded]);

  const busy = agentStatus === 'running' || agentStatus === 'waiting_approval';

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    atBottomRef.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 90;
  };

  const onContentSizeChange = () => {
    if (atBottomRef.current) {
      scrollRef.current?.scrollToEnd({ animated: false });
    }
  };

  const send = (text: string, attachments: FileRef[]) => {
    atBottomRef.current = true;
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    void useData.getState().sendMessage(agentId, text, attachments);
  };

  const stop = () => {
    void useData.getState().stopAgent(agentId, false);
  };

  const clearQueue = async () => {
    setClearingQueue(true);
    try {
      for (const item of queue) {
        if (item.state === 'queued') {
          await useData.getState().cancelQueueItem(agentId, item.id);
        }
      }
    } finally {
      setClearingQueue(false);
    }
  };

  const openFiles = () => {
    router.push({ pathname: '/agent/[id]/files', params: { id: agentId } });
  };

  const openEdit = () => {
    router.push({ pathname: '/agent/[id]/edit', params: { id: agentId } });
  };

  if (!agent) {
    if (!agentsLoaded) {
      return (
        <Screen edges={['top', 'bottom']}>
          <Header title={t('loading')} onBack={() => router.back()} />
          <View style={styles.center}>
            <Spinner size="large" />
          </View>
        </Screen>
      );
    }
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title={t('agentsTitle')} onBack={() => router.back()} />
        <EmptyState icon="help-circle-outline" title={t('errNotFound')} />
      </Screen>
    );
  }

  const subtitle =
    connStatus !== 'connected'
      ? t(CONN_KEY[connStatus])
      : agent.archived
        ? t('agentsFilterArchived')
        : t(AGENT_STATUS_KEY[agentStatus]);

  return (
    <Screen edges={['top', 'bottom']} keyboard>
      <Header
        title={`${agent.emoji} ${agent.name}`}
        subtitle={subtitle}
        onBack={() => router.back()}
        border
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconButton
              icon="folder-open-outline"
              size={19}
              color={palette.textMuted}
              onPress={openFiles}
              accessibilityLabel={t('chatOpenFiles')}
            />
            <IconButton
              icon="create-outline"
              size={19}
              color={palette.textMuted}
              onPress={openEdit}
              accessibilityLabel={t('chatEditAgent')}
            />
          </View>
        }
      />

      {connStatus !== 'connected' ? (
        <View
          style={[
            styles.offlineBar,
            {
              backgroundColor: connStatus === 'offline' ? palette.dangerSoft : palette.warningSoft,
              borderBottomColor: palette.border,
            },
          ]}
        >
          <Ionicons
            name="cloud-offline-outline"
            size={14}
            color={connStatus === 'offline' ? palette.danger : palette.warning}
          />
          <Text
            size={12}
            color={connStatus === 'offline' ? palette.danger : palette.warning}
            style={{ flex: 1 }}
          >
            {t(connStatus === 'offline' ? 'agentsOfflineBanner' : 'agentsReconnectingBanner')}
          </Text>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={styles.messages}
        onScroll={onScroll}
        scrollEventThrottle={60}
        onContentSizeChange={onContentSizeChange}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {hasMore ? (
          <Pressable
            onPress={() => void useData.getState().loadOlder(agentId)}
            disabled={loadingOlder}
            style={[styles.olderBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}
          >
            {loadingOlder ? <Spinner size="small" /> : <Ionicons name="chevron-up" size={15} color={palette.textMuted} />}
            <Text size={12.5} color={palette.textMuted}>
              {t(loadingOlder ? 'chatLoadingOlder' : 'chatOlder')}
            </Text>
          </Pressable>
        ) : null}

        {messages.length === 0 ? (
          loaded ? (
            <EmptyState emoji={agent.emoji} title={t('chatEmptyTitle')} body={t('chatEmptyBody')} />
          ) : (
            <View style={styles.center}>
              <Spinner size="large" />
            </View>
          )
        ) : (
          messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              agentName={agent.name}
              onRetry={(m) => void useData.getState().retryMessage(agentId, m.id)}
              onRetryLocal={(m) => void useData.getState().retryLocalMessage(agentId, m.id)}
            />
          ))
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: spacing.md }}>
        {pendingApprovals.map((approval) => (
          <ApprovalCard
            key={approval.id}
            approval={approval}
            agentName={agent.name}
            onDecide={(decision) => useData.getState().resolveApproval(approval.id, decision)}
          />
        ))}

        {queue.length > 0 ? (
          <View
            style={[
              styles.queueCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View style={styles.queueHeader}>
              <Ionicons name="layers-outline" size={15} color={palette.accent} />
              <Text size={12.5} weight="semi" color={palette.text} style={{ flex: 1 }}>
                {t('chatQueuedTitle', { count: queue.length })}
              </Text>
              <Pressable onPress={() => void clearQueue()} disabled={clearingQueue} hitSlop={6}>
                <Text size={12} weight="semi" color={palette.danger}>
                  {t('chatQueueClear')}
                </Text>
              </Pressable>
            </View>
            {queue.map((item) => (
              <View key={item.id} style={styles.queueItem}>
                <Text
                  size={12.5}
                  color={palette.textMuted}
                  numberOfLines={1}
                  style={[{ flex: 1 }, autoTextStyle(item.text || '📎', lang === 'fa' ? 'rtl' : 'ltr')]}
                >
                  {item.text || '📎'}
                </Text>
                <Pressable
                  hitSlop={8}
                  onPress={() => void useData.getState().cancelQueueItem(agentId, item.id)}
                >
                  <Ionicons name="close-circle" size={17} color={palette.textFaint} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      <Composer
        agentId={agentId}
        busy={busy}
        onSend={(text, attachments) => send(text, attachments)}
        onStop={stop}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  messages: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    flexGrow: 1,
  },
  offlineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.lg,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  olderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: spacing.sm,
  },
  queueCard: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
    gap: 5,
  },
  queueHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  queueItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 2 },
});
