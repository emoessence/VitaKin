//spacing.ts
/**
 * Layout tokens: 4-pt spacing scale, radii, sizing and touch targets.
 */

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  sm: 6,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const borderWidth = {
  thin: 1,
  medium: 2, // focus rings, high-contrast borders
} as const;

/**
 * Minimum interactive size. WCAG 2.1 SC 2.5.5 recommends 44x44;
 * 48 is used to suit older adults and users with limited dexterity.
 */
export const touchTarget = {
  min: 48,
  hitSlop: { top: 8, bottom: 8, left: 8, right: 8 },
} as const;

export const iconSize = {
  sm: 20,
  md: 24,
  lg: 32,
  xl: 48,
} as const;

export const layout = {
  screenPadding: spacing.md,
  cardPadding: spacing.md,
  sectionGap: spacing.lg,
  bottomNavHeight: 64,
  fabSize: 56,
} as const;