//src/components/Select.tsx
import { borderWidth, iconSize, layout, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "./AppText";
import { Button } from "./Button";
import type { Option } from "./OptionGroup";

interface Props<T extends string> {
  /** Accessible name; shown above the field in the "labelled" variant and as the sheet title. */
  label: string;
  variant?: "pill" | "labelled";
  placeholder?: string;
  options: Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
  error?: string;
}

/** Dropdown: a field that opens a bottom sheet of radio options (works with VoiceOver / TalkBack). */
export function Select<T extends string>({
  label,
  variant = "labelled",
  placeholder = "Select",
  options,
  value,
  onChange,
  error,
}: Props<T>) {
  const { colors, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const pill = variant === "pill";
  const selectedLabel = options.find((o) => o.value === value)?.label;

  return (
    <View style={styles.field}>
      {!pill && <AppText variant="label">{label}</AppText>}
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${selectedLabel ?? "not selected"}${error ? `. Error: ${error}` : ""}`}
        accessibilityHint="Opens a list of choices"
        style={[
          styles.box,
          {
            borderColor: error ? colors.error : colors.fieldBorder,
            borderWidth: error ? borderWidth.medium : borderWidth.thin,
            borderRadius: pill ? radius.pill : radius.md,
            backgroundColor: pill ? colors.field : colors.background,
          },
        ]}
      >
        <AppText style={styles.value} color={selectedLabel ? "textPrimary" : "placeholder"}>
          {selectedLabel ?? placeholder}
        </AppText>
        <Ionicons
          name="chevron-down"
          size={iconSize.md}
          color={colors.textPrimary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      </Pressable>
      {error && (
        <View style={styles.errorRow} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={iconSize.sm} color={colors.error} />
          <AppText variant="caption" color="error" style={styles.errorText}>
            {error}
          </AppText>
        </View>
      )}

      <Modal
        visible={open}
        transparent
        animationType={reducedMotion ? "none" : "slide"}
        onRequestClose={() => setOpen(false)}
      >
        <View style={[styles.scrim, { backgroundColor: colors.overlay }]}>
          <View
            accessibilityViewIsModal
            style={[
              styles.sheet,
              {
                backgroundColor: colors.background,
                paddingBottom: insets.bottom + layout.screenPadding,
              },
            ]}
          >
            <AppText variant="h3" header>
              {label}
            </AppText>
            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
              accessibilityRole="radiogroup"
            >
              {options.map((option) => {
                const selected = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    onPress={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected, checked: selected }}
                    style={[
                      styles.option,
                      {
                        borderColor: selected ? colors.primary : colors.borderStrong,
                        borderWidth: selected ? borderWidth.medium : borderWidth.thin,
                        backgroundColor: selected ? colors.field : colors.background,
                      },
                    ]}
                  >
                    <AppText variant={selected ? "label" : "body"} style={styles.value}>
                      {option.label}
                    </AppText>
                    {selected && (
                      <Ionicons name="checkmark" size={iconSize.md} color={colors.primary} />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
            <Button label="Cancel" variant="secondary" onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  box: {
    minHeight: touchTarget.min + 4,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  value: { flex: 1 },
  errorRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  errorText: { flex: 1 },
  scrim: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    padding: layout.screenPadding,
    gap: spacing.md,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    maxHeight: "80%",
  },
  list: { flexGrow: 0 },
  listContent: { gap: spacing.sm },
  option: {
    minHeight: touchTarget.min + 4,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
  },
});
