import { describe, expect, test } from 'bun:test';
import { autoTextStyle, detectDirection, FSI, isolate, isolateLtr, isolateRtl, LRI, PDI, RLI } from '../src/lib/bidi';
import { translate } from '../src/lib/i18n';

describe('bidi isolation helpers', () => {
  test('wraps non-empty values in the requested isolate', () => {
    expect(isolateLtr('OpenCode')).toBe(`${LRI}OpenCode${PDI}`);
    expect(isolateRtl('فارسی')).toBe(`${RLI}فارسی${PDI}`);
    expect(isolate('Termux')).toBe(`${FSI}Termux${PDI}`);
  });

  test('keeps empty values empty', () => {
    expect(isolateLtr('')).toBe('');
    expect(isolateRtl('')).toBe('');
    expect(isolate('')).toBe('');
  });
});

describe('detectDirection', () => {
  test('marks Persian and mixed blocks RTL even when they start with Latin', () => {
    expect(detectDirection('سلام دنیا')).toBe('rtl');
    expect(detectDirection('OpenCode CLI روی Termux')).toBe('rtl');
    expect(detectDirection('vc13-smoke-test دریافت شد.')).toBe('rtl');
    expect(detectDirection('نسخه 0.2.1 آماده است')).toBe('rtl');
  });

  test('keeps purely Latin blocks LTR', () => {
    expect(detectDirection('OpenCode 2.6.6')).toBe('ltr');
    expect(detectDirection('pkg install -y opencode')).toBe('ltr');
    expect(detectDirection('/data/data/com.termux/files/home')).toBe('ltr');
  });

  test('uses the fallback for neutral-only or empty text', () => {
    expect(detectDirection('۱۲۳۴۵')).toBe('rtl');
    expect(detectDirection('12345')).toBe('rtl');
    expect(detectDirection('— …', 'ltr')).toBe('ltr');
    expect(detectDirection('', 'ltr')).toBe('ltr');
    expect(detectDirection('')).toBe('rtl');
  });

  test('autoTextStyle aligns and directs by detected language', () => {
    expect(autoTextStyle('پیام فارسی')).toEqual({ writingDirection: 'rtl', textAlign: 'right' });
    expect(autoTextStyle('English message')).toEqual({ writingDirection: 'ltr', textAlign: 'left' });
    expect(autoTextStyle('123', 'ltr')).toEqual({ writingDirection: 'ltr', textAlign: 'left' });
  });
});

describe('translate bidi handling', () => {
  test('isolates interpolated params in both locales', () => {
    expect(translate('fa', 'settingsOutboxCount', { count: 3 })).toContain(`${FSI}3${PDI}`);
    expect(translate('en', 'settingsOutboxCount', { count: 3 })).toContain(`${FSI}3${PDI}`);
    expect(translate('fa', 'settingsAboutText', { version: '0.2.1' })).toContain(`${FSI}0.2.1${PDI}`);
  });

  test('drops empty params without an empty isolate pair', () => {
    const text = translate('fa', 'settingsOutboxCount', { count: '' });
    expect(text).not.toContain(FSI);
    expect(text).not.toContain(PDI);
  });

  test('isolates static Latin tokens in Persian strings but leaves English plain', () => {
    expect(translate('fa', 'settingsLanguageEn')).toBe(`${LRI}English${PDI}`);
    expect(translate('en', 'settingsLanguageEn')).toBe('English');
    expect(translate('fa', 'errNoProvider')).toContain(`${LRI}OpenCode${PDI}`);
    expect(translate('en', 'errNoProvider')).not.toContain(LRI);
  });

  test('keeps missing keys visible instead of throwing', () => {
    expect(translate('fa', 'definitely_missing_key')).toBe('definitely_missing_key');
  });
});
