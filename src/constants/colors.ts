//colors.ts
/**
 * VitaKin colour tokens, sampled from the Figma exports (proposal Section 3.4.5).
 * Brand values: slate navy #343D59 (buttons, splash), lavender #ACB4DB (input fields, selected rows).
 *
 * Contrast (WCAG 2.1 AA) checked for the pairs the auth screens use:
 *   onPrimary/primary 10.7:1 · textPrimary/field 8.4:1 · placeholder/field 5.8:1
 *   fieldBorder/background 4.5:1 (the lavender fill alone is only 2:1 against white, so inputs also get a border)
 *   link/background 7.9:1
 *
 * Status is never conveyed by colour alone (proposal 3.4.6): always pair these colours with an icon and a text label.
 * Status colours (success/warning/error) are still the earlier placeholders; replace when those screens are built.
 */

export interface ColorPalette {
  // Brand / interactive
  primary: string;
  primaryPressed: string;
  primarySoft: string; // tinted background for pressed/selected items
  onPrimary: string; // text/icons on top of primary

  // Form fields (Figma: lavender pill inputs)
  field: string;
  fieldBorder: string;
  placeholder: string;
  link: string;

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
  primary: "#343D59",
  primaryPressed: "#232A40",
  primarySoft: "#E8ECF7",
  onPrimary: "#FFFFFF",

  field: "#ACB4DB",
  fieldBorder: "#6B7694",
  placeholder: "#2F3750",
  link: "#3A4A9F",

  background: "#FFFFFF",
  surface: "#F5F7FC",
  border: "#C9D1E3",
  borderStrong: "#6B7694",
  overlay: "rgba(35, 42, 64, 0.6)",
  unreadBackground: "#EEF2FC",

  textPrimary: "#141B2D",
  textSecondary: "#4A5470",
  textDisabled: "#8A93A6",

  success: "#1B7F4B",
  successSoft: "#E4F4EA",
  warning: "#7A4B00",
  warningSoft: "#FFF4D6",
  error: "#B3261E",
  errorSoft: "#FCE8E6",

  aiBadge: "#4A3AA7",
  aiBadgeBackground: "#ECEAFB",
};

/** Used when the user turns on High Contrast in Accessibility Settings. */
export const highContrastColors: ColorPalette = {
  primary: "#1F2640",
  primaryPressed: "#000F40",
  primarySoft: "#FFFFFF",
  onPrimary: "#FFFFFF",

  field: "#FFFFFF",
  fieldBorder: "#000000",
  placeholder: "#1A1A1A",
  link: "#001A66",

  background: "#FFFFFF",
  surface: "#FFFFFF",
  border: "#000000",
  borderStrong: "#000000",
  overlay: "rgba(0, 0, 0, 0.75)",
  unreadBackground: "#FFFFFF",

  textPrimary: "#000000",
  textSecondary: "#1A1A1A",
  textDisabled: "#595959",

  success: "#005A2B",
  successSoft: "#FFFFFF",
  warning: "#5C3A00",
  warningSoft: "#FFFFFF",
  error: "#8C0000",
  errorSoft: "#FFFFFF",

  aiBadge: "#2E1F7A",
  aiBadgeBackground: "#FFFFFF",
};

export const getColors = (highContrast: boolean): ColorPalette =>
  highContrast ? highContrastColors : lightColors;

//avatar colors fallback
export const avatarColors = [
  '#14285A', // navy
  '#A32A1F', // red
  '#1F5F3A', // forest green
  '#5B2A86', // purple
  '#8A6A00', // mustard
  '#0B6A8A', // cyan-blue
  '#9B1F6E', // magenta
  '#5C6B12', // olive
  '#4E5BA6', // periwinkle
  '#7A3E12', // brown
  '#0E6B55', // sea green
  '#6B2D5C', // plum
  '#1D4F91', // blue
  '#A0410D', // rust
  '#3F4A63', // slate
  '#3F7A1F', // lime green
  '#8A1C3A', // crimson
  '#4A3AA7', // indigo
  '#0F5C63', // teal
  '#5A4A42', // warm grey
  '#2F6B2F', // green
  '#8A4B08', // amber-brown
  '#B03A5B', // rose
] as const;

export type RelationshipGroup = "partner" | "parent" | "grandparent" | "child" | "sibling" | "other";

export const relationshipAvatarColors: Record<RelationshipGroup, readonly string[]> = {
  partner:     ["#0D1F4D", "#2552B8"],                                         // 2
  parent:      ["#0F3D14", "#1B5E20", "#2E7D32", "#2F7A34", "#3A7F3E"],        // 5
  grandparent: ["#3A0F6B", "#4A148C", "#5E1A8F", "#6A1B9A", "#7340A0"],        // 5
  child:       ["#4E1F05", "#64290A", "#7A330C", "#8F3A0A", "#A0410D", "#AB4A0E"], // 6
  sibling:     ["#6B0A3A", "#8F0F4E", "#AD1457"],                              // 3
  other:       ["#2B2B2B", "#4A4A4A", "#656565"],                              // 3
};

const GROUP_OF: Record<string, RelationshipGroup> = {
  self: "partner",
  spouse: "partner",
  parent: "parent",
  grandparent: "grandparent",
  child: "child",
  sibling: "sibling",
  "other relative": "other",
};

export function relationshipGroup(relationship?: string): RelationshipGroup | undefined {
  return relationship ? GROUP_OF[relationship.trim().toLowerCase()] : undefined;
}

export function relationshipShades(relationship?: string): readonly string[] | undefined {
  const g = relationshipGroup(relationship);
  return g ? relationshipAvatarColors[g] : undefined;
}

/** One shade per member, by position within the group. Stable because memberIds never change. */
export function buildAvatarColorMap(
  members: { memberId: string; relationship?: string }[]
): Record<string, string> {
  const map: Record<string, string> = {};
  const used: Record<string, number> = {};
  [...members]
    .sort((a, b) => a.memberId.localeCompare(b.memberId))
    .forEach((m) => {
      const group = relationshipGroup(m.relationship);
      const pool = group ? relationshipAvatarColors[group] : avatarColors;
      const key = group ?? "unknown";
      const i = used[key] ?? 0;
      used[key] = i + 1;
      map[m.memberId] = pool[i % pool.length];
    });
  return map;
}