//src/components/SplashScreen.tsx
import { spacing } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";

/** Starting screen (Figma): slate background, wordmark and tagline. Shown while the session loads. */
export function SplashScreen() {
  const { colors, type } = useTheme();
  // TextStyle fields are optional, so give the arithmetic safe fallbacks.
  const { fontSize = 32, lineHeight = 40 } = type.display;
  return (
    <View style={[styles.root, { backgroundColor: colors.primary }]}>
      <StatusBar style="light" />
      <View style={styles.center} accessible accessibilityLabel="VitaKin, Family Health Management System">
        <AppText
          variant="display"
          color="onPrimary"
          style={{ fontSize: fontSize + 12, lineHeight: lineHeight + 14 }}
        >
          VitaKin
        </AppText>
        <AppText color="onPrimary" style={styles.tagline}>
          Family Health Management System
        </AppText>
      </View>
      <ActivityIndicator color={colors.onPrimary} style={styles.spinner} accessibilityLabel="Loading" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg },
  center: { alignItems: "center", gap: spacing.xs },
  tagline: { textAlign: "center" },
  spinner: { position: "absolute", bottom: spacing.xxl },
});
