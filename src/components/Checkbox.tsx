//src/components/Checkbox.tsx
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { ReactNode } from "react";
import { AccessibilityActionEvent, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";

interface Props {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Full sentence read by VoiceOver / TalkBack. */
  label: string;
  /** Visible content; may contain nested <Text onPress> links. */
  children: ReactNode;
  error?: string;
  /** Screen-reader alternatives to links nested inside the label. */
  actions?: { name: string; label: string }[];
  onAction?: (name: string) => void;
}

export function Checkbox({ checked, onChange, label, children, error, actions, onAction }: Props) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => onChange(!checked)}
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked }}
        accessibilityActions={actions}
        onAccessibilityAction={(e: AccessibilityActionEvent) => onAction?.(e.nativeEvent.actionName)}
        style={styles.row}
      >
        <View
          style={[
            styles.box,
            {
              borderColor: error ? colors.error : colors.primary,
              backgroundColor: checked ? colors.primary : colors.background,
            },
          ]}
        >
          {checked && <Ionicons name="checkmark" size={iconSize.sm} color={colors.onPrimary} />}
        </View>
        <View style={styles.text}>{children}</View>
      </Pressable>
      {error && (
        <View style={styles.errorRow} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={iconSize.sm} color={colors.error} />
          <AppText variant="caption" color="error" style={styles.errorText}>
            {error}
          </AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: touchTarget.min },
  box: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    borderWidth: borderWidth.medium,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1 },
  errorRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  errorText: { flex: 1 },
});
