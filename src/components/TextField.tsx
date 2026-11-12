//src/components/TextField.tsx
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, TextInputProps, View } from "react-native";
import { AppText } from "./AppText";

interface Props extends Omit<TextInputProps, "style"> {
  /** Always set: it is the accessible name, and the visible label in the "labelled" variant. */
  label: string;
  /** pill = Figma auth style (lavender, icon, placeholder only). labelled = label above a white field (forms). */
  variant?: "pill" | "labelled";
  icon?: keyof typeof Ionicons.glyphMap;
  isPassword?: boolean;
  helper?: string;
  error?: string;
}

export function TextField({
  label,
  variant = "labelled",
  icon,
  isPassword,
  helper,
  error,
  onFocus,
  onBlur,
  ...rest
}: Props) {
  const { colors, type, maxFontScale } = useTheme();
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);
  const pill = variant === "pill";

  const borderColor = error ? colors.error : focused ? colors.primary : colors.fieldBorder;

  return (
    <View style={styles.field}>
      {!pill && <AppText variant="label">{label}</AppText>}
      <View
        style={[
          styles.wrapper,
          {
            borderColor,
            borderWidth: error || focused ? borderWidth.medium : borderWidth.thin,
            borderRadius: pill ? radius.pill : radius.md,
            backgroundColor: pill ? colors.field : colors.background,
          },
        ]}
      >
        {icon && (
          <Ionicons
            name={icon}
            size={iconSize.md}
            color={colors.textPrimary}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        )}
        <TextInput
          {...rest}
          style={[styles.input, { color: colors.textPrimary, fontSize: type.body.fontSize }]}
          placeholderTextColor={colors.placeholder}
          secureTextEntry={isPassword && hidden}
          maxFontSizeMultiplier={maxFontScale}
          accessibilityLabel={error ? `${label}. Error: ${error}` : label}
          accessibilityHint={helper}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
        />
        {isPassword && (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Show password" : "Hide password"}
            style={styles.toggle}
          >
            <Ionicons
              name={hidden ? "eye-off-outline" : "eye-outline"}
              size={iconSize.md}
              color={colors.textPrimary}
            />
          </Pressable>
        )}
      </View>
      {error ? (
        <View style={styles.messageRow} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={iconSize.sm} color={colors.error} />
          <AppText variant="caption" color="error" style={styles.messageText}>
            {error}
          </AppText>
        </View>
      ) : helper ? (
        <AppText variant="caption" color="textSecondary" style={pill ? styles.pillHelper : undefined}>
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  wrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.min + 4,
    paddingHorizontal: spacing.md,
  },
  input: { flex: 1, minHeight: touchTarget.min, paddingVertical: spacing.sm },
  toggle: {
    width: touchTarget.min,
    height: touchTarget.min,
    marginRight: -spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  pillHelper: { paddingHorizontal: spacing.md },
  messageRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingHorizontal: spacing.xs },
  messageText: { flex: 1 },
});
