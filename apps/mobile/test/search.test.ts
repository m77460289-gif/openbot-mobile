import { describe, expect, test } from 'bun:test';
import { findSearchMatchRanges, normalizeSearchQuery } from '@openbot-mobile/contracts';
import { splitSearchHighlight } from '../src/lib/search';

describe('normalizeSearchQuery', () => {
  test('trims and collapses whitespace runs', () => {
    expect(normalizeSearchQuery('  hello   world  ')).toBe('hello world');
    expect(normalizeSearchQuery('a\tb\nc')).toBe('a b c');
    expect(normalizeSearchQuery('   ')).toBe('');
  });

  test('lowercases ASCII letters only', () => {
    expect(normalizeSearchQuery('HeLLo OpenCode 2')).toBe('hello opencode 2');
    expect(normalizeSearchQuery('سلام دنیا')).toBe('سلام دنیا');
  });

  test('unifies Arabic/Persian letter variants', () => {
    expect(normalizeSearchQuery('علي')).toBe('علی');
    expect(normalizeSearchQuery('مصطفى')).toBe('مصطفی');
    expect(normalizeSearchQuery('كتاب')).toBe('کتاب');
    expect(normalizeSearchQuery('مدرسة')).toBe('مدرسه');
    expect(normalizeSearchQuery('أحمد إيران آقا')).toBe('احمد ایران اقا');
  });
});

describe('splitSearchHighlight', () => {
  test('returns a single plain segment when there is no match or query', () => {
    expect(splitSearchHighlight('hello', '')).toEqual([{ text: 'hello', match: false }]);
    expect(splitSearchHighlight('', 'hello')).toEqual([]);
    expect(splitSearchHighlight('hello', 'missing')).toEqual([{ text: 'hello', match: false }]);
  });

  test('splits every case-insensitive occurrence', () => {
    expect(splitSearchHighlight('Hello hello HELLO', 'hello')).toEqual([
      { text: 'Hello', match: true },
      { text: ' ', match: false },
      { text: 'hello', match: true },
      { text: ' ', match: false },
      { text: 'HELLO', match: true },
    ]);
  });

  test('highlights matches across Arabic/Persian letter variants', () => {
    const text = 'سلام يار عزیز';
    expect(splitSearchHighlight(text, 'یار')).toEqual([
      { text: 'سلام ', match: false },
      { text: 'يار', match: true },
      { text: ' عزیز', match: false },
    ]);
    expect(splitSearchHighlight('كتاب خوب', 'کتاب')).toEqual([
      { text: 'كتاب', match: true },
      { text: ' خوب', match: false },
    ]);
  });

  test('highlights a phrase that spans collapsed whitespace in the snippet', () => {
    const text = 'first line\n\nsecond   line';
    expect(splitSearchHighlight(text, 'line second')).toEqual([
      { text: 'first ', match: false },
      { text: 'line\n\nsecond', match: true },
      { text: '   line', match: false },
    ]);
  });

  test('preserves emoji surrogate pairs in and around matches', () => {
    const text = '😀 hello 😀';
    expect(splitSearchHighlight(text, 'hello')).toEqual([
      { text: '😀 ', match: false },
      { text: 'hello', match: true },
      { text: ' 😀', match: false },
    ]);
    expect(findSearchMatchRanges('😀😀', '😀')).toEqual([
      { start: 0, end: 2 },
      { start: 2, end: 4 },
    ]);
  });
});
