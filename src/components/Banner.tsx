//src/components/Banner.tsx
import { borderWidth, iconSize, radius, spacing } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { AppText } from "./AppText";

interface Props {
  tone: "error" | "success";
  message: string;
}

/** Icon + text + border, so the message never relies on colour alone. */
export function Banner({ tone, message }: Props) {
  const { colors } = useTheme();
  const accent = tone === "error" ? colors.error : colors.success;
  const background = tone === "error" ? colors.errorSoft : colors.successSoft;

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.box, { backgroundColor: background, borderColor: accent }]}
    >
      <Ionicons
        name={tone === "error" ? "alert-circle" : "checkmark-circle"}
        size={iconSize.md}
        color={accent}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <AppText style={styles.text}>{message}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: borderWidth.medium,
  },
  text: { flex: 1 },
});
