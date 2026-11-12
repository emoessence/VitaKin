//typography.ts
/**
 * Typography tokens. Sizes scale with the user's Text Size preference
 * from Accessibility Settings (FR15).
 *
 * Body text starts at 16 and line height is >= 1.4x for readability.
 * Replace `fontFamily` with the Figma typeface once it is loaded via expo-font.
 */
import { Platform, TextStyle } from 'react-native';

/** Legacy three-step preference. Still read for users who saved it before the slider existed. */
export type TextSizePreference = 'default' | 'large' | 'extraLarge';

export const TEXT_SCALE: Record<TextSizePreference, number> = {
  default: 1,
  large: 1.25,
  extraLarge: 1.5,
};

/** In-app text size slider: 100% to 200% in 5% steps. */
export const TEXT_SCALE_MIN = 1;
export const TEXT_SCALE_MAX = 2;
export const TEXT_SCALE_STEP = 0.05;

/**
 * Largest TOTAL text scale (in-app slider x phone Text Size setting) the layouts are designed for.
 * WCAG 1.4.4 requires text to resize to 200% without loss of content.
 */
export const TEXT_TOTAL_MAX = 2;

export const clampTextScale = (n: number): number => {
  const stepped = Math.round(n / TEXT_SCALE_STEP) * TEXT_SCALE_STEP;
  return Math.round(Math.min(TEXT_SCALE_MAX, Math.max(TEXT_SCALE_MIN, stepped)) * 100) / 100;
};

/** New numeric preference wins; otherwise fall back to the old three-step one. */
export function resolveTextScale(pref?: { textScale?: number; textSize?: TextSizePreference }): number {
  if (typeof pref?.textScale === 'number' && Number.isFinite(pref.textScale)) {
    return clampTextScale(pref.textScale);
  }
  return TEXT_SCALE[pref?.textSize ?? 'default'];
}

/**
 * Value for Text's maxFontSizeMultiplier. The in-app scale is already in the font size,
 * so only the phone's own setting is capped here, keeping the total at TEXT_TOTAL_MAX.
 */
export const maxFontScaleFor = (appScale: number): number => Math.max(1, TEXT_TOTAL_MAX / appScale);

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

/** Accepts a numeric scale (1 to 2) or a legacy size name. */
export const getTypography = (
  size: TextSizePreference | number = 'default',
): Record<TypographyVariant, TextStyle> => {
  const scale = typeof size === 'number' ? size : TEXT_SCALE[size];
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
