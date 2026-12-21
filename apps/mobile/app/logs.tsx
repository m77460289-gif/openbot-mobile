import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Screen } from '../src/components/Screen';
import { Header } from '../src/components/Header';
import { Text } from '../src/components/Text';
import { Button, Card, IconButton, SectionTitle } from '../src/components/ui';
import { useData } from '../src/store/data';
import { useSession } from '../src/store/session';
import { useSettings } from '../src/store/settings';
import { translate } from '../src/lib/i18n';
import { DIAGNOSTICS_ENABLED } from '../src/lib/build';
import { CONN_KEY, connColor } from '../src/lib/status';
import { monoFont, spacing, usePalette } from '../src/lib/theme';
import { autoTextStyle } from '../src/lib/bidi';

function preview(value: unknown, max = 240): string {
  let text: string;
  if (typeof value === 'string') text = value;
  else {
    try {
      text = JSON.stringify(value);
    } catch {
      text = String(value);
    }
  }
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function Row({ label, value, ltr }: { label: string; value: string; ltr?: boolean }) {
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  return (
    <View style={styles.kvRow}>
      <Text size={12.5} color={palette.textFaint} style={{ width: 120 }}>
        {label}
      </Text>
      <Text
        size={12.5}
        color={palette.textMuted}
        style={[
          { flex: 1 },
          ltr
            ? { fontFamily: monoFont, textAlign: 'left', writingDirection: 'ltr' }
            : autoTextStyle(value, lang === 'fa' ? 'rtl' : 'ltr'),
        ]}
        selectable
      >
        {value}
      </Text>
    </View>
  );
}

function LogsContent() {
  const router = useRouter();
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);

  const status = useSession((s) => s.status);
  const statusDetail = useSession((s) => s.statusDetail);
  const info = useSession((s) => s.info);
  const connection = useSession((s) => s.connection);
  const agents = useData((s) => s.agents);
  const approvals = useData((s) => s.approvals);
  const outbox = useData((s) => s.outbox);
  const events = useData((s) => s.events);
  const lastSeq = useData((s) => s.lastSeq);
  const [refreshing, setRefreshing] = useState(false);

  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const recent = [...events].reverse().slice(0, 25);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([
      useSession.getState().refreshInfo(),
      useData.getState().refreshAgents(),
      useData.getState().refreshApprovals(),
    ]);
    setRefreshing(false);
  };

  const buildReport = (): string => {
    const lines: string[] = [];
    lines.push('Openbot Mobile — diagnostic report');
    lines.push(`time: ${new Date().toISOString()}`);
    lines.push(`language: ${lang}`);
    lines.push('');
    lines.push('[connection]');
    lines.push(`status: ${status}`);
    lines.push(`url: ${connection?.url ?? 'none'}`);
    lines.push(`name: ${connection?.name ?? 'none'}`);
    if (statusDetail) lines.push(`detail: ${statusDetail}`);
    lines.push('');
    lines.push('[host]');
    if (info) {
      lines.push(`hostId: ${info.hostId}`);
      lines.push(`name: ${info.name}`);
      lines.push(`version: ${info.version}`);
      lines.push(`apiVersion: ${info.apiVersion}`);
      lines.push(`provider: ${info.provider.id} available=${info.provider.available} version=${info.provider.version ?? 'n/a'} command=${info.provider.command}`);
      if (info.provider.error) lines.push(`providerError: ${info.provider.error}`);
      lines.push(`limits: maxUploadBytes=${info.limits.maxUploadBytes} maxConcurrentTurns=${info.limits.maxConcurrentTurns}`);
    } else {
      lines.push('unavailable');
    }
    lines.push('');
    lines.push('[stats]');
    lines.push(`agents: ${agents.length}`);
    lines.push(`pendingApprovals: ${pendingApprovals.length}`);
    lines.push(`outbox: ${outbox.length}`);
    lines.push(`events: ${events.length}`);
    lines.push(`lastSeq: ${lastSeq}`);
    lines.push('');
    lines.push('[outbox]');
    if (outbox.length === 0) lines.push('(empty)');
    for (const item of outbox) {
      lines.push(`- agent=${item.agentId} state=${item.state} created=${item.createdAt} error=${item.error ?? 'none'} text=${preview(item.text, 80)}`);
    }
    lines.push('');
    lines.push('[pending approvals]');
    if (pendingApprovals.length === 0) lines.push('(none)');
    for (const a of pendingApprovals) {
      lines.push(`- id=${a.id} agent=${a.agentId} kind=${a.kind} title=${a.title}`);
    }
    lines.push('');
    lines.push('[recent events]');
    for (const event of recent) {
      lines.push(`#${event.seq ?? '-'} ${event.ts ?? ''} ${event.type}${event.agentId ? ` agent=${event.agentId}` : ''} ${preview(event.data, 400)}`);
    }
    return lines.join('\n');
  };

  const copyReport = async () => {
    await Clipboard.setStringAsync(buildReport());
    useData.getState().toast(t('logsCopied'), 'success');
  };

  return (
    <Screen edges={['top', 'bottom']} secure>
      <Header
        title={t('logsTitle')}
        onBack={() => router.back()}
        border
        right={
          <IconButton
            icon="refresh-outline"
            color={palette.textMuted}
            onPress={() => void refresh()}
            disabled={refreshing}
          />
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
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
        <SectionTitle>{t('logsConnection')}</SectionTitle>
        <Card style={{ marginBottom: spacing.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm }}>
            <View style={[styles.dot, { backgroundColor: connColor(status, palette) }]} />
            <Text size={14.5} weight="semi">
              {t(CONN_KEY[status])}
            </Text>
            <Text
              size={12}
              color={palette.textFaint}
              style={{ flex: 1, fontFamily: monoFont, writingDirection: 'ltr', textAlign: 'left' }}
              numberOfLines={1}
              align="left"
            >
              {connection?.url ?? '—'}
            </Text>
          </View>
          <Row label={t('logsHostInfo')} value={info ? `${info.name} · v${info.version} (API v${info.apiVersion})` : '—'} />
          <Row label={t('logsProvider')} value={info ? `OpenCode · ${info.provider.available ? 'available' : 'unavailable'} · ${info.provider.version ?? '—'}` : '—'} />
          <Row label={t('logsLastSeq')} value={String(lastSeq)} ltr />
          {statusDetail ? <Row label="detail" value={statusDetail} ltr /> : null}
        </Card>

        <SectionTitle>{t('logsEvents')}</SectionTitle>
        <Card style={{ marginBottom: spacing.lg }}>
          {recent.length === 0 ? (
            <Text size={13} color={palette.textMuted}>
              {t('logsNoEvents')}
            </Text>
          ) : (
            recent.map((event, index) => (
              <View
                key={`${event.seq ?? 'x'}-${index}`}
                style={[
                  styles.event,
                  index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Text
                    size={12}
                    weight="semi"
                    color={palette.accent}
                    style={styles.monoLtr}
                    align="left"
                  >
                    #{event.seq ?? '—'}
                  </Text>
                  <Text size={12} weight="semi" color={palette.text} style={[styles.monoLtr, { flex: 1 }]} align="left">
                    {event.type}
                  </Text>
                  <Text size={10.5} color={palette.textFaint} style={styles.monoLtr} align="left">
                    {(event.ts ?? '').slice(11, 19)}
                  </Text>
                </View>
                {event.agentId ? (
                  <Text size={10.5} color={palette.textFaint} style={styles.monoLtr} align="left">
                    agent={event.agentId}
                  </Text>
                ) : null}
                <Text
                  size={10.5}
                  color={palette.textMuted}
                  style={[styles.monoLtr, { lineHeight: 16, marginTop: 4 }]}
                  align="left"
                >
                  {preview(event.data)}
                </Text>
              </View>
            ))
          )}
        </Card>

        <SectionTitle>{t('logsOutbox')}</SectionTitle>
        <Card style={{ marginBottom: spacing.lg }}>
          <Row label={t('logsPendingMessages')} value={String(outbox.length)} />
          <Row label={t('logsAgents')} value={String(agents.length)} />
          <Row label={t('logsApprovals')} value={String(pendingApprovals.length)} />
          {outbox.length > 0 ? (
            <View style={{ marginTop: spacing.sm, gap: 6 }}>
              {outbox.map((item) => (
                <View key={item.clientMessageId} style={[styles.outboxItem, { backgroundColor: palette.surfaceAlt }]}>
                  <Text
                    size={11.5}
                    color={palette.textMuted}
                    numberOfLines={2}
                    style={autoTextStyle(item.text || item.error || item.state, lang === 'fa' ? 'rtl' : 'ltr')}
                  >
                    {item.state} · {item.error ?? ''} · {item.text || '📎'}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </Card>

        <Button
          title={t('logsCopy')}
          icon="copy-outline"
          variant="secondary"
          fullWidth
          onPress={() => void copyReport()}
        />
      </ScrollView>
    </Screen>
  );
}

/** Diagnostic logs are only available in internal debug builds. */
export default function LogsScreen() {
  if (!DIAGNOSTICS_ENABLED) return <Redirect href="/(tabs)/settings" />;
  return <LogsContent />;
}

const styles = StyleSheet.create({
  monoLtr: { fontFamily: monoFont, writingDirection: 'ltr', textAlign: 'left' },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  kvRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingVertical: 3 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  event: { paddingVertical: spacing.sm },
  outboxItem: { borderRadius: 8, padding: spacing.sm },
});
