import { forwardRef, type ComponentRef } from 'react';
import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { useFont, useIsRtl, usePalette, type FontWeight } from '../lib/theme';

type RNTextRef = ComponentRef<typeof RNText>;

export interface AppTextProps extends TextProps {
  weight?: FontWeight;
  color?: string;
  size?: number;
  align?: TextStyle['textAlign'];
}

export const Text = forwardRef<RNTextRef, AppTextProps>(function Text(
  { weight = 'regular', color, size, align, style, ...rest },
  ref,
) {
  const font = useFont(weight);
  const rtl = useIsRtl();
  const palette = usePalette();
  return (
    <RNText
      ref={ref}
      {...rest}
      style={[
        {
          color: color ?? palette.text,
          fontFamily: font,
          fontSize: size ?? 15,
          writingDirection: rtl ? 'rtl' : 'ltr',
          textAlign: align ?? (rtl ? 'right' : 'left'),
        },
        style,
      ]}
    />
  );
});
