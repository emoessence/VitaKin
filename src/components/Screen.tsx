//src/components/Screen.tsx
import { iconSize, layout, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Edge, SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "./AppText";

interface Props {
  title?: string;
  description?: string;
  /** center = small centred title (Login / Sign Up). left = large heading (all other screens). */
  titleAlign?: "left" | "center";
  /** Always reserves the back-button row, so the title sits at the same height with or without a back button. */
  fixedTop?: boolean;
  /** Shows the back chevron when provided. */
  onBack?: () => void;
  /** Pinned below the scroll area, e.g. step progress. */
  footer?: ReactNode;
  /** Pass ["bottom","left","right"] when a native header already handles the top inset. */
  edges?: Edge[];
  children: ReactNode;
}

export function Screen({ title, description, titleAlign = "left", fixedTop, onBack, footer, edges, children }: Props) {
  const { colors } = useTheme();
  const centered = titleAlign === "center";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={edges}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              style={styles.back}
            >
              <Ionicons name="chevron-back" size={iconSize.lg} color={colors.textPrimary} />
            </Pressable>
          ) : fixedTop ? (
            <View style={styles.back} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          ) : null}
          
          {title && (
            <AppText variant={centered ? "h3" : "h2"} header style={centered ? styles.centerTitle : undefined}>
              {title}
            </AppText>
          )}
          {description && <AppText color="textSecondary">{description}</AppText>}
          <View style={[styles.body, centered && styles.bodyCentered]}>{children}</View>
          
        </ScrollView>
        {footer && <View style={styles.footer}>{footer}</View>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: layout.screenPadding, gap: spacing.sm },
  back: {
    width: touchTarget.min,
    height: touchTarget.min,
    marginLeft: -spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  centerTitle: { textAlign: "center", marginTop: spacing.md },
  body: { gap: spacing.md, marginTop: spacing.sm },
  bodyCentered: { marginTop: spacing.xxl },
  middle: { flex: 1, justifyContent: "center", gap: spacing.sm },
  footer: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.md, paddingTop: spacing.sm },
});
