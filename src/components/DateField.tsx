import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { borderWidth, iconSize, layout, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { formatDate } from "@/utils/date";
import { AppText } from "./AppText";
import { Button } from "./Button";

interface Props {
  /** Accessible name; shown above the field in the "labelled" variant. */
  label: string;
  variant?: "pill" | "labelled";
  placeholder?: string;
  value: Date | null;
  onChange: (date: Date) => void;
  error?: string;
}

const DEFAULT_PICKER_DATE = new Date(1980, 0, 1);
const MIN_DATE = new Date(1900, 0, 1);

export function DateField({ label, variant = "labelled", placeholder = "Select date", value, onChange, error }: Props) {
  const { colors, reducedMotion } = useTheme();
  const [open, setOpen] = useState(false);
  const pill = variant === "pill";
  const [draft, setDraft] = useState<Date>(value ?? DEFAULT_PICKER_DATE);

  const openPicker = () => {
    setDraft(value ?? DEFAULT_PICKER_DATE);
    setOpen(true);
  };

  return (
    <View style={styles.field}>
      {!pill && <AppText variant="label">{label}</AppText>}
      <Pressable
        onPress={openPicker}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value ? formatDate(value) : "not set"}${error ? `. Error: ${error}` : ""}`}
        accessibilityHint="Opens the date picker"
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
        <Ionicons name="calendar-outline" size={iconSize.md} color={colors.textPrimary} />
        <AppText color={value ? "textPrimary" : "placeholder"}>
          {value ? formatDate(value) : placeholder}
        </AppText>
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
          mode="date"
          maximumDate={new Date()}
          minimumDate={MIN_DATE}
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
                mode="date"
                display="spinner"
                maximumDate={new Date()}
                minimumDate={MIN_DATE}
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
