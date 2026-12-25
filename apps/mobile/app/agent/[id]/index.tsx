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
import * as Clipboard from 'expo-clipboard';
import type { FileRef, Message, PinnedMessage, QueueItem } from '@openbot-mobile/contracts';
import { Screen } from '../../../src/components/Screen';
import { Header } from '../../../src/components/Header';
import { Text } from '../../../src/components/Text';
import { MessageBubble } from '../../../src/components/MessageBubble';
import { ApprovalCard } from '../../../src/components/ApprovalCard';
import { Composer, type ComposerInsertRequest } from '../../../src/components/Composer';
import { ChatSearchSheet } from '../../../src/components/ChatSearchSheet';
import { HostStartPill } from '../../../src/components/HostStartPill';
import { EmptyState, IconButton, ListRow, Sheet, Spinner } from '../../../src/components/ui';
import { useData } from '../../../src/store/data';
import { useSession } from '../../../src/store/session';
import { useSettings } from '../../../src/store/settings';
import { formatNumber, formatTime, translate } from '../../../src/lib/i18n';
import { autoTextStyle } from '../../../src/lib/bidi';
import { canPinMessage } from '../../../src/lib/pins';
import { isLocalHostUrl } from '../../../src/lib/hostControl';
import { buildQuoteBlock, canQuoteMessage } from '../../../src/lib/quotes';
import { firstUnreadMessage, firstUnreadTargetId } from '../../../src/lib/unread';
import { AGENT_STATUS_KEY, CONN_KEY } from '../../../src/lib/status';
import { radius, spacing, usePalette } from '../../../src/lib/theme';

const EMPTY_MESSAGES: Message[] = [];
const EMPTY_QUEUE: QueueItem[] = [];
const EMPTY_PINS: PinnedMessage[] = [];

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
  const pins = useData((s) => s.pins[agentId] ?? EMPTY_PINS);
  const allApprovals = useData((s) => s.approvals);
  const connStatus = useSession((s) => s.status);
  const connection = useSession((s) => s.connection);
  const localHost = connection ? isLocalHostUrl(connection.url) : false;

  const pendingApprovals = useMemo(
    () => allApprovals.filter((a) => a.agentId === agentId && a.status === 'pending'),
    [allApprovals, agentId],
  );

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const atBottomRef = useRef(true);
  const messageYRef = useRef<Record<string, number>>({});
  const [clearingQueue, setClearingQueue] = useState(false);
  const [actionMessage, setActionMessage] = useState<Message | null>(null);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [insertRequest, setInsertRequest] = useState<ComposerInsertRequest | null>(null);
  const insertIdRef = useRef(0);
  const settingUpRef = useRef(false);
  const unreadJumpRef = useRef<{ agentId: string; messageId: string | null; readAt: string | null } | null>(
    null,
  );
  const unreadJumpedRef = useRef(false);

  useEffect(() => {
    if (!agentId) return;
    const data = useData.getState();
    // Capture the first unread target (and the previous read marker as a fallback
    // for replies whose events were missed) before opening the chat clears the badge.
    const before = data.chatStates[agentId];
    const target = firstUnreadTargetId(before, data.messages[agentId] ?? EMPTY_MESSAGES);
    unreadJumpRef.current = { agentId, messageId: target, readAt: before?.lastReadAt ?? null };
    unreadJumpedRef.current = false;
    if (target) atBottomRef.current = false;
    data.setCurrentAgent(agentId);
    void data.loadMessages(agentId);
    void data.loadPins(agentId);
    return () => {
      unreadJumpRef.current = null;
      unreadJumpedRef.current = false;
      if (useData.getState().currentAgentId === agentId) {
        useData.getState().setCurrentAgent(null);
      }
    };
  }, [agentId]);

  useEffect(() => {
    const pending = unreadJumpRef.current;
    if (!pending || pending.agentId !== agentId || unreadJumpedRef.current) return;
    if (!loaded) return;
    unreadJumpedRef.current = true;
    unreadJumpRef.current = null;
    let target = pending.messageId;
    if (!target && pending.readAt) {
      const serverMessages = useData.getState().messages[agentId] ?? EMPTY_MESSAGES;
      target = firstUnreadMessage(serverMessages, pending.readAt)?.id ?? null;
      if (target) atBottomRef.current = false;
    }
    if (target) void jumpToMessage(target, { silentMissing: true });
  }, [agentId, loaded]);

  useEffect(() => {
    if (agentId && connStatus === 'connected' && !loaded) {
      void useData.getState().loadMessages(agentId);
    }
  }, [agentId, connStatus, loaded]);

  useEffect(() => {
    if (agentId && connStatus === 'connected') {
      void useData.getState().loadPins(agentId);
    }
  }, [agentId, connStatus]);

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
    return useData.getState().sendMessage(agentId, text, attachments);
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
    setMenuOpen(false);
    router.push({ pathname: '/agent/[id]/files', params: { id: agentId } });
  };

  const openEdit = () => {
    setMenuOpen(false);
    router.push({ pathname: '/agent/[id]/edit', params: { id: agentId } });
  };

  const fallbackDir = lang === 'fa' ? 'rtl' : 'ltr';
  const actionTarget = actionMessage
    ? (messages.find((message) => message.id === actionMessage.id) ?? actionMessage)
    : null;

  function scrollToMessage(messageId: string, attempt = 0): void {
    const y = messageYRef.current[messageId];
    if (y === undefined) {
      if (attempt < 12) setTimeout(() => scrollToMessage(messageId, attempt + 1), 120);
      return;
    }
    atBottomRef.current = false;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - spacing.sm), animated: true });
  }

  async function jumpToMessage(
    messageId: string,
    options: { silentMissing?: boolean } = {},
  ): Promise<void> {
    const hasMessage = () =>
      (useData.getState().messages[agentId] ?? []).some((message) => message.id === messageId);
    let guard = 0;
    while (!hasMessage() && useData.getState().nextCursor[agentId] && guard < 20) {
      const before = (useData.getState().messages[agentId] ?? []).length;
      await useData.getState().loadOlder(agentId);
      const after = (useData.getState().messages[agentId] ?? []).length;
      if (after === before) break;
      guard += 1;
    }
    if (!hasMessage()) {
      if (!options.silentMissing) {
        useData.getState().toast(t('chatPinnedMessageMissing'), 'error');
      }
      return;
    }
    setTimeout(() => scrollToMessage(messageId), 180);
  }

  async function jumpToPin(pin: PinnedMessage): Promise<void> {
    setPinsOpen(false);
    await jumpToMessage(pin.messageId);
  }

  const copyMessage = (message: Message) => {
    const text = message.parts
      .filter((part) => part.type === 'text')
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join('\n');
    if (!text) return;
    void Clipboard.setStringAsync(text);
    useData.getState().toast(t('chatMessageCopied'), 'success');
    setActionMessage(null);
  };

  const quoteMessage = (message: Message) => {
    const block = buildQuoteBlock(message);
    if (!block) return;
    setActionMessage(null);
    insertIdRef.current += 1;
    setInsertRequest({ id: insertIdRef.current, block });
  };

  const togglePin = (message: Message) => {
    setActionMessage(null);
    void useData.getState().setMessagePinned(agentId, message.id, !message.pinned);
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
              icon="search-outline"
              size={19}
              color={palette.textMuted}
              onPress={() => setSearchOpen(true)}
              accessibilityLabel={t('chatSearch')}
            />
            <View>
              <IconButton
                icon="pin-outline"
                size={19}
                color={palette.textMuted}
                onPress={() => setPinsOpen(true)}
                accessibilityLabel={t('chatPinnedOpen', { count: pins.length })}
              />
              {pins.length > 0 ? (
                <View
                  pointerEvents="none"
                  style={[styles.pinBadge, { backgroundColor: palette.accent }]}
                >
                  <Text size={9} weight="bold" color={palette.accentText} align="center">
                    {formatNumber(pins.length, lang)}
                  </Text>
                </View>
              ) : null}
            </View>
            <IconButton
              icon="ellipsis-horizontal"
              size={20}
              color={palette.textMuted}
              onPress={() => setMenuOpen(true)}
              accessibilityLabel={t('chatAgentActions')}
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
          {localHost && connStatus !== 'connecting' ? (
            <HostStartPill color={connStatus === 'offline' ? palette.danger : palette.warning} />
          ) : null}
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
            <View
              key={message.id}
              onLayout={(event) => {
                messageYRef.current[message.id] = event.nativeEvent.layout.y;
              }}
            >
              <MessageBubble
                message={message}
                agentName={agent.name}
                onRetry={(m) => void useData.getState().retryMessage(agentId, m.id)}
                onRetryLocal={(m) => void useData.getState().retryLocalMessage(agentId, m.id)}
                onLongPress={(m) => setActionMessage(m)}
              />
            </View>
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
        onSend={send}
        onStop={stop}
        insertTextRequest={insertRequest}
      />

      <Sheet
        visible={actionTarget !== null}
        onClose={() => setActionMessage(null)}
        title={t('chatMessageActions')}
      >
        {actionTarget ? (
          <>
            {actionTarget.parts.some((part) => part.type === 'text' && part.text.trim()) ? (
              <ListRow
                icon="copy-outline"
                title={t('chatCopyMessage')}
                onPress={() => copyMessage(actionTarget)}
              />
            ) : null}
            {canQuoteMessage(actionTarget) ? (
              <ListRow
                icon="chatbox-ellipses-outline"
                title={t('chatQuoteMessage')}
                onPress={() => quoteMessage(actionTarget)}
              />
            ) : null}
            <ListRow
              icon={actionTarget.pinned ? 'pin' : 'pin-outline'}
              iconColor={
                actionTarget.pinned || canPinMessage(actionTarget) ? palette.accent : palette.textFaint
              }
              title={t(actionTarget.pinned ? 'chatUnpinMessage' : 'chatPinMessage')}
              subtitle={
                actionTarget.pinned || canPinMessage(actionTarget)
                  ? undefined
                  : t('chatPinUnavailable')
              }
              onPress={
                actionTarget.pinned || canPinMessage(actionTarget)
                  ? () => togglePin(actionTarget)
                  : undefined
              }
              last
            />
          </>
        ) : null}
      </Sheet>

      <Sheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={t('chatAgentActions')}
      >
        <ListRow
          icon="folder-open-outline"
          title={t('chatOpenFiles')}
          onPress={openFiles}
        />
        <ListRow
          icon="create-outline"
          title={t('chatEditAgent')}
          onPress={openEdit}
          last
        />
      </Sheet>

      <ChatSearchSheet
        visible={searchOpen}
        agentId={agentId}
        onClose={() => setSearchOpen(false)}
        onJump={(messageId) => {
          setSearchOpen(false);
          void jumpToMessage(messageId);
        }}
      />

      <Sheet
        visible={pinsOpen}
        onClose={() => setPinsOpen(false)}
        title={t('chatPinnedTitle')}
        scroll
      >
        {pins.length === 0 ? (
          <EmptyState
            icon="pin-outline"
            title={t('chatPinnedEmptyTitle')}
            body={t('chatPinnedEmptyBody')}
          />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {pins.map((pin) => (
              <View
                key={pin.messageId}
                style={[
                  styles.pinRow,
                  { backgroundColor: palette.surfaceAlt, borderColor: palette.border },
                ]}
              >
                <Pressable
                  style={{ flex: 1, gap: 4 }}
                  onPress={() => void jumpToPin(pin)}
                  accessibilityRole="button"
                  accessibilityLabel={t('chatPinnedJump')}
                >
                  <View style={styles.pinRowMeta}>
                    <Ionicons name="pin" size={12} color={palette.accent} />
                    <Text size={11.5} weight="semi" color={palette.accent}>
                      {t(pin.author === 'user' ? 'chatPinAuthorUser' : 'chatPinAuthorAssistant')}
                    </Text>
                    <Text size={11} color={palette.textFaint}>
                      {formatTime(pin.createdAt, lang)}
                    </Text>
                  </View>
                  <Text
                    size={13.5}
                    color={palette.text}
                    numberOfLines={3}
                    style={autoTextStyle(pin.text || '📎', fallbackDir)}
                  >
                    {pin.text || '📎'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    void useData.getState().setMessagePinned(agentId, pin.messageId, false)
                  }
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('chatUnpinMessage')}
                  style={styles.pinUnpin}
                >
                  <Ionicons name="pin-outline" size={17} color={palette.textMuted} />
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </Sheet>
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
  pinBadge: {
    position: 'absolute',
    top: 2,
    end: 2,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  pinRowMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pinUnpin: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
