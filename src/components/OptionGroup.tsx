import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { AppText } from "./AppText";

export interface Option<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  /** Accessible name of the group; shown visibly unless showLabel is false. */
  label: string;
  showLabel?: boolean;
  options: Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
  error?: string;
}

/** Figma pill radio list. Selected = lavender fill + dark border + filled radio (not colour alone). */
export function OptionGroup<T extends string>({
  label,
  showLabel = true,
  options,
  value,
  onChange,
  error,
}: Props<T>) {
  const { colors } = useTheme();
  return (
    <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {showLabel && <AppText variant="label">{label}</AppText>}
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected, checked: selected }}
            style={[
              styles.row,
              {
                borderColor: selected ? colors.primary : colors.borderStrong,
                borderWidth: selected ? borderWidth.medium : borderWidth.thin,
                backgroundColor: selected ? colors.field : colors.background,
              },
            ]}
          >
            <Ionicons
              name={selected ? "radio-button-on" : "radio-button-off"}
              size={iconSize.md}
              color={colors.primary}
            />
            <AppText variant={selected ? "label" : "body"} style={styles.text}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
      {error && (
        <View style={styles.errorRow} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={iconSize.sm} color={colors.error} />
          <AppText variant="caption" color="error">
            {error}
          </AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  row: {
    minHeight: touchTarget.min + 4,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
  },
  text: { flex: 1 },
  errorRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
});
