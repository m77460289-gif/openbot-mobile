import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  BackHandler,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Clipboard from 'expo-clipboard';
import { Screen } from '../../../src/components/Screen';
import { Header } from '../../../src/components/Header';
import { Text } from '../../../src/components/Text';
import { Button, Chip, EmptyState, IconButton, Spinner } from '../../../src/components/ui';
import { getApiClient } from '../../../src/lib/client';
import { describeApiError } from '../../../src/lib/api';
import { baseName, isCodePath, isImagePath, isTextPath } from '../../../src/lib/files';
import { formatNumber, translate } from '../../../src/lib/i18n';
import { useData } from '../../../src/store/data';
import { useSettings } from '../../../src/store/settings';
import { monoFont, spacing, useFont, useIsRtl, usePalette } from '../../../src/lib/theme';

export default function FileScreen() {
  const { id, path: pathParam } = useLocalSearchParams<{ id: string; path?: string }>();
  const agentId = typeof id === 'string' ? id : '';
  const filePath = typeof pathParam === 'string' ? pathParam : '';
  const router = useRouter();
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const rtl = useIsRtl();
  const textFont = useFont('regular');
  const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);

  const textLike = isTextPath(filePath);
  const imageLike = isImagePath(filePath);
  const mono = isCodePath(filePath);

  const [text, setText] = useState<string | null>(null);
  const [original, setOriginal] = useState<string | null>(null);
  const [loading, setLoading] = useState(textLike);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = text !== null && original !== null && text !== original;

  const load = useCallback(async () => {
    if (!textLike || !agentId || !filePath) return;
    setLoading(true);
    setError(null);
    try {
      const content = await getApiClient().readFileText(agentId, filePath);
      setText(content);
      setOriginal(content);
    } catch (err) {
      const d = describeApiError(err);
      setError(translate(lang, d.key));
    } finally {
      setLoading(false);
    }
  }, [agentId, filePath, textLike, lang]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(async (): Promise<boolean> => {
    if (text === null || !dirty) return true;
    setSaving(true);
    try {
      await getApiClient().writeFileText(agentId, filePath, text);
      setOriginal(text);
      useData.getState().toast(t('fileSaved'), 'success');
      return true;
    } catch (err) {
      const d = describeApiError(err);
      useData.getState().toast(`${t('fileSaveFailed')} — ${t(d.key)}`, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  }, [agentId, filePath, text, dirty, t]);

  const goBack = useCallback(() => {
    if (!dirty) {
      router.back();
      return;
    }
    Alert.alert(t('fileUnsaved'), '', [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('close'),
        style: 'destructive',
        onPress: () => router.back(),
      },
      {
        text: t('fileSave'),
        onPress: async () => {
          const ok = await save();
          if (ok) router.back();
        },
      },
    ]);
  }, [dirty, router, save, t]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (dirty) {
        goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [dirty, goBack]);

  const copy = async () => {
    if (text === null) return;
    await Clipboard.setStringAsync(text);
    useData.getState().toast(t('copied'), 'success');
  };

  const share = async () => {
    setSharing(true);
    try {
      const api = getApiClient();
      const safe = baseName(filePath).replace(/[^\w.\-]+/g, '_') || 'file';
      const dest = new File(Paths.cache, `openbot-${Date.now()}-${safe}`);
      if (textLike && text !== null) {
        dest.write(text);
      } else {
        await File.downloadFileAsync(api.fileUrl(agentId, filePath, true), dest, {
          headers: { authorization: `Bearer ${api.token}` },
          idempotent: true,
        });
      }
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(dest.uri);
      } else {
        useData.getState().toast(t('fileShare'), 'info');
      }
    } catch (err) {
      const d = describeApiError(err);
      useData.getState().toast(`${t('fileLoadFailed')} — ${t(d.key)}`, 'error');
    } finally {
      setSharing(false);
    }
  };

  const lineCount = text !== null ? text.split('\n').length : 0;

  return (
    <Screen edges={['top', 'bottom']} keyboard>
      <Header
        title={baseName(filePath) || t('fileEditTitle')}
        subtitle={filePath}
        onBack={goBack}
        border
        right={
          textLike ? (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <IconButton
                icon="save-outline"
                size={20}
                color={dirty ? palette.accent : palette.textFaint}
                onPress={() => void save()}
                disabled={!dirty || saving}
                accessibilityLabel={t('fileSave')}
              />
              <IconButton
                icon="share-social-outline"
                size={19}
                color={palette.textMuted}
                onPress={() => void share()}
                disabled={sharing}
                accessibilityLabel={t('fileShare')}
              />
            </View>
          ) : (
            <IconButton
              icon="share-social-outline"
              size={19}
              color={palette.textMuted}
              onPress={() => void share()}
              disabled={sharing}
              accessibilityLabel={t('fileShare')}
            />
          )
        }
      />

      {textLike ? (
        <View style={[styles.toolbar, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
          <Text size={11.5} color={palette.textFaint} style={{ flex: 1 }} numberOfLines={1}>
            {text !== null ? t('fileLines', { count: formatNumber(lineCount, lang) }) : '—'}
            {dirty ? ` · ${t('fileUnsaved')}` : ''}
          </Text>
          <Chip
            label={t('fileCopyContent')}
            icon="copy-outline"
            onPress={() => void copy()}
          />
          <Chip
            label={saving ? t('fileSaving') : t('fileSave')}
            icon="save-outline"
            selected={dirty}
            onPress={() => void save()}
          />
        </View>
      ) : null}

      {textLike ? (
        loading ? (
          <View style={styles.center}>
            <Spinner size="large" />
          </View>
        ) : error ? (
          <EmptyState
            icon="alert-circle-outline"
            title={t('fileLoadFailed')}
            body={error}
            action={<Button title={t('retry')} icon="refresh-outline" onPress={() => void load()} />}
          />
        ) : (
          <TextInput
            value={text ?? ''}
            onChangeText={setText}
            multiline
            editable={!saving}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            selectionColor={palette.accent}
            style={[
              styles.editor,
              {
                color: palette.text,
                backgroundColor: palette.background,
                fontFamily: mono ? monoFont : textFont,
                direction: mono ? 'ltr' : rtl ? 'rtl' : 'ltr',
                textAlign: mono ? 'left' : rtl ? 'right' : 'left',
                writingDirection: mono ? 'ltr' : rtl ? 'rtl' : 'ltr',
              },
            ]}
          />
        )
      ) : imageLike ? (
        <View style={[styles.imageWrap, { backgroundColor: palette.codeBg }]}>
          <Image
            source={{
              uri: getApiClient().fileUrl(agentId, filePath),
              headers: { authorization: `Bearer ${getApiClient().token}` },
            }}
            style={styles.image}
            contentFit="contain"
            transition={150}
          />
          <View style={[styles.imageBar, { backgroundColor: palette.surface, borderTopColor: palette.border }]}>
            <Text
              size={12}
              color={palette.textMuted}
              style={{ flex: 1, fontFamily: monoFont, writingDirection: 'ltr', textAlign: 'left' }}
              numberOfLines={2}
              align="left"
            >
              {filePath}
            </Text>
            <Button
              title={t('fileShare')}
              icon="share-social-outline"
              variant="secondary"
              size="sm"
              loading={sharing}
              onPress={() => void share()}
            />
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <EmptyState
            icon="document-outline"
            title={t('fileBinaryTitle')}
            body={t('fileBinaryBody')}
            action={
              <Button
                title={t('fileOpenWith')}
                icon="share-social-outline"
                loading={sharing}
                onPress={() => void share()}
              />
            }
          />
          <Text size={12} color={palette.textFaint} align="center" style={{ marginTop: -spacing.lg }} numberOfLines={2}>
            {filePath}
          </Text>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  editor: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 21,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    textAlignVertical: 'top',
  },
  imageWrap: { flex: 1 },
  image: { flex: 1 },
  imageBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
