//src/components/ConfirmDialog.tsx
import { iconSize, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Button } from "./Button";

interface Props {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** Red confirm button with a warning icon (icon + text + colour, never colour alone). */
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: Props) {
  const { colors, reducedMotion } = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? "none" : "fade"}
      onRequestClose={loading ? undefined : onCancel}
    >
      <View style={[styles.scrim, { backgroundColor: colors.overlay }]}>
        <View
          accessibilityViewIsModal
          style={[styles.dialog, { backgroundColor: colors.background }]}
        >
          <AppText variant="h3" header>
            {title}
          </AppText>
          <AppText color="textSecondary">{message}</AppText>

          {destructive ? (
            <Pressable
              onPress={onConfirm}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={loading ? `${confirmLabel}, please wait` : confirmLabel}
              accessibilityState={{ disabled: loading, busy: loading }}
              style={({ pressed }) => [
                styles.destructive,
                { backgroundColor: colors.error, opacity: loading ? 0.55 : pressed ? 0.85 : 1 },
              ]}
            >
              {loading ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Ionicons name="warning-outline" size={iconSize.md} color={colors.onPrimary} />
              )}
              <AppText variant="button" color="onPrimary">
                {confirmLabel}
              </AppText>
            </Pressable>
          ) : (
            <Button label={confirmLabel} onPress={onConfirm} loading={loading} />
          )}
          <Button label={cancelLabel} variant="secondary" onPress={onCancel} disabled={loading} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: "center", padding: spacing.lg },
  dialog: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  destructive: {
    minHeight: touchTarget.min + 4,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
});
