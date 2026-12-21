import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Lexer, type Token, type Tokens } from 'marked';
import * as Clipboard from 'expo-clipboard';
import { Text } from './Text';
import { monoFont, radius, spacing, useIsRtl, usePalette } from '../lib/theme';
import { autoTextStyle, FSI, PDI, type TextDirection } from '../lib/bidi';

function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const palette = usePalette();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <View style={[styles.codeBlock, { backgroundColor: palette.codeBg, borderColor: palette.border }]}>
      <View style={[styles.codeHeader, { borderBottomColor: palette.border }]}>
        <Text size={11} color={palette.textFaint} style={{ fontFamily: monoFont }} align="left">
          {lang || 'code'}
        </Text>
        <Pressable onPress={copy} hitSlop={8} style={styles.codeCopy}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color={palette.textMuted} />
          <Text size={11} color={palette.textMuted} align="left">
            {copied ? '✓' : ''}
          </Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Text
          size={12.5}
          color={palette.codeText}
          style={[styles.codeText, { writingDirection: 'ltr', textAlign: 'left' }]}
          selectable
          align="left"
        >
          {code}
        </Text>
      </ScrollView>
    </View>
  );
}

function inline(
  tokens: Token[] | undefined,
  palette: ReturnType<typeof usePalette>,
  keyPrefix: string,
): React.ReactNode[] {
  if (!tokens) return [];
  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (token.type) {
      case 'text': {
        const t = token as Tokens.Text;
        if (t.tokens && t.tokens.length > 0) return <Text key={key}>{inline(t.tokens, palette, key)}</Text>;
        return <Text key={key}>{t.text}</Text>;
      }
      case 'strong':
        return (
          <Text key={key} weight="bold">
            {inline((token as Tokens.Strong).tokens, palette, key)}
          </Text>
        );
      case 'em':
        return (
          <Text key={key} style={{ fontStyle: 'italic' }}>
            {inline((token as Tokens.Em).tokens, palette, key)}
          </Text>
        );
      case 'del':
        return (
          <Text key={key} style={{ textDecorationLine: 'line-through' }}>
            {inline((token as Tokens.Del).tokens, palette, key)}
          </Text>
        );
      case 'codespan':
        return (
          <Text
            key={key}
            style={{
              fontFamily: monoFont,
              backgroundColor: palette.codeBg,
              color: palette.codeText,
              fontSize: 13,
            }}
          >
            {' '}
            {FSI}
            {(token as Tokens.Codespan).text}
            {PDI}{' '}
          </Text>
        );
      case 'br':
        return <Text key={key}>{'\n'}</Text>;
      case 'link': {
        const link = token as Tokens.Link;
        return (
          <Text
            key={key}
            color={palette.accent}
            style={{ textDecorationLine: 'underline' }}
            onPress={() => {
              Linking.openURL(link.href).catch(() => {});
            }}
          >
            {FSI}
            {inline(link.tokens, palette, key)}
            {PDI}
          </Text>
        );
      }
      case 'image': {
        const image = token as Tokens.Image;
        return (
          <Text key={key} color={palette.textMuted}>
            [{FSI}
            {image.text}
            {PDI}]
          </Text>
        );
      }
      case 'escape':
        return <Text key={key}>{(token as Tokens.Escape).text}</Text>;
      case 'html':
        return <Text key={key}>{(token as Tokens.HTML).text}</Text>;
      default:
        return null;
    }
  });
}

function renderBlocks(
  tokens: Token[],
  palette: ReturnType<typeof usePalette>,
  fallbackDir: TextDirection,
  keyPrefix = 'md',
): React.ReactNode[] {
  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (token.type) {
      case 'space':
        return null;
      case 'code':
        return <CodeBlock key={key} code={(token as Tokens.Code).text} lang={(token as Tokens.Code).lang} />;
      case 'heading': {
        const heading = token as Tokens.Heading;
        const size = heading.depth <= 1 ? 22 : heading.depth === 2 ? 19 : heading.depth === 3 ? 17 : 15.5;
        return (
          <Text
            key={key}
            weight="bold"
            size={size}
            style={[styles.heading, autoTextStyle(heading.text, fallbackDir)]}
          >
            {inline(heading.tokens, palette, key)}
          </Text>
        );
      }
      case 'paragraph': {
        const paragraph = token as Tokens.Paragraph;
        return (
          <Text key={key} style={[styles.paragraph, autoTextStyle(paragraph.text, fallbackDir)]}>
            {inline(paragraph.tokens, palette, key)}
          </Text>
        );
      }
      case 'text': {
        const text = token as Tokens.Text;
        if (text.tokens && text.tokens.length > 0) {
          return (
            <Text key={key} style={[styles.paragraph, autoTextStyle(text.text, fallbackDir)]}>
              {inline(text.tokens, palette, key)}
            </Text>
          );
        }
        return (
          <Text key={key} style={[styles.paragraph, autoTextStyle(text.text, fallbackDir)]}>
            {text.text}
          </Text>
        );
      }
      case 'blockquote': {
        const quote = token as Tokens.Blockquote;
        return (
          <View
            key={key}
            style={[styles.quote, { borderStartColor: palette.accent, backgroundColor: palette.accentSoft }]}
          >
            {renderBlocks(quote.tokens, palette, fallbackDir, key)}
          </View>
        );
      }
      case 'hr':
        return <View key={key} style={[styles.hr, { backgroundColor: palette.border }]} />;
      case 'list': {
        const list = token as Tokens.List;
        return (
          <View key={key} style={styles.list}>
            {list.items.map((item, itemIndex) => {
              const itemKey = `${key}-i${itemIndex}`;
              const marker = list.ordered ? `${(Number(list.start) || 1) + itemIndex}.` : '•';
              const nestedLists = item.tokens.filter((t) => t.type === 'list');
              const contentTokens = item.tokens.filter((t) => t.type !== 'list');
              return (
                <View key={itemKey} style={styles.listItem}>
                  <Text size={14} weight="semi" color={palette.textMuted} style={styles.listMarker} align="center">
                    {item.task ? (item.checked ? '✓' : '○') : marker}
                  </Text>
                  <View style={{ flex: 1 }}>
                    {contentTokens.map((t, i) => {
                      const contentKey = `${itemKey}-${i}`;
                      if (t.type === 'text') {
                        const textToken = t as Tokens.Text;
                        return (
                          <Text
                            key={contentKey}
                            size={15}
                            style={[
                              styles.paragraph,
                              autoTextStyle(textToken.text, fallbackDir),
                              item.task && item.checked
                                ? { textDecorationLine: 'line-through', opacity: 0.7 }
                                : null,
                            ]}
                          >
                            {textToken.tokens
                              ? inline(textToken.tokens, palette, contentKey)
                              : textToken.text}
                          </Text>
                        );
                      }
                      return <View key={contentKey}>{renderBlocks([t], palette, fallbackDir, contentKey)}</View>;
                    })}
                    {nestedLists.map((t, i) => (
                      <View key={`${itemKey}-n${i}`}>{renderBlocks([t], palette, fallbackDir, `${itemKey}-n${i}`)}</View>
                    ))}
                  </View>
                </View>
              );
            })}
          </View>
        );
      }
      case 'table': {
        const table = token as Tokens.Table;
        const cellWidth = 130;
        return (
          <ScrollView key={key} horizontal showsHorizontalScrollIndicator={false} style={styles.tableWrap}>
            <View style={[styles.table, { borderColor: palette.border }]}>
              <View style={[styles.tableRow, { backgroundColor: palette.surfaceAlt }]}>
                {table.header.map((cell, cellIndex) => (
                  <View
                    key={`${key}-h${cellIndex}`}
                    style={[styles.tableCell, { borderColor: palette.border, width: cellWidth }]}
                  >
                    <Text
                      size={13}
                      weight="semi"
                      style={autoTextStyle(cell.text, fallbackDir)}
                    >
                      {inline(cell.tokens, palette, `${key}-h${cellIndex}`)}
                    </Text>
                  </View>
                ))}
              </View>
              {table.rows.map((row, rowIndex) => (
                <View key={`${key}-r${rowIndex}`} style={styles.tableRow}>
                  {row.map((cell, cellIndex) => (
                    <View
                      key={`${key}-r${rowIndex}c${cellIndex}`}
                      style={[styles.tableCell, { borderColor: palette.border, width: cellWidth }]}
                    >
                      <Text size={13} style={autoTextStyle(cell.text, fallbackDir)}>
                        {inline(cell.tokens, palette, `${key}-r${rowIndex}c${cellIndex}`)}
                      </Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        );
      }
      case 'html': {
        const html = (token as Tokens.HTML).text;
        return (
          <Text
            key={key}
            size={13}
            color={palette.textMuted}
            style={[styles.paragraph, autoTextStyle(html, fallbackDir)]}
          >
            {html}
          </Text>
        );
      }
      default:
        return null;
    }
  });
}

export function Markdown({ text }: { text: string }) {
  const palette = usePalette();
  const rtl = useIsRtl();
  const fallbackDir: TextDirection = rtl ? 'rtl' : 'ltr';
  if (!text) return null;
  let tokens: Token[];
  try {
    tokens = Lexer.lex(text);
  } catch {
    return <Text style={[styles.paragraph, autoTextStyle(text, fallbackDir)]}>{text}</Text>;
  }
  return <View style={styles.root}>{renderBlocks(tokens, palette, fallbackDir)}</View>;
}

const styles = StyleSheet.create({
  root: { gap: 2 },
  paragraph: { fontSize: 15, lineHeight: 23 },
  heading: { marginTop: spacing.sm, marginBottom: spacing.xs },
  codeBlock: {
    borderRadius: radius.md,
    borderWidth: 1,
    marginVertical: spacing.sm,
    overflow: 'hidden',
  },
  codeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  codeCopy: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  codeText: {
    fontFamily: monoFont,
    fontSize: 12.5,
    lineHeight: 19,
    padding: spacing.md,
    minWidth: '100%',
  },
  quote: {
    borderStartWidth: 3,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    marginVertical: spacing.sm,
  },
  hr: { height: StyleSheet.hairlineWidth, marginVertical: spacing.md },
  list: { gap: 4, marginVertical: spacing.xs },
  listItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  listMarker: { width: 22, lineHeight: 23 },
  tableWrap: { marginVertical: spacing.sm },
  table: { borderWidth: 1, borderRadius: radius.sm, overflow: 'hidden' },
  tableRow: { flexDirection: 'row' },
  tableCell: { padding: 8, borderWidth: StyleSheet.hairlineWidth },
});
