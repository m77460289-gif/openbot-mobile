import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Message, ToolCallPart } from '@openbot-mobile/contracts';
import { Text } from './Text';
import { Markdown } from './Markdown';
import { useData } from '../store/data';
import { useSettings } from '../store/settings';
import { translate, formatNumber, formatTime } from '../lib/i18n';
import { autoTextStyle, isolate } from '../lib/bidi';
import { monoFont, radius, spacing, usePalette } from '../lib/theme';

function statusColor(status: string, palette: ReturnType<typeof usePalette>): string {
  if (status === 'completed') return palette.success;
  if (status === 'failed') return palette.danger;
  if (status === 'in_progress') return palette.accent;
  return palette.warning;
}

function kindIcon(kind: string, name: string): React.ComponentProps<typeof Ionicons>['name'] {
  const value = `${kind} ${name}`.toLowerCase();
  if (value.includes('shell') || value.includes('bash') || value.includes('terminal')) return 'terminal-outline';
  if (value.includes('edit') || value.includes('write') || value.includes('create')) return 'create-outline';
  if (value.includes('read') || value.includes('view')) return 'document-text-outline';
  if (value.includes('search') || value.includes('grep') || value.includes('glob')) return 'search-outline';
  if (value.includes('fetch') || value.includes('web')) return 'globe-outline';
  if (value.includes('task') || value.includes('agent')) return 'git-branch-outline';
  return 'construct-outline';
}

function DetailBlock({ label, value }: { label: string; value: string }) {
  const palette = usePalette();
  if (!value || value === 'undefined' || value === 'null') return null;
  return (
    <View style={{ marginTop: spacing.sm }}>
      <Text size={11} weight="semi" color={palette.textFaint} style={{ marginBottom: 4 }}>
        {label}
      </Text>
      <View style={[styles.detailBox, { backgroundColor: palette.codeBg, borderColor: palette.border }]}>
        <Text
          size={11.5}
          color={palette.codeText}
          style={{ fontFamily: monoFont, lineHeight: 17, writingDirection: 'ltr', textAlign: 'left' }}
          align="left"
          selectable
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

function stringify(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  try {
    const text = JSON.stringify(value, null, 2);
    return text.length > 6000 ? `${text.slice(0, 6000)}\n…` : text;
  } catch {
    return String(value);
  }
}

export function ToolCallCard({ part }: { part: ToolCallPart }) {
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const fallbackDir = lang === 'fa' ? 'rtl' : 'ltr';
  const [open, setOpen] = useState(false);
  const title = part.title || part.name || 'Tool';
  const subtitle = [part.kind, part.name].filter(Boolean).join(' · ');
  const color = statusColor(part.status, palette);
  const hasDetails = Boolean(
    part.rawInput !== undefined ||
      part.rawOutput !== undefined ||
      part.content !== undefined ||
      (part.locations && part.locations.length > 0),
  );
  return (
    <View style={[styles.toolCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Pressable
        onPress={() => hasDetails && setOpen((v) => !v)}
        style={({ pressed }) => [styles.toolHeader, pressed && { opacity: 0.8 }]}
      >
        <View style={[styles.toolIcon, { backgroundColor: `${color}1F` }]}>
          <Ionicons name={kindIcon(part.kind, part.name)} size={16} color={color} />
        </View>
        <View style={{ flex: 1 }}>
          <Text size={13.5} weight="semi" numberOfLines={2} style={autoTextStyle(title, fallbackDir)}>
            {title}
          </Text>
          {subtitle ? (
            <Text
              size={11}
              color={palette.textFaint}
              numberOfLines={1}
              style={{ marginTop: 1, writingDirection: 'ltr', textAlign: 'left' }}
              align="left"
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
        {part.status === 'in_progress' ? (
          <Ionicons name="ellipsis-horizontal-circle" size={17} color={color} />
        ) : (
          <Ionicons
            name={
              part.status === 'completed'
                ? 'checkmark-circle'
                : part.status === 'failed'
                  ? 'close-circle'
                  : 'time-outline'
            }
            size={17}
            color={color}
          />
        )}
        {hasDetails ? (
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={15} color={palette.textFaint} />
        ) : null}
      </Pressable>
      {open ? (
        <View style={[styles.toolBody, { borderTopColor: palette.border }]}>
          {part.locations && part.locations.length > 0 ? (
            <View style={styles.locations}>
              {part.locations.map((loc, i) => (
                <View key={i} style={[styles.locationChip, { backgroundColor: palette.surfaceAlt }]}>
                  <Ionicons name="document-outline" size={11} color={palette.textMuted} />
                  <Text
                    size={11}
                    color={palette.textMuted}
                    align="left"
                    style={{ fontFamily: monoFont, writingDirection: 'ltr', textAlign: 'left' }}
                  >
                    {loc.path ?? ''}
                    {loc.line ? `:${loc.line}` : ''}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          <DetailBlock label={translate(lang, 'chatToolInput')} value={stringify(part.rawInput)} />
          <DetailBlock label={translate(lang, 'chatToolOutput')} value={stringify(part.rawOutput ?? part.content)} />
        </View>
      ) : null}
    </View>
  );
}

function ThinkingBlock({ text, streaming }: { text: string; streaming: boolean }) {
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.thinking, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}>
      <Pressable onPress={() => setOpen((v) => !v)} style={styles.thinkingHeader}>
        <Ionicons name="bulb-outline" size={14} color={palette.textMuted} />
        <Text size={12} weight="medium" color={palette.textMuted} style={{ flex: 1 }}>
          {translate(lang, 'chatThinking')}
          {streaming ? '…' : ''}
        </Text>
        <Text size={11} color={palette.textFaint}>
          {translate(lang, open ? 'chatThinkingHide' : 'chatThinkingShow')}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={13} color={palette.textFaint} />
      </Pressable>
      {open ? (
        <Text
          size={12.5}
          color={palette.textMuted}
          style={[
            styles.thinkingText,
            { borderTopColor: palette.border },
            autoTextStyle(text, lang === 'fa' ? 'rtl' : 'ltr'),
          ]}
          selectable
        >
          {text}
        </Text>
      ) : null}
    </View>
  );
}

function FileChip({ name, path, dark }: { name: string; path: string; dark?: boolean }) {
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  return (
    <View
      style={[
        styles.fileChip,
        {
          backgroundColor: dark ? 'rgba(255,255,255,0.14)' : palette.surfaceAlt,
          borderColor: dark ? 'rgba(255,255,255,0.22)' : palette.border,
        },
      ]}
    >
      <Ionicons name="document-attach-outline" size={14} color={dark ? palette.bubbleUserText : palette.textMuted} />
      <Text
        size={12}
        color={dark ? palette.bubbleUserText : palette.textMuted}
        numberOfLines={1}
        style={[{ flexShrink: 1 }, autoTextStyle(name || path, lang === 'fa' ? 'rtl' : 'ltr')]}
      >
        {isolate(name || path)}
      </Text>
    </View>
  );
}

export function TypingIndicator() {
  const palette = usePalette();
  return (
    <View style={styles.typing}>
      <View style={[styles.typingDot, { backgroundColor: palette.textFaint }]} />
      <View style={[styles.typingDot, { backgroundColor: palette.textMuted }]} />
      <View style={[styles.typingDot, { backgroundColor: palette.accent }]} />
    </View>
  );
}

interface MessageBubbleProps {
  message: Message;
  agentName?: string;
  onRetry: (message: Message) => void;
  onRetryLocal: (message: Message) => void;
  onLongPress: (message: Message) => void;
}

export function MessageBubble({ message, onRetry, onRetryLocal, onLongPress }: MessageBubbleProps) {
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const fallbackDir = lang === 'fa' ? 'rtl' : 'ltr';
  const outboxItem = useData((s) =>
    message.clientMessageId ? s.outbox.find((o) => o.clientMessageId === message.clientMessageId) : undefined,
  );

  if (message.role === 'system') {
    return (
      <Pressable onLongPress={() => onLongPress(message)} delayLongPress={350}>
        <Text size={12} color={palette.textFaint} align="center" style={{ marginVertical: spacing.sm }}>
          {message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')}
        </Text>
      </Pressable>
    );
  }

  if (message.role === 'user') {
    const failed = message.status === 'failed' || message.status === 'cancelled';
    const local = message.id.startsWith('local:');
    return (
      <View style={styles.userRow}>
        <Pressable
          onLongPress={() => onLongPress(message)}
          delayLongPress={350}
          style={[
            styles.userBubble,
            {
              backgroundColor: failed ? palette.dangerSoft : palette.bubbleUser,
              borderColor: failed ? palette.danger : 'transparent',
              borderWidth: failed ? 1 : 0,
            },
          ]}
        >
          {message.parts.map((part) => {
            if (part.type === 'text') {
              return (
                <Text
                  key={part.id}
                  size={15}
                  color={failed ? palette.danger : palette.bubbleUserText}
                  style={[{ lineHeight: 22 }, autoTextStyle(part.text, fallbackDir)]}
                  selectable
                >
                  {part.text}
                </Text>
              );
            }
            if (part.type === 'file') {
              return <FileChip key={part.id} name={part.name} path={part.path} dark={!failed} />;
            }
            return null;
          })}
          <View style={styles.userMeta}>
            {message.pinned ? (
              <View style={styles.pinMeta}>
                <Ionicons
                  name="pin"
                  size={10}
                  color={failed ? palette.danger : 'rgba(255,255,255,0.82)'}
                />
                <Text size={10.5} color={failed ? palette.danger : 'rgba(255,255,255,0.82)'}>
                  {translate(lang, 'chatPinnedShort')}
                </Text>
              </View>
            ) : null}
            {message.status === 'queued' && !failed ? (
              <>
                <Ionicons
                  name="time-outline"
                  size={11}
                  color={outboxItem ? palette.bubbleUserText : 'rgba(255,255,255,0.72)'}
                />
                <Text size={10.5} color={outboxItem ? palette.bubbleUserText : 'rgba(255,255,255,0.72)'}>
                  {outboxItem
                    ? translate(lang, outboxItem.state === 'sending' ? 'chatOutboxSending' : 'chatOutboxPending')
                    : formatTime(message.createdAt, lang)}
                </Text>
              </>
            ) : (
              <Text size={10.5} color={failed ? palette.danger : 'rgba(255,255,255,0.72)'}>
                {formatTime(message.createdAt, lang)}
              </Text>
            )}
          </View>
          {failed ? (
            <View style={styles.failedRow}>
              <Text
                size={11.5}
                color={palette.danger}
                style={[
                  { flex: 1 },
                  autoTextStyle(
                    message.error || translate(lang, message.status === 'cancelled' ? 'chatCancelled' : 'chatFailed'),
                    fallbackDir,
                  ),
                ]}
              >
                {message.error || translate(lang, message.status === 'cancelled' ? 'chatCancelled' : 'chatFailed')}
              </Text>
              <Pressable
                onPress={() => (local ? onRetryLocal(message) : onRetry(message))}
                style={[styles.retryButton, { borderColor: palette.danger }]}
              >
                <Ionicons name="refresh" size={12} color={palette.danger} />
                <Text size={11} weight="semi" color={palette.danger}>
                  {translate(lang, 'chatRetry')}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </Pressable>
      </View>
    );
  }

  const textParts = message.parts.filter((p) => p.type === 'text');
  const hasVisibleText = textParts.some((p) => p.type === 'text' && p.text.trim().length > 0);
  const streaming = message.status === 'streaming' || message.status === 'sent' || message.status === 'queued';
  const usage = message.usage;
  const tokens = usage?.totalTokens ?? usage?.used;
  const cost = usage?.cost && usage.cost.amount > 0 ? `${usage.cost.amount.toFixed(4)} ${usage.cost.currency}` : null;

  return (
    <Pressable onLongPress={() => onLongPress(message)} delayLongPress={400} style={styles.assistantWrap}>
      {message.parts.map((part) => {
        if (part.type === 'text') {
          if (!part.text.trim()) return null;
          return (
            <View key={part.id} style={[styles.assistantText, { backgroundColor: palette.bubbleAssistant, borderColor: palette.border }]}>
              <Markdown text={part.text} />
            </View>
          );
        }
        if (part.type === 'thinking') {
          if (!part.text.trim()) return null;
          return <ThinkingBlock key={part.id} text={part.text} streaming={streaming} />;
        }
        if (part.type === 'tool_call') {
          return <ToolCallCard key={part.id} part={part} />;
        }
        if (part.type === 'file') {
          return <FileChip key={part.id} name={part.name} path={part.path} />;
        }
        if (part.type === 'error') {
          // The failed message already shows `message.error` below; avoid rendering the duplicate box.
          if (message.status === 'failed' && message.error) return null;
          return (
            <View key={part.id} style={[styles.errorBox, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}>
              <Ionicons name="alert-circle" size={15} color={palette.danger} />
              <Text
                size={12.5}
                color={palette.danger}
                style={[{ flex: 1 }, autoTextStyle(part.message, fallbackDir)]}
              >
                {isolate(part.message)}
              </Text>
            </View>
          );
        }
        return null;
      })}

      {streaming && !hasVisibleText ? <TypingIndicator /> : null}

      {message.status === 'failed' ? (
        <View style={[styles.errorBox, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}>
          <Ionicons name="alert-circle" size={15} color={palette.danger} />
          <Text
            size={12.5}
            color={palette.danger}
            style={[
              { flex: 1 },
              autoTextStyle(message.error || translate(lang, 'chatFailed'), fallbackDir),
            ]}
          >
            {message.error || translate(lang, 'chatFailed')}
          </Text>
        </View>
      ) : null}

      {message.status === 'completed' || message.status === 'failed' || message.status === 'cancelled' ? (
        <View style={styles.assistantMeta}>
          {message.pinned ? (
            <View style={styles.pinMeta}>
              <Ionicons name="pin" size={10.5} color={palette.accent} />
              <Text size={10.5} color={palette.accent}>
                {translate(lang, 'chatPinnedShort')}
              </Text>
            </View>
          ) : null}
          <Text size={10.5} color={palette.textFaint}>
            {formatTime(message.completedAt ?? message.createdAt, lang)}
          </Text>
          {tokens ? (
            <Text size={10.5} color={palette.textFaint}>
              {translate(lang, 'chatUsage', { tokens: formatNumber(tokens, lang) })}
            </Text>
          ) : null}
          {cost ? (
            <Text size={10.5} color={palette.textFaint}>
              {translate(lang, 'chatUsageCost', { cost })}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  userRow: { alignItems: 'flex-end', marginVertical: spacing.xs },
  userBubble: {
    maxWidth: '86%',
    borderRadius: radius.lg,
    borderBottomEndRadius: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    gap: 6,
  },
  userMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 1 },
  pinMeta: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  failedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  assistantWrap: { marginVertical: spacing.xs, gap: spacing.sm },
  assistantText: {
    borderRadius: radius.lg,
    borderTopStartRadius: 6,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  toolCard: {
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  toolHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  toolIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolBody: { borderTopWidth: StyleSheet.hairlineWidth, padding: spacing.md, paddingTop: spacing.sm },
  locations: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  locationChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  detailBox: { borderRadius: radius.sm, borderWidth: 1, padding: spacing.sm },
  thinking: { borderRadius: radius.md, borderWidth: 1, overflow: 'hidden' },
  thinkingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  thinkingText: {
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    lineHeight: 20,
  },
  fileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  typing: { flexDirection: 'row', gap: 5, paddingVertical: 6, paddingHorizontal: 4 },
  typingDot: { width: 7, height: 7, borderRadius: 4 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  assistantMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
});
