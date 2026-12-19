import { useRef, useState, type ComponentRef } from 'react';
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
import { useData } from '../store/data';
import { useSettings } from '../store/settings';
import { translate } from '../lib/i18n';
import { radius, spacing, useIsRtl, usePalette } from '../lib/theme';
import type { PickedFile } from '../lib/types';

interface ComposerProps {
  agentId: string;
  busy: boolean;
  onSend: (text: string, attachments: FileRef[]) => void;
  onStop: () => void;
}

export function Composer({ agentId, busy, onSend, onStop }: ComposerProps) {
  const palette = usePalette();
  const rtl = useIsRtl();
  const lang = useSettings((s) => s.language);
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<FileRef[]>([]);
  const [uploading, setUploading] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const canSend = (text.trim().length > 0 || attachments.length > 0) && uploading === 0;

  const upload = async (file: PickedFile): Promise<void> => {
    setUploading((n) => n + 1);
    try {
      const ref = await getApiClient().uploadFile(agentId, file, 'uploads');
      setAttachments((current) => [...current, ref]);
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

  const takePhoto = async () => {
    setSheetOpen(false);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        useData.getState().toast(translate(lang, 'scanPermissionTitle'), 'error');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ quality: 0.85 });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      await upload({
        uri: asset.uri,
        name: asset.fileName || `photo-${Date.now()}.jpg`,
        mimeType: asset.mimeType ?? 'image/jpeg',
        size: asset.fileSize ?? null,
      });
    } catch {
      /* ignore */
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
    const payload = text.trim();
    const files = attachments;
    setText('');
    setAttachments([]);
    onSend(payload, files);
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
              <Text size={11.5} color={palette.textMuted} numberOfLines={1} style={{ maxWidth: 150 }}>
                {file.name}
              </Text>
              <Pressable
                hitSlop={6}
                onPress={() => setAttachments((current) => current.filter((_, i) => i !== index))}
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
          onChangeText={setText}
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
          <ListRow icon="camera-outline" title={translate(lang, 'chatAttachCamera')} onPress={takePhoto} />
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
