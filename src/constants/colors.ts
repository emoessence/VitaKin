//colors.ts
/**
 * VitaKin colour tokens (navy-blue / white palette, proposal Section 3.4.5).
 *
 * NOTE: hex values are placeholders chosen to meet WCAG 2.1 AA contrast.
 * Replace them with the exact values from the Figma file, then re-check
 * contrast (4.5:1 for normal text, 3:1 for large text and UI components).
 *
 * Status is never conveyed by colour alone (proposal 3.4.6): always pair
 * these colours with an icon and a text label.
 */

export interface ColorPalette {
  // Brand / interactive
  primary: string;
  primaryPressed: string;
  primarySoft: string; // tinted background for selected/active items
  onPrimary: string; // text/icons on top of primary

  // Surfaces
  background: string;
  surface: string; // cards
  border: string;
  borderStrong: string;
  overlay: string; // modal scrim
  unreadBackground: string; // unread notifications

  // Text
  textPrimary: string;
  textSecondary: string;
  textDisabled: string;

  // Status (medication: taken / missed; general feedback)
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  error: string;
  errorSoft: string;

  // AI-assisted content label (proposal 3.4.5: AI features are visually distinguished)
  aiBadge: string;
  aiBadgeBackground: string;
}

export const lightColors: ColorPalette = {
  primary: '#14285A',
  primaryPressed: '#0C1B40',
  primarySoft: '#E8ECF7',
  onPrimary: '#FFFFFF',

  background: '#FFFFFF',
  surface: '#F5F7FC',
  border: '#C9D1E3',
  borderStrong: '#6B7694',
  overlay: 'rgba(12, 27, 64, 0.55)',
  unreadBackground: '#EEF2FC',

  textPrimary: '#141B2D',
  textSecondary: '#4A5470',
  textDisabled: '#8A93A6',

  success: '#1B7F4B',
  successSoft: '#E4F4EA',
  warning: '#7A4B00',
  warningSoft: '#FFF4D6',
  error: '#B3261E',
  errorSoft: '#FCE8E6',

  aiBadge: '#4A3AA7',
  aiBadgeBackground: '#ECEAFB',
};

/** Used when the user turns on High Contrast in Accessibility Settings. */
export const highContrastColors: ColorPalette = {
  primary: '#001A66',
  primaryPressed: '#000F40',
  primarySoft: '#FFFFFF',
  onPrimary: '#FFFFFF',

  background: '#FFFFFF',
  surface: '#FFFFFF',
  border: '#000000',
  borderStrong: '#000000',
  overlay: 'rgba(0, 0, 0, 0.75)',
  unreadBackground: '#FFFFFF',

  textPrimary: '#000000',
  textSecondary: '#1A1A1A',
  textDisabled: '#595959',

  success: '#005A2B',
  successSoft: '#FFFFFF',
  warning: '#5C3A00',
  warningSoft: '#FFFFFF',
  error: '#8C0000',
  errorSoft: '#FFFFFF',

  aiBadge: '#2E1F7A',
  aiBadgeBackground: '#FFFFFF',
};

export const getColors = (highContrast: boolean): ColorPalette =>
  highContrast ? highContrastColors : lightColors;