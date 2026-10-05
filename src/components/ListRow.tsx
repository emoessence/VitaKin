//src/components/ListRow.tsx
import { borderWidth, iconSize, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";

interface Props {
  label: string;
  subtitle?: string;
  /** Usually an Avatar. */
  leading?: ReactNode;
  trailing?: ReactNode;
  /** When set the row is a button and shows a chevron (unless chevron={false}). */
  onPress?: () => void;
  chevron?: boolean;
  /** Draws a divider above the row, for stacking rows inside one Card. */
  topDivider?: boolean;
  accessibilityHint?: string;
}

export function ListRow({
  label,
  subtitle,
  leading,
  trailing,
  onPress,
  chevron,
  topDivider,
  accessibilityHint,
}: Props) {
  const { colors } = useTheme();
  const showChevron = chevron ?? !!onPress;
  const spoken = subtitle ? `${label}, ${subtitle}` : label;
  const divider = topDivider
    ? { borderTopWidth: borderWidth.thin, borderTopColor: colors.border }
    : null;

  const content = (
    <>
      {leading}
      <View style={styles.text}>
        <AppText>{label}</AppText>
        {subtitle ? (
          <AppText variant="caption" color="textSecondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing}
      {showChevron && (
        <Ionicons
          name="chevron-forward"
          size={iconSize.sm}
          color={colors.textPrimary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      )}
    </>
  );

  if (!onPress) {
    return (
      <View accessible accessibilityLabel={spoken} style={[styles.row, divider]}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.row,
        divider,
        pressed && { backgroundColor: colors.primarySoft },
      ]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: touchTarget.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  text: { flex: 1 },
});
