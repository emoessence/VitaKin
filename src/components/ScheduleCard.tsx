//src/components/ScheduleCard.tsx
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";

interface Props {
  icon: keyof typeof Ionicons.glyphMap;
  /** First line, e.g. "2:00 PM" or "Missed · 1:00 PM". */
  title: string;
  /** Second line, e.g. "Dad — Cardiology checkup". */
  subtitle: string;
  /** alert = red tint for missed items. The title text also says "Missed", so colour is never the only cue. */
  tone?: "default" | "alert";
  onPress: () => void;
  accessibilityHint?: string;
}

/** Tappable summary card for medication doses and appointments (Home: Needs Attention, Today, Suggested). */
export function ScheduleCard({ icon, title, subtitle, tone = "default", onPress, accessibilityHint }: Props) {
  const { colors } = useTheme();
  const alert = tone === "alert";
  const accent = alert ? colors.error : colors.textPrimary;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: alert ? colors.errorSoft : pressed ? colors.primarySoft : colors.background,
          borderColor: alert ? colors.error : colors.borderStrong,
          borderWidth: alert ? borderWidth.medium : borderWidth.thin,
          opacity: alert && pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <Ionicons
            name={icon}
            size={iconSize.md}
            color={accent}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <AppText color={alert ? "error" : "textPrimary"} style={styles.title}>
            {title}
          </AppText>
        </View>
        <AppText style={styles.subtitle}>{subtitle}</AppText>
      </View>
      <Ionicons
        name="chevron-forward"
        size={iconSize.sm}
        color={accent}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: touchTarget.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  text: { flex: 1, gap: spacing.xs },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { flex: 1 },
  // Lines up under the title text, not under the icon.
  subtitle: { paddingLeft: iconSize.md + spacing.sm },
});
