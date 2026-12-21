import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Approval, ApprovalDecision } from '@openbot-mobile/contracts';
import { Text } from './Text';
import { Button } from './ui';
import { useSettings } from '../store/settings';
import { translate } from '../lib/i18n';
import { isolate } from '../lib/bidi';
import { monoFont, radius, spacing, usePalette } from '../lib/theme';

function kindKey(kind: string): string {
  const value = kind.toLowerCase();
  if (value.includes('shell') || value.includes('command') || value.includes('exec')) return 'chatApprovalKindShell';
  if (value.includes('edit') || value.includes('write') || value.includes('file')) return 'chatApprovalKindEdit';
  if (value.includes('fetch') || value.includes('web') || value.includes('search')) return 'chatApprovalKindFetch';
  return 'chatApprovalKindOther';
}

function detailText(approval: Approval): string {
  const input = approval.detail.rawInput;
  if (input === undefined || input === null) return '';
  try {
    const text = typeof input === 'string' ? input : JSON.stringify(input, null, 2);
    return text.length > 1200 ? `${text.slice(0, 1200)}…` : text;
  } catch {
    return String(input);
  }
}

export function ApprovalCard({
  approval,
  agentName,
  onDecide,
}: {
  approval: Approval;
  agentName?: string;
  onDecide: (decision: ApprovalDecision) => Promise<void> | void;
}) {
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const [busy, setBusy] = useState<ApprovalDecision | null>(null);
  const [expanded, setExpanded] = useState(false);
  const options = approval.detail.options ?? [];
  const hasAlways =
    options.length === 0 || options.some((o) => o.kind === 'allow_always' || o.kind === 'always');
  const input = detailText(approval);

  const decide = async (decision: ApprovalDecision) => {
    setBusy(decision);
    try {
      await onDecide(decision);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: palette.warningSoft, borderColor: palette.warning }]}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: palette.warning }]}>
          <Ionicons name="shield-checkmark" size={16} color="#1A1300" />
        </View>
        <View style={{ flex: 1 }}>
          <Text size={13.5} weight="bold" color={palette.warning}>
            {translate(lang, 'chatApprovalTitle')}
          </Text>
          <Text size={11.5} color={palette.textMuted} numberOfLines={2}>
            {agentName ? `${isolate(agentName)} · ` : ''}
            {translate(lang, kindKey(approval.kind))}
            {approval.title ? ` — ${isolate(approval.title)}` : ''}
          </Text>
        </View>
        {input ? (
          <Pressable onPress={() => setExpanded((v) => !v)} hitSlop={8}>
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={17}
              color={palette.textMuted}
            />
          </Pressable>
        ) : null}
      </View>

      {expanded && input ? (
        <View style={[styles.detail, { backgroundColor: palette.codeBg, borderColor: palette.border }]}>
          <Text
            size={11.5}
            color={palette.codeText}
            style={{ fontFamily: monoFont, lineHeight: 17, writingDirection: 'ltr', textAlign: 'left' }}
            align="left"
            selectable
          >
            {input}
          </Text>
        </View>
      ) : null}

      {approval.detail.locations && approval.detail.locations.length > 0 ? (
        <View style={styles.locations}>
          {approval.detail.locations.map((loc, i) => (
            <Text
              key={i}
              size={10.5}
              color={palette.textMuted}
              align="left"
              style={{ fontFamily: monoFont, writingDirection: 'ltr', textAlign: 'left' }}
            >
              {loc.path}
              {loc.line ? `:${loc.line}` : ''}
            </Text>
          ))}
        </View>
      ) : null}

      <Text size={11.5} color={palette.textMuted} style={{ marginTop: spacing.sm }}>
        {translate(lang, 'chatApprovalWaiting')}
      </Text>

      <View style={styles.buttons}>
        <Button
          title={translate(lang, 'chatApprovalDeny')}
          variant="danger"
          size="sm"
          loading={busy === 'deny'}
          disabled={busy !== null}
          onPress={() => void decide('deny')}
          style={{ flex: 1 }}
        />
        {hasAlways ? (
          <Button
            title={translate(lang, 'chatApprovalAllowAlways')}
            variant="secondary"
            size="sm"
            loading={busy === 'allow_always'}
            disabled={busy !== null}
            onPress={() => void decide('allow_always')}
            style={{ flex: 1.2 }}
          />
        ) : null}
        <Button
          title={translate(lang, 'chatApprovalAllowOnce')}
          variant="primary"
          size="sm"
          loading={busy === 'allow_once'}
          disabled={busy !== null}
          onPress={() => void decide('allow_once')}
          style={{ flex: 1.2 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    marginVertical: spacing.sm,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  icon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  detail: {
    marginTop: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.sm,
  },
  locations: { marginTop: spacing.sm, gap: 3 },
  buttons: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
});
