//src/components/ToggleRow.tsx
import { borderWidth, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { AppText } from "./AppText";

interface Props {
  label: string;
  description?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  /** Visible, announced as unavailable, and not pressable. */
  disabled?: boolean;
  topDivider?: boolean;
}

/** The whole row is the switch, so the touch target is the full width, not just the thumb. */
export function ToggleRow({ label, description, value, onChange, disabled = false, topDivider }: Props) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => onChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled }}
      style={[
        styles.row,
        topDivider && { borderTopWidth: borderWidth.thin, borderTopColor: colors.border },
        disabled && styles.disabled,
      ]}
    >
      <View style={styles.text}>
        <AppText>{label}</AppText>
        {description ? (
          <AppText variant="caption" color="textSecondary">
            {description}
          </AppText>
        ) : null}
      </View>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Switch
          value={value}
          disabled={disabled}
          trackColor={{ false: colors.borderStrong, true: colors.primary }}
          ios_backgroundColor={colors.borderStrong}
          thumbColor={colors.background}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: touchTarget.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  text: { flex: 1 },
  disabled: { opacity: 0.55 },
});
