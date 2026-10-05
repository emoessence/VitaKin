//src/components/OptionGroup.tsx
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";

export interface Option<T extends string> {
  value: T;
  label: string;
  /** Smaller supporting line under the label (Figma account-type cards). */
  description?: string;
  /** Visible, announced as unavailable, and not pressable. */
  disabled?: boolean;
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
        const disabled = !!option.disabled;
        const hasDescription = !!option.description;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityLabel={
              hasDescription ? `${option.label}. ${option.description}` : option.label
            }
            accessibilityState={{ selected, checked: selected, disabled }}
            style={[
              styles.row,
              hasDescription ? styles.rowCard : styles.rowPill,
              {
                borderColor: selected ? colors.primary : colors.borderStrong,
                borderWidth: selected ? borderWidth.medium : borderWidth.thin,
                backgroundColor: selected ? colors.field : colors.background,
              },
              disabled && styles.disabled,
            ]}
          >
            <Ionicons
              name={selected ? "radio-button-on" : "radio-button-off"}
              size={iconSize.md}
              color={colors.primary}
            />
            <View style={styles.text}>
              <AppText variant={selected ? "label" : "body"}>{option.label}</AppText>
              {hasDescription && (
                <AppText variant="caption" color={selected ? "textPrimary" : "textSecondary"}>
                  {option.description}
                </AppText>
              )}
            </View>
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
  },
  rowPill: { borderRadius: radius.pill },
  // Rows with a description are taller, so a full pill radius would clip the text.
  rowCard: { borderRadius: radius.md, paddingVertical: spacing.sm },
  disabled: { opacity: 0.6 },
  text: { flex: 1 },
  errorRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
});
