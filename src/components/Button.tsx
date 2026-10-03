import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { AppText } from "./AppText";

interface Props {
  label: string;
  onPress: () => void;
  /** primary = filled slate pill (Figma), secondary = outlined pill, text = underlined text button */
  variant?: "primary" | "secondary" | "text";
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
}

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  loading = false,
  disabled = false,
  accessibilityHint,
}: Props) {
  const { colors } = useTheme();
  const inactive = disabled || loading;
  const textColor = variant === "primary" ? "onPrimary" : "primary";

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={loading ? `${label}, please wait` : label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      hitSlop={touchTarget.hitSlop}
      style={({ pressed }) => [
        styles.base,
        variant === "primary" && {
          backgroundColor: pressed ? colors.primaryPressed : colors.primary,
        },
        variant === "secondary" && {
          backgroundColor: pressed ? colors.primarySoft : colors.background,
          borderWidth: borderWidth.medium,
          borderColor: colors.primary,
        },
        variant === "text" && { backgroundColor: pressed ? colors.primarySoft : "transparent" },
        inactive && { opacity: 0.55 },
      ]}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator color={colors[textColor]} />
        ) : icon ? (
          <Ionicons name={icon} size={iconSize.md} color={colors[textColor]} />
        ) : null}
        <AppText
          variant="button"
          color={textColor}
          style={variant === "text" ? styles.underline : undefined}
        >
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touchTarget.min + 4,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  content: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  underline: { textDecorationLine: "underline" },
});
