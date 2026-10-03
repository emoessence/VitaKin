//typography.ts
/**
 * Typography tokens. Sizes scale with the user's Text Size preference
 * from Accessibility Settings (FR15).
 *
 * Body text starts at 16 and line height is >= 1.4x for readability.
 * Replace `fontFamily` with the Figma typeface once it is loaded via expo-font.
 */
import { Platform, TextStyle } from 'react-native';

export type TextSizePreference = 'default' | 'large' | 'extraLarge';

export const TEXT_SCALE: Record<TextSizePreference, number> = {
  default: 1,
  large: 1.25,
  extraLarge: 1.5,
};

export type TypographyVariant =
  | 'display'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bodyLarge'
  | 'body'
  | 'label'
  | 'caption'
  | 'button';

export const fontFamily = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default: 'System',
});

type Weight = NonNullable<TextStyle['fontWeight']>;

const base: Record<
  TypographyVariant,
  { fontSize: number; lineHeightRatio: number; fontWeight: Weight }
> = {
  display: { fontSize: 32, lineHeightRatio: 1.25, fontWeight: '700' },
  h1: { fontSize: 28, lineHeightRatio: 1.25, fontWeight: '700' },
  h2: { fontSize: 24, lineHeightRatio: 1.3, fontWeight: '700' },
  h3: { fontSize: 20, lineHeightRatio: 1.3, fontWeight: '600' },
  bodyLarge: { fontSize: 18, lineHeightRatio: 1.45, fontWeight: '400' },
  body: { fontSize: 16, lineHeightRatio: 1.5, fontWeight: '400' },
  label: { fontSize: 16, lineHeightRatio: 1.35, fontWeight: '600' },
  caption: { fontSize: 14, lineHeightRatio: 1.4, fontWeight: '400' },
  button: { fontSize: 16, lineHeightRatio: 1.25, fontWeight: '600' },
};

export const getTypography = (
  size: TextSizePreference = 'default',
): Record<TypographyVariant, TextStyle> => {
  const scale = TEXT_SCALE[size];
  const styles = {} as Record<TypographyVariant, TextStyle>;
  (Object.keys(base) as TypographyVariant[]).forEach((variant) => {
    const { fontSize, lineHeightRatio, fontWeight } = base[variant];
    const scaled = Math.round(fontSize * scale);
    styles[variant] = {
      fontFamily,
      fontSize: scaled,
      lineHeight: Math.round(scaled * lineHeightRatio),
      fontWeight,
    };
  });
  return styles;
};

/** Default-size styles for places that don't read user preferences. */
export const typography = getTypography('default');