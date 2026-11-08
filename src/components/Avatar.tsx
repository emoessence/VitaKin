//src/components/Avatar.tsx
import { avatarColors, relationshipShades } from "@/constants/colors";
import { useAvatarColors } from "@/context/AvatarColorContext";
import { useTheme } from "@/context/ThemeContext";
import { Image, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";

interface Props {
  name: string;
  size?: number;
  /** Shown when set; otherwise initials are drawn. */
  photoUrl?: string;
  id?: string;
  /** Colours the avatar by relationship group (parents share a tone, and so on). */
  relationship?: string;
}

function initialsOf(name: string): string {
  // Ignore labels like "(you)" so "Anna (you)" gives "A", not "A(".
  const parts = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

//avatar color
function colorFor(id: string, relationship?: string): string {
  const pool = relationshipShades(relationship) ?? avatarColors;
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return pool[h % pool.length];
}

/**
 * Decorative: the person's name is always rendered next to it, so screen
 * readers skip the avatar rather than reading the initials.
 */
export function Avatar({ name, size = 48, photoUrl, id, relationship }: Props) {
  const { colors, highContrast } = useTheme();
  const box = { width: size, height: size, borderRadius: size / 2 };
  const fontSize = Math.round(size * 0.38);
  // High contrast keeps the single theme colour; otherwise vary by member.
  //const background = id && !highContrast ? colorFor(id, relationship) : colors.primary;
  const { colors: assigned } = useAvatarColors();
  const background = highContrast
    ? colors.primary
    : ((id && assigned[id]) || (id ? colorFor(id, relationship) : colors.primary));

  return (
    <View
      //style={[styles.box, box, { backgroundColor: colors.primary }]}
      style={[styles.box, box, { backgroundColor: background }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {photoUrl ? (
        <Image source={{ uri: photoUrl }} style={box} />
      ) : (
        <AppText
          color="onPrimary"
          allowFontScaling={false}
          style={{ fontSize, lineHeight: Math.round(fontSize * 1.25), fontWeight: "600" }}
        >
          {initialsOf(name)}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
});
