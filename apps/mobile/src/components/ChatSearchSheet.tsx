import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  MESSAGE_SEARCH_DEFAULT_LIMIT,
  MESSAGE_SEARCH_QUERY_MAX,
  type MessageSearchResult,
} from '@openbot-mobile/contracts';
import { Text } from './Text';
import { Button, Sheet, Spinner } from './ui';
import { getApiClient } from '../lib/client';
import { describeApiError } from '../lib/api';
import { formatTime, translate } from '../lib/i18n';
import { autoTextStyle } from '../lib/bidi';
import { normalizeSearchQuery, splitSearchHighlight } from '../lib/search';
import { radius, spacing, useIsRtl, usePalette } from '../lib/theme';
import { useSettings } from '../store/settings';
import { useData } from '../store/data';

interface ChatSearchSheetProps {
  visible: boolean;
  agentId: string;
  onClose: () => void;
  onJump: (messageId: string) => void;
}

const SEARCH_DEBOUNCE_MS = 300;

export function ChatSearchSheet({ visible, agentId, onClose, onJump }: ChatSearchSheetProps) {
  const palette = usePalette();
  const rtl = useIsRtl();
  const lang = useSettings((s) => s.language);
  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => translate(lang, key, params),
    [lang],
  );
  const fallbackDir = rtl ? 'rtl' : 'ltr';
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const requestRef = useRef(0);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MessageSearchResult[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searched, setSearched] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const normalizedQuery = normalizeSearchQuery(query);

  useEffect(() => {
    if (!visible) {
      requestRef.current += 1;
      setQuery('');
      setResults([]);
      setHasMore(false);
      setCursor(null);
      setLoading(false);
      setLoadingMore(false);
      setSearched(false);
      setErrorKey(null);
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 180);
    return () => clearTimeout(timer);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const requestId = ++requestRef.current;
    setResults([]);
    setHasMore(false);
    setCursor(null);
    setSearched(false);
    setErrorKey(null);
    setLoadingMore(false);
    if (!normalizedQuery) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await getApiClient().searchMessages(agentId, query.trim(), {
          limit: MESSAGE_SEARCH_DEFAULT_LIMIT,
        });
        if (requestRef.current !== requestId) return;
        setResults(res.results);
        setHasMore(res.hasMore);
        setCursor(res.nextCursor);
        setSearched(true);
        setLoading(false);
      } catch (err) {
        if (requestRef.current !== requestId) return;
        const described = describeApiError(err);
        setErrorKey(described.key);
        setResults([]);
        setHasMore(false);
        setCursor(null);
        setSearched(true);
        setLoading(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // `normalizedQuery` captures every meaningful change of `query`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, agentId, normalizedQuery, retryNonce]);

  const loadMore = async () => {
    if (loadingMore || !cursor || !normalizedQuery) return;
    const requestId = requestRef.current;
    setLoadingMore(true);
    try {
      const res = await getApiClient().searchMessages(agentId, query.trim(), {
        limit: MESSAGE_SEARCH_DEFAULT_LIMIT,
        before: cursor,
      });
      if (requestRef.current !== requestId) return;
      setResults((current) => {
        const seen = new Set(current.map((result) => result.messageId));
        return [...current, ...res.results.filter((result) => !seen.has(result.messageId))];
      });
      setHasMore(res.hasMore);
      setCursor(res.nextCursor);
    } catch (err) {
      if (requestRef.current !== requestId) return;
      const described = describeApiError(err);
      useData.getState().toast(translate(lang, described.key), 'error');
    } finally {
      if (requestRef.current === requestId) setLoadingMore(false);
    }
  };

  const close = () => {
    Keyboard.dismiss();
    onClose();
  };

  const jump = (messageId: string) => {
    Keyboard.dismiss();
    onJump(messageId);
  };

  const retry = () => setRetryNonce((value) => value + 1);

  return (
    <Sheet visible={visible} onClose={close} title={t('chatSearch')}>
      <View
        style={[
          styles.searchBox,
          { backgroundColor: palette.inputBg, borderColor: palette.border },
        ]}
      >
        <Ionicons name="search-outline" size={17} color={palette.textFaint} />
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={setQuery}
          placeholder={t('chatSearchPlaceholder')}
          placeholderTextColor={palette.textFaint}
          maxLength={MESSAGE_SEARCH_QUERY_MAX}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          style={[
            styles.searchInput,
            {
              color: palette.text,
              textAlign: rtl ? 'right' : 'left',
              writingDirection: rtl ? 'rtl' : 'ltr',
            },
          ]}
          accessibilityLabel={t('chatSearchPlaceholder')}
        />
        {query ? (
          <Pressable
            onPress={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('cancel')}
          >
            <Ionicons name="close-circle" size={18} color={palette.textFaint} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        style={styles.results}
        contentContainerStyle={styles.resultsContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!normalizedQuery ? (
          <View style={styles.state}>
            <View
              style={[
                styles.stateIcon,
                { backgroundColor: palette.accentSoft, borderColor: palette.accentBorder },
              ]}
            >
              <Ionicons name="search-outline" size={24} color={palette.accent} />
            </View>
            <Text size={15} weight="semi" align="center">
              {t('chatSearchHintTitle')}
            </Text>
            <Text size={13} color={palette.textMuted} align="center">
              {t('chatSearchHintBody')}
            </Text>
          </View>
        ) : loading ? (
          <View style={styles.state}>
            <Spinner size="small" />
            <Text size={13} color={palette.textMuted} align="center">
              {t('loading')}
            </Text>
          </View>
        ) : errorKey ? (
          <View style={styles.state}>
            <View
              style={[
                styles.stateIcon,
                { backgroundColor: palette.dangerSoft, borderColor: palette.danger },
              ]}
            >
              <Ionicons name="alert-circle-outline" size={24} color={palette.danger} />
            </View>
            <Text size={15} weight="semi" align="center">
              {t('chatSearchFailed')}
            </Text>
            <Text size={13} color={palette.textMuted} align="center">
              {t(errorKey)}
            </Text>
            <Button title={t('retry')} icon="refresh-outline" size="sm" variant="secondary" onPress={retry} />
          </View>
        ) : searched && results.length === 0 ? (
          <View style={styles.state}>
            <View
              style={[
                styles.stateIcon,
                { backgroundColor: palette.surfaceAlt, borderColor: palette.border },
              ]}
            >
              <Ionicons name="file-tray-outline" size={24} color={palette.textMuted} />
            </View>
            <Text size={15} weight="semi" align="center">
              {t('chatSearchEmptyTitle')}
            </Text>
            <Text size={13} color={palette.textMuted} align="center">
              {t('chatSearchEmptyBody')}
            </Text>
          </View>
        ) : (
          <>
            <Text size={12} color={palette.textFaint} style={{ marginBottom: spacing.sm }}>
              {t('chatSearchJumpHint')}
            </Text>
            {results.map((result) => (
              <Pressable
                key={result.messageId}
                onPress={() => jump(result.messageId)}
                accessibilityRole="button"
                accessibilityLabel={`${t(result.author === 'user' ? 'chatPinAuthorUser' : 'chatPinAuthorAssistant')} — ${result.snippet}`}
                style={({ pressed }) => [
                  styles.resultRow,
                  {
                    backgroundColor: palette.surfaceAlt,
                    borderColor: palette.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <View style={styles.resultMeta}>
                  <Ionicons
                    name={result.author === 'user' ? 'person-outline' : 'sparkles-outline'}
                    size={12}
                    color={palette.accent}
                  />
                  <Text size={11.5} weight="semi" color={palette.accent}>
                    {t(result.author === 'user' ? 'chatPinAuthorUser' : 'chatPinAuthorAssistant')}
                  </Text>
                  <Text size={11} color={palette.textFaint}>
                    {formatTime(result.createdAt, lang)}
                  </Text>
                </View>
                <Text
                  size={13.5}
                  color={palette.text}
                  numberOfLines={4}
                  style={autoTextStyle(result.snippet, fallbackDir)}
                >
                  {splitSearchHighlight(result.snippet, normalizedQuery).map((segment, index) =>
                    segment.match ? (
                      <RNText
                        key={index}
                        style={{ backgroundColor: palette.accentSoft, color: palette.accent, fontWeight: '700' }}
                      >
                        {segment.text}
                      </RNText>
                    ) : (
                      <RNText key={index}>{segment.text}</RNText>
                    ),
                  )}
                </Text>
              </Pressable>
            ))}
            {hasMore ? (
              <Pressable
                onPress={() => void loadMore()}
                disabled={loadingMore}
                accessibilityRole="button"
                accessibilityLabel={t('chatSearchLoadMore')}
                style={[
                  styles.moreBtn,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                {loadingMore ? <Spinner size="small" /> : <Ionicons name="chevron-down" size={15} color={palette.textMuted} />}
                <Text size={12.5} color={palette.textMuted}>
                  {t(loadingMore ? 'chatSearchLoadingMore' : 'chatSearchLoadMore')}
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    height: 44,
    marginBottom: spacing.md,
  },
  searchInput: {
    flex: 1,
    height: 42,
    fontSize: 14.5,
    paddingVertical: 0,
  },
  results: { maxHeight: 320 },
  resultsContent: { paddingBottom: spacing.sm, gap: spacing.sm },
  state: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  stateIcon: {
    width: 50,
    height: 50,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  resultRow: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 6,
  },
  resultMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  moreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginTop: spacing.xs,
  },
});
