//src/components/DateField.tsx
import { borderWidth, iconSize, layout, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { formatDate, formatTimeOfDay } from "@/utils/date";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Button } from "./Button";

interface Props {
  /** Accessible name; shown above the field in the "labelled" variant. */
  label: string;
  variant?: "pill" | "labelled";
  /** "date" (default) or "time". Time fields show a clock and a time picker. */
  mode?: "date" | "time";
  /** Date mode only. By default dates after today are blocked (right for date of birth). */
  allowFuture?: boolean;
  placeholder?: string;
  value: Date | null;
  onChange: (date: Date) => void;
  error?: string;
}

const DEFAULT_PICKER_DATE = new Date(1990, 0, 1);
const MIN_DATE = new Date(1900, 0, 1);

export function DateField({
  label,
  variant = "labelled",
  mode = "date",
  allowFuture = false,
  placeholder,
  value,
  onChange,
  error,
}: Props) {
  const { colors, reducedMotion } = useTheme();
  const [open, setOpen] = useState(false);
  const pill = variant === "pill";
  const isTime = mode === "time";
  const hint = placeholder ?? (isTime ? "Select time" : "Select date");
  const fallback = isTime ? new Date(2000, 0, 1, 8, 0) : allowFuture ? new Date() : DEFAULT_PICKER_DATE;
  const [draft, setDraft] = useState<Date>(value ?? fallback);
  const bounds = isTime
    ? {}
    : { minimumDate: MIN_DATE, maximumDate: allowFuture ? undefined : new Date() };
  const shown = value ? (isTime ? formatTimeOfDay(value) : formatDate(value)) : null;

  const openPicker = () => {
    setDraft(value ?? fallback);
    setOpen(true);
  };

  return (
    <View style={styles.field}>
      {!pill && <AppText variant="label">{label}</AppText>}
      <Pressable
        onPress={openPicker}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${shown ?? "not set"}${error ? `. Error: ${error}` : ""}`}
        accessibilityHint={isTime ? "Opens the time picker" : "Opens the date picker"}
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
        <Ionicons
          name={isTime ? "time-outline" : "calendar-outline"}
          size={iconSize.md}
          color={colors.textPrimary}
        />
        <AppText color={shown ? "textPrimary" : "placeholder"}>{shown ?? hint}</AppText>
      </Pressable>
      {error && (
        <View style={styles.errorRow} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={iconSize.sm} color={colors.error} />
          <AppText variant="caption" color="error">
            {error}
          </AppText>
        </View>
      )}

      {Platform.OS === "android" && open && (
        <DateTimePicker
          value={draft}
          mode={mode}
          {...bounds}
          onChange={(event, date) => {
            setOpen(false);
            if (event.type === "set" && date) onChange(date);
          }}
        />
      )}

      {Platform.OS === "ios" && (
        <Modal
          visible={open}
          transparent
          animationType={reducedMotion ? "none" : "slide"}
          onRequestClose={() => setOpen(false)}
        >
          <View style={[styles.scrim, { backgroundColor: colors.overlay }]}>
            <View style={[styles.sheet, { backgroundColor: colors.background }]}>
              <AppText variant="h3" header>
                {label}
              </AppText>
              <DateTimePicker
                value={draft}
                mode={mode}
                display="spinner"
                {...bounds}
                onChange={(_, date) => date && setDraft(date)}
                themeVariant="light"
              />
              <Button
                label="Done"
                onPress={() => {
                  onChange(draft);
                  setOpen(false);
                }}
              />
              <Button label="Cancel" variant="secondary" onPress={() => setOpen(false)} />
            </View>
          </View>
        </Modal>
      )}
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
  errorRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  scrim: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    padding: layout.screenPadding,
    gap: spacing.md,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
});
