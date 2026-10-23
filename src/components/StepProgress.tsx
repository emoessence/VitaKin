//src/components/StepProgress.tsx
import { radius, spacing } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { StyleSheet, View } from "react-native";
import { AppText } from "./AppText";

interface Props {
  current: number;
  total: number;
}

/** "Step 1 of 2" bar. The text label carries the meaning; the bar is decoration. */
export function StepProgress({ current, total }: Props) {
  const { colors } = useTheme();
  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${current} of ${total}`}
      accessibilityValue={{ min: 1, max: total, now: current }}
    >
      <View style={styles.bar}>
        {Array.from({ length: total }, (_, i) => (
          <View
            key={i}
            style={[styles.segment, { backgroundColor: i < current ? colors.primary : colors.border }]}
          />
        ))}
      </View>
      <AppText variant="caption" style={styles.text}>
        Step {current} of {total}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  bar: { flexDirection: "row", gap: spacing.xs },
  segment: { flex: 1, height: 4, borderRadius: radius.pill },
  text: { textAlign: "center" },
});
