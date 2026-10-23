//src/components/InlineLink.tsx
import { spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Pressable, StyleSheet } from "react-native";
import { AppText } from "./AppText";

interface Props {
  /** Plain text before the link, e.g. "Don't have an account?" */
  prefix?: string;
  linkLabel: string;
  onPress: () => void;
  align?: "center" | "right";
}

/** Text link with a 48dp touch target. Underlined so it is not distinguished by colour alone. */
export function InlineLink({ prefix, linkLabel, onPress, align = "center" }: Props) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={prefix ? `${prefix} ${linkLabel}` : linkLabel}
      style={[styles.row, { justifyContent: align === "right" ? "flex-end" : "center" }]}
    >
      <AppText variant={prefix ? "body" : "caption"} style={{ textAlign: align }}>
        {prefix ? `${prefix} ` : ""}
        <AppText
          variant={prefix ? "body" : "caption"}
          style={{ color: colors.link, textDecorationLine: "underline", fontWeight: "600" }}
        >
          {linkLabel}
        </AppText>
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: touchTarget.min, alignItems: "center", paddingHorizontal: spacing.xs },
});
