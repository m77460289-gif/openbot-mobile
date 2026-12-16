import { Platform, useColorScheme } from 'react-native';
import { useSettings } from '../store/settings';

export type FontWeight = 'regular' | 'medium' | 'semi' | 'bold';

export interface Palette {
  dark: boolean;
  background: string;
  surface: string;
  surfaceAlt: string;
  elevated: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textFaint: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  accentBorder: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  bubbleUser: string;
  bubbleUserText: string;
  bubbleAssistant: string;
  codeBg: string;
  codeText: string;
  inputBg: string;
  overlay: string;
  tabBar: string;
  shadow: string;
}

const darkPalette: Palette = {
  dark: true,
  background: '#0B0D17',
  surface: '#141726',
  surfaceAlt: '#1A1E30',
  elevated: '#20253A',
  border: '#252A40',
  borderStrong: '#343B58',
  text: '#F2F3F8',
  textMuted: '#9AA1BB',
  textFaint: '#6B728F',
  accent: '#7C6CFF',
  accentText: '#FFFFFF',
  accentSoft: 'rgba(124, 108, 255, 0.16)',
  accentBorder: 'rgba(124, 108, 255, 0.42)',
  success: '#4ADEB2',
  successSoft: 'rgba(74, 222, 178, 0.14)',
  warning: '#F5B54A',
  warningSoft: 'rgba(245, 181, 74, 0.14)',
  danger: '#F07178',
  dangerSoft: 'rgba(240, 113, 120, 0.14)',
  bubbleUser: '#5B4BE0',
  bubbleUserText: '#FFFFFF',
  bubbleAssistant: '#161A2B',
  codeBg: '#0E1120',
  codeText: '#C9D1F2',
  inputBg: '#171B2C',
  overlay: 'rgba(4, 5, 12, 0.72)',
  tabBar: '#0E1120',
  shadow: '#000000',
};

const lightPalette: Palette = {
  dark: false,
  background: '#F5F6FB',
  surface: '#FFFFFF',
  surfaceAlt: '#F0F2F9',
  elevated: '#FFFFFF',
  border: '#E3E6F1',
  borderStrong: '#C9CEE0',
  text: '#141728',
  textMuted: '#5E6580',
  textFaint: '#8C93AB',
  accent: '#6152E8',
  accentText: '#FFFFFF',
  accentSoft: 'rgba(97, 82, 232, 0.10)',
  accentBorder: 'rgba(97, 82, 232, 0.32)',
  success: '#149E7A',
  successSoft: 'rgba(20, 158, 122, 0.10)',
  warning: '#B7791F',
  warningSoft: 'rgba(183, 121, 31, 0.12)',
  danger: '#D14343',
  dangerSoft: 'rgba(209, 67, 67, 0.10)',
  bubbleUser: '#6152E8',
  bubbleUserText: '#FFFFFF',
  bubbleAssistant: '#FFFFFF',
  codeBg: '#F2F4FA',
  codeText: '#283049',
  inputBg: '#F0F2F9',
  overlay: 'rgba(16, 18, 32, 0.45)',
  tabBar: '#FFFFFF',
  shadow: '#303650',
};

export function usePalette(): Palette {
  const mode = useSettings((s) => s.theme);
  const system = useColorScheme();
  const dark = mode === 'system' ? system !== 'light' : mode === 'dark';
  return dark ? darkPalette : lightPalette;
}

export function useIsRtl(): boolean {
  return useSettings((s) => s.language) === 'fa';
}

const FA_FONTS: Record<FontWeight, string> = {
  regular: 'Vazirmatn_400Regular',
  medium: 'Vazirmatn_500Medium',
  semi: 'Vazirmatn_600SemiBold',
  bold: 'Vazirmatn_700Bold',
};

const EN_FONTS: Record<FontWeight, string> = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semi: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

export function useFont(weight: FontWeight = 'regular'): string {
  const lang = useSettings((s) => s.language);
  return lang === 'fa' ? FA_FONTS[weight] : EN_FONTS[weight];
}

export const monoFont = Platform.select({ ios: 'Menlo', default: 'monospace' });

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;
