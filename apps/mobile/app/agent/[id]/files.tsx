import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import type { FileEntry } from '@openbot-mobile/contracts';
import { Screen } from '../../../src/components/Screen';
import { Header } from '../../../src/components/Header';
import { Text } from '../../../src/components/Text';
import {
  Button,
  EmptyState,
  Field,
  IconButton,
  Sheet,
  Spinner,
  type IconName,
} from '../../../src/components/ui';
import { getApiClient } from '../../../src/lib/client';
import { describeApiError } from '../../../src/lib/api';
import { baseName, isCodePath, isTextPath, joinPath, mimeFromPath } from '../../../src/lib/files';
import { formatBytes, formatDateTime, translate } from '../../../src/lib/i18n';
import { autoTextStyle, isolate } from '../../../src/lib/bidi';
import { useData } from '../../../src/store/data';
import { useSettings } from '../../../src/store/settings';
import { radius, spacing, usePalette } from '../../../src/lib/theme';

function fileIcon(name: string): IconName {
  const mime = mimeFromPath(name);
  if (mime.startsWith('image/')) return 'image-outline';
  if (mime === 'application/pdf') return 'document-text-outline';
  if (isCodePath(name)) return 'code-slash-outline';
  if (mime.startsWith('audio/')) return 'musical-notes-outline';
  if (mime.startsWith('video/')) return 'film-outline';
  if (mime.includes('zip') || mime.includes('tar') || mime.includes('gzip')) return 'file-tray-full-outline';
  if (isTextPath(name)) return 'document-text-outline';
  return 'document-outline';
}

export default function FilesScreen() {
  const { id, path: pathParam } = useLocalSearchParams<{ id: string; path?: string }>();
  const agentId = typeof id === 'string' ? id : '';
  const dirPath = typeof pathParam === 'string' ? pathParam : '';
  const router = useRouter();
  const palette = usePalette();
  const lang = useSettings((s) => s.language);
  const agent = useData((s) => s.agents.find((a) => a.id === agentId));
  const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);

  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [newFileError, setNewFileError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    async (refresh = false) => {
      if (!agentId) return;
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await getApiClient().listFiles(agentId, dirPath);
        setEntries(res.entries);
      } catch (err) {
        const d = describeApiError(err);
        setError(translate(lang, d.key));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [agentId, dirPath, lang],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const openEntry = (entry: FileEntry) => {
    if (entry.type === 'dir') {
      router.push({ pathname: '/agent/[id]/files', params: { id: agentId, path: entry.path } });
    } else {
      router.push({ pathname: '/agent/[id]/file', params: { id: agentId, path: entry.path } });
    }
  };

  const confirmDelete = (entry: FileEntry) => {
    Alert.alert(t('filesDeleteConfirmTitle', { name: entry.name }), t('filesDeleteConfirmBody'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('filesDeleteItem'),
        style: 'destructive',
        onPress: async () => {
          try {
            await getApiClient().deleteFile(agentId, entry.path);
            await load(true);
          } catch (err) {
            const d = describeApiError(err);
            useData.getState().toast(translate(lang, d.key), 'error');
          }
        },
      },
    ]);
  };

  const upload = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: false });
      if (result.canceled) return;
      setUploading(true);
      let ok = 0;
      for (const asset of result.assets) {
        try {
          await getApiClient().uploadFile(
            agentId,
            {
              uri: asset.uri,
              name: asset.name || `file-${Date.now()}`,
              mimeType: asset.mimeType ?? 'application/octet-stream',
              size: asset.size ?? null,
            },
            dirPath,
          );
          ok += 1;
        } catch (err) {
          const d = describeApiError(err);
          useData.getState().toast(`${t('filesUploadFailed')} — ${t(d.key)}`, 'error');
        }
      }
      if (ok > 0) {
        useData.getState().toast(t('filesUploaded'), 'success');
        await load(true);
      }
    } catch {
      /* picker cancelled */
    } finally {
      setUploading(false);
    }
  };

  const createFile = async () => {
    const raw = newFileName.trim();
    if (!raw) {
      setNewFileError(t('filesNameRequired'));
      return;
    }
    setCreating(true);
    setNewFileError(null);
    const fullPath = joinPath(dirPath, raw);
    try {
      await getApiClient().writeFileText(agentId, fullPath, '');
      setNewFileOpen(false);
      setNewFileName('');
      router.push({ pathname: '/agent/[id]/file', params: { id: agentId, path: fullPath } });
    } catch (err) {
      const d = describeApiError(err);
      setNewFileError(t(d.key));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <Header
        title={t('filesTitle')}
        subtitle={agent ? `${agent.emoji} ${agent.name}` : undefined}
        onBack={() => router.back()}
        border
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconButton
              icon="add-circle-outline"
              size={20}
              color={palette.textMuted}
              onPress={() => {
                setNewFileError(null);
                setNewFileOpen(true);
              }}
              accessibilityLabel={t('filesNewFile')}
            />
            <IconButton
              icon="cloud-upload-outline"
              size={20}
              color={palette.textMuted}
              onPress={() => void upload()}
              disabled={uploading}
              accessibilityLabel={t('filesUpload')}
            />
          </View>
        }
      />

      <View style={[styles.crumb, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <Ionicons name="folder-open-outline" size={14} color={palette.accent} />
        <Text
          size={12}
          color={palette.textMuted}
          numberOfLines={1}
          style={
            dirPath
              ? { flex: 1, fontFamily: 'monospace', writingDirection: 'ltr', textAlign: 'left' }
              : { flex: 1 }
          }
          align={dirPath ? 'left' : undefined}
        >
          {dirPath ? `~/${dirPath}` : t('filesRoot')}
        </Text>
        {uploading ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Spinner size="small" />
            <Text size={11.5} color={palette.textMuted}>
              {t('chatAttachUploading')}
            </Text>
          </View>
        ) : entries.length > 0 ? (
          <Text size={11.5} color={palette.textFaint}>
            {t('filesCount', { count: entries.length })}
          </Text>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.center}>
          <Spinner size="large" />
          <Text size={13} color={palette.textMuted} style={{ marginTop: spacing.sm }}>
            {t('filesLoading')}
          </Text>
        </View>
      ) : error ? (
        <EmptyState
          icon="cloud-offline-outline"
          title={t('error')}
          body={error}
          action={
            <Button title={t('retry')} icon="refresh-outline" variant="secondary" onPress={() => void load()} />
          }
        />
      ) : (
        <ScrollView
          contentContainerStyle={[styles.list, entries.length === 0 && { flexGrow: 1 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load(true)}
              colors={[palette.accent]}
              tintColor={palette.accent}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          {dirPath ? (
            <Pressable
              onPress={() => router.back()}
              style={[styles.row, { backgroundColor: palette.surface, borderColor: palette.border }]}
            >
              <View style={[styles.iconBox, { backgroundColor: palette.surfaceAlt }]}>
                <Ionicons name="arrow-up-outline" size={18} color={palette.textMuted} />
              </View>
              <Text size={14.5} weight="medium" style={{ flex: 1 }}>
                {t('filesUp')}
              </Text>
            </Pressable>
          ) : null}

          {entries.length === 0 ? (
            <EmptyState
              icon="folder-open-outline"
              title={t('filesEmptyTitle')}
              body={t('filesEmptyBody')}
              action={
                <Button
                  title={t('filesUpload')}
                  icon="cloud-upload-outline"
                  variant="secondary"
                  onPress={() => void upload()}
                />
              }
            />
          ) : (
            entries.map((entry) => {
              const dir = entry.type === 'dir';
              return (
                <Pressable
                  key={entry.path}
                  onPress={() => openEntry(entry)}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.border,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.iconBox,
                      { backgroundColor: dir ? palette.accentSoft : palette.surfaceAlt },
                    ]}
                  >
                    <Ionicons
                      name={dir ? 'folder' : fileIcon(entry.name)}
                      size={19}
                      color={dir ? palette.accent : palette.textMuted}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      size={14.5}
                      weight="medium"
                      numberOfLines={1}
                      style={autoTextStyle(entry.name, lang === 'fa' ? 'rtl' : 'ltr')}
                    >
                      {isolate(entry.name)}
                    </Text>
                    <Text size={11.5} color={palette.textFaint} numberOfLines={1}>
                      {dir
                        ? t('filesFolder')
                        : `${formatBytes(entry.size)} · ${formatDateTime(new Date(entry.mtime).toISOString(), lang)}`}
                    </Text>
                  </View>
                  <Pressable
                    hitSlop={10}
                    onPress={() => confirmDelete(entry)}
                    style={styles.deleteBtn}
                    accessibilityLabel={t('filesDeleteItem')}
                  >
                    <Ionicons name="trash-outline" size={17} color={palette.textFaint} />
                  </Pressable>
                  {dir ? <Ionicons name="chevron-forward" size={17} color={palette.textFaint} /> : null}
                </Pressable>
              );
            })
          )}
        </ScrollView>
      )}

      <Sheet
        visible={newFileOpen}
        onClose={() => setNewFileOpen(false)}
        title={t('filesNewFileTitle')}
      >
        <Field
          label={t('filesNewFile')}
          value={newFileName}
          onChangeText={(value) => {
            setNewFileName(value);
            setNewFileError(null);
          }}
          placeholder={t('filesNewFileName')}
          error={newFileError}
          autoCapitalize="none"
          autoCorrect={false}
          inputStyle={{ fontFamily: 'monospace', writingDirection: 'ltr', textAlign: 'left' }}
          containerStyle={{ marginBottom: spacing.md }}
        />
        <Button
          title={t('filesNewFileCreate')}
          icon="add-outline"
          fullWidth
          loading={creating}
          onPress={() => void createFile()}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  crumb: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtn: { padding: 4 },
});
