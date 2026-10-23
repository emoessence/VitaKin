//src/components/Toast.tsx
import { borderWidth, iconSize, layout, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "./AppText";

export type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  description?: string;
  tone: ToastTone;
}

interface ToastApi {
  show: (message: string, tone?: ToastTone, description?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Long enough to read with a screen reader or large text; tap to dismiss sooner. */
const DURATION_MS = 6000;

/**
 * Mounted once at the root (inside ThemeProvider) so a toast survives
 * router.back(): "Member added" appears on the list the user returns to.
 * Icon + text + border carry the meaning, never colour alone.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const dismiss = useCallback(() => {
    clearTimer();
    setToast(null);
  }, []);

  const show = useCallback((message: string, tone: ToastTone = "success", description?: string) => {
    clearTimer();
    setToast({ id: Date.now(), message, description, tone });
    AccessibilityInfo.announceForAccessibility(description ? `${message}. ${description}` : message);
    timer.current = setTimeout(() => setToast(null), DURATION_MS);
  }, []);
  
  useEffect(() => {
    if (!toast) return;
    if (reducedMotion) {
      opacity.setValue(1);
      return;
    }
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [toast?.id, reducedMotion, opacity]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => clearTimer, []);

  const api = useMemo<ToastApi>(() => ({ show }), [show]);

  const accent = toast
    ? toast.tone === "error"
      ? colors.error
      : toast.tone === "success"
        ? colors.success
        : colors.primary
    : colors.primary;
  const background = toast
    ? toast.tone === "error"
      ? colors.errorSoft
      : toast.tone === "success"
        ? colors.successSoft
        : colors.primarySoft
    : colors.background;
  const icon =
    toast?.tone === "error"
      ? "alert-circle"
      : toast?.tone === "success"
        ? "checkmark-circle"
        : "information-circle";

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast && (
        <View
          pointerEvents="box-none"
          style={[styles.host, { top: insets.top + spacing.sm }]}
        >
          <Animated.View style={{ opacity }}>
            <Pressable
              onPress={dismiss}
              accessibilityRole="alert"
              //accessibilityLabel={toast.message}
              // Pressable accessibilityLabel
              accessibilityLabel={toast.description ? `${toast.message}. ${toast.description}` : toast.message}
              accessibilityHint="Double tap to dismiss"
              style={[styles.box, { backgroundColor: background, borderColor: accent }]}
            >
              <Ionicons
                name={icon}
                size={iconSize.md}
                color={accent}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
              {/* <AppText style={styles.text}>{toast.message}</AppText> */}
              <View style={styles.text}>
                <AppText variant={toast.description ? "label" : "body"} style={{ color: accent }}>
                  {toast.message}
                </AppText>
                {toast.description ? <AppText>{toast.description}</AppText> : null}
              </View>
              <Ionicons
                name="close"
                size={iconSize.sm}
                color={colors.textPrimary}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
            </Pressable>
          </Animated.View>
        </View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

const styles = StyleSheet.create({
  host: { position: "absolute", left: layout.screenPadding, right: layout.screenPadding },
  box: {
    minHeight: touchTarget.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: borderWidth.medium,
  },
  text: { flex: 1 },
});
