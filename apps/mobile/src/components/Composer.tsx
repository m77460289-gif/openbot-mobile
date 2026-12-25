import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Keyboard,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import type { FileRef } from '@openbot-mobile/contracts';
import { Text } from './Text';
import { IconButton, ListRow, Sheet, Spinner } from './ui';
import { getApiClient } from '../lib/client';
import { describeApiError } from '../lib/api';
import {
  deleteComposerDraft,
  deleteComposerDraftIfMatches,
  loadComposerDraft,
  saveComposerDraft,
} from '../lib/db';
import { useData } from '../store/data';
import { useSettings } from '../store/settings';
import { translate } from '../lib/i18n';
import { autoTextStyle, isolate } from '../lib/bidi';
import { prependQuoteBlock } from '../lib/quotes';
import { radius, spacing, useIsRtl, usePalette } from '../lib/theme';
import type { PickedFile, SendOutcome } from '../lib/types';

export interface ComposerInsertRequest {
  id: number;
  block: string;
}

interface ComposerProps {
  agentId: string;
  busy: boolean;
  onSend: (text: string, attachments: FileRef[]) => Promise<SendOutcome>;
  onStop: () => void;
  /** Prepends an editable block (e.g. a quote) to the draft when the request id changes. */
  insertTextRequest?: ComposerInsertRequest | null;
}

interface DraftContent {
  text: string;
  attachments: FileRef[];
}

const EMPTY_DRAFT: DraftContent = { text: '', attachments: [] };
const DRAFT_SAVE_DEBOUNCE_MS = 200;

export function Composer({ agentId, busy, onSend, onStop, insertTextRequest }: ComposerProps) {
  const palette = usePalette();
  const rtl = useIsRtl();
  const lang = useSettings((s) => s.language);
  const [draft, setDraft] = useState<DraftContent>(EMPTY_DRAFT);
  const { text, attachments } = draft;
  const [uploading, setUploading] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const contentRef = useRef<DraftContent>(EMPTY_DRAFT);
  const editRevRef = useRef(0);
  const activeAgentRef = useRef(agentId);
  const activeRef = useRef(true);
  const loadTokenRef = useRef(0);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPersistRef = useRef<{ agentId: string; draft: DraftContent } | null>(null);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());

  /** Serializes per-Composer draft writes so a slow save cannot land after a clear. */
  const queueDraftOp = (task: () => Promise<void>) => {
    writeChainRef.current = writeChainRef.current.catch(() => undefined).then(task);
  };

  const flushPendingPersist = () => {
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    const pending = pendingPersistRef.current;
    pendingPersistRef.current = null;
    if (!pending) return;
    queueDraftOp(() => saveComposerDraft(pending.agentId, pending.draft));
  };

  const schedulePersist = (targetAgentId: string, next: DraftContent) => {
    pendingPersistRef.current = { agentId: targetAgentId, draft: next };
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null;
      const pending = pendingPersistRef.current;
      pendingPersistRef.current = null;
      if (pending) queueDraftOp(() => saveComposerDraft(pending.agentId, pending.draft));
    }, DRAFT_SAVE_DEBOUNCE_MS);
  };

  const applyContent = (
    next: DraftContent,
    options: { persist?: boolean; bumpEdit?: boolean } = {},
  ) => {
    contentRef.current = next;
    if (options.bumpEdit !== false) editRevRef.current += 1;
    setDraft(next);
    if (options.persist !== false) schedulePersist(activeAgentRef.current, next);
  };

  // Hydrate the per-agent draft once on mount / agent switch; flush pending edits on leave.
  useEffect(() => {
    const targetAgent = agentId;
    const token = loadTokenRef.current + 1;
    loadTokenRef.current = token;
    activeAgentRef.current = targetAgent;
    activeRef.current = true;
    editRevRef.current = 0;
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    pendingPersistRef.current = null;
    contentRef.current = EMPTY_DRAFT;
    setDraft(EMPTY_DRAFT);
    setUploading(0);
    void loadComposerDraft(targetAgent)
      .then((loaded) => {
        if (loadTokenRef.current !== token) return;
        // The user started typing before kv answered: keep their newer text.
        if (editRevRef.current > 0) return;
        const next = loaded ?? EMPTY_DRAFT;
        contentRef.current = next;
        setDraft(next);
      })
      .catch(() => {});
    return () => {
      flushPendingPersist();
      activeRef.current = false;
      if (loadTokenRef.current === token) loadTokenRef.current += 1;
    };
  }, [agentId]);

  useEffect(() => {
    if (!insertTextRequest) return;
    applyContent({
      ...contentRef.current,
      text: prependQuoteBlock(contentRef.current.text, insertTextRequest.block),
    });
    const timer = setTimeout(() => inputRef.current?.focus(), 80);
    return () => clearTimeout(timer);
  }, [insertTextRequest]);

  const canSend = (text.trim().length > 0 || attachments.length > 0) && uploading === 0;

  const upload = async (file: PickedFile): Promise<void> => {
    const targetAgent = agentId;
    setUploading((n) => n + 1);
    try {
      const ref = await getApiClient().uploadFile(targetAgent, file, 'uploads');
      if (activeAgentRef.current !== targetAgent) return;
      applyContent({
        ...contentRef.current,
        attachments: [...contentRef.current.attachments, ref],
      });
    } catch (err) {
      const d = describeApiError(err);
      useData.getState().toast(
        `${translate(lang, 'chatAttachFailed')} — ${translate(lang, d.key)}`,
        'error',
      );
    } finally {
      setUploading((n) => Math.max(0, n - 1));
    }
  };

  const pickPhoto = async () => {
    setSheetOpen(false);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsMultipleSelection: true,
        selectionLimit: 4,
      });
      if (result.canceled) return;
      for (const asset of result.assets) {
        await upload({
          uri: asset.uri,
          name: asset.fileName || `image-${Date.now()}.jpg`,
          mimeType: asset.mimeType ?? 'image/jpeg',
          size: asset.fileSize ?? null,
        });
      }
    } catch {
      /* user cancelled or picker unavailable */
    }
  };

  const pickFile = async () => {
    setSheetOpen(false);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        multiple: true,
        copyToCacheDirectory: false,
      });
      if (result.canceled) return;
      for (const asset of result.assets) {
        await upload({
          uri: asset.uri,
          name: asset.name || `file-${Date.now()}`,
          mimeType: asset.mimeType ?? 'application/octet-stream',
          size: asset.size ?? null,
        });
      }
    } catch {
      /* ignore */
    }
  };

  const send = () => {
    if (!canSend) return;
    const targetAgent = activeAgentRef.current;
    const payload = text.trim();
    const files = attachments;
    const snapshot = contentRef.current;
    const rev = editRevRef.current;
    // Make sure the draft is safely stored before clearing the UI, so a
    // failed request can restore it and a mid-flight kill keeps it.
    flushPendingPersist();
    contentRef.current = EMPTY_DRAFT;
    setDraft(EMPTY_DRAFT);
    const applyOutcome = (outcome: SendOutcome) => {
      const isCurrentAgent = activeRef.current && activeAgentRef.current === targetAgent;
      if (outcome === 'failed') {
        if (isCurrentAgent && editRevRef.current === rev) {
          editRevRef.current += 1;
          contentRef.current = snapshot;
          setDraft(snapshot);
          queueDraftOp(() => saveComposerDraft(targetAgent, snapshot));
        }
        return;
      }
      if (isCurrentAgent && editRevRef.current === rev) {
        queueDraftOp(() => deleteComposerDraft(targetAgent));
        return;
      }
      // Newer edits happened (or the chat was left): never delete newer drafts.
      flushPendingPersist();
      queueDraftOp(() => deleteComposerDraftIfMatches(targetAgent, snapshot));
    };
    void Promise.resolve()
      .then(() => onSend(payload, files))
      .catch(() => 'failed' as const)
      .then(applyOutcome);
  };

  return (
    <View
      style={[
        styles.wrap,
        { backgroundColor: palette.background, borderTopColor: palette.border },
      ]}
    >
      {attachments.length > 0 || uploading > 0 ? (
        <View style={styles.attachmentRow}>
          {attachments.map((file, index) => (
            <View
              key={`${file.path}-${index}`}
              style={[styles.attachment, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}
            >
              <Ionicons name="document-attach-outline" size={13} color={palette.textMuted} />
              <Text
                size={11.5}
                color={palette.textMuted}
                numberOfLines={1}
                style={[{ maxWidth: 150 }, autoTextStyle(file.name, rtl ? 'rtl' : 'ltr')]}
              >
                {isolate(file.name)}
              </Text>
              <Pressable
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={translate(lang, 'chatRemoveAttachment')}
                onPress={() =>
                  applyContent({
                    ...contentRef.current,
                    attachments: contentRef.current.attachments.filter((_, i) => i !== index),
                  })
                }
              >
                <Ionicons name="close-circle" size={15} color={palette.textFaint} />
              </Pressable>
            </View>
          ))}
          {uploading > 0 ? (
            <View style={styles.uploading}>
              <Spinner size="small" />
              <Text size={11.5} color={palette.textMuted}>
                {translate(lang, 'chatAttachUploading')}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.inputRow}>
        <IconButton
          icon="add"
          size={23}
          color={palette.textMuted}
          background={palette.surfaceAlt}
          onPress={() => {
            Keyboard.dismiss();
            setSheetOpen(true);
          }}
          accessibilityLabel={translate(lang, 'chatAttach')}
        />
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={(value) => applyContent({ ...contentRef.current, text: value })}
          placeholder={translate(lang, 'chatInputPlaceholder')}
          placeholderTextColor={palette.textFaint}
          multiline
          style={[
            styles.input,
            {
              color: palette.text,
              backgroundColor: palette.surfaceAlt,
              borderColor: palette.border,
              textAlign: rtl ? 'right' : 'left',
              writingDirection: rtl ? 'rtl' : 'ltr',
            },
          ]}
        />
        {busy ? (
          <Pressable
            onPress={onStop}
            accessibilityLabel={translate(lang, 'chatStop')}
            style={[styles.roundButton, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}
          >
            <Ionicons name="stop" size={18} color={palette.danger} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={send}
          disabled={!canSend}
          accessibilityLabel={translate(lang, 'chatSend')}
          style={[
            styles.roundButton,
            {
              backgroundColor: canSend ? palette.accent : palette.surfaceAlt,
              borderColor: canSend ? palette.accent : palette.border,
            },
          ]}
        >
          <Ionicons name="arrow-up" size={19} color={canSend ? palette.accentText : palette.textFaint} />
        </Pressable>
      </View>

      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title={translate(lang, 'chatAttach')}>
        <View style={{ marginHorizontal: -spacing.md }}>
          <ListRow icon="image-outline" title={translate(lang, 'chatAttachPhoto')} onPress={pickPhoto} />
          <ListRow
            icon="document-outline"
            title={translate(lang, 'chatAttachFile')}
            onPress={pickFile}
            last
          />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  attachmentRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  attachment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  uploading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 132,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15,
  },
  roundButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
