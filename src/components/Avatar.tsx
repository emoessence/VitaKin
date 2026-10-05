//src/components/Avatar.tsx
import { useTheme } from "@/context/ThemeContext";
import { Image, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";

interface Props {
  name: string;
  size?: number;
  /** Shown when set; otherwise initials are drawn. */
  photoUrl?: string;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/**
 * Decorative: the person's name is always rendered next to it, so screen
 * readers skip the avatar rather than reading the initials.
 */
export function Avatar({ name, size = 48, photoUrl }: Props) {
  const { colors } = useTheme();
  const box = { width: size, height: size, borderRadius: size / 2 };
  const fontSize = Math.round(size * 0.38);

  return (
    <View
      style={[styles.box, box, { backgroundColor: colors.primary }]}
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
