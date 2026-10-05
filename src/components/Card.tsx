//src/components/Card.tsx
import { borderWidth, layout, radius } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { ReactNode } from "react";
import { StyleProp, View, ViewStyle } from "react-native";

interface Props {
  children: ReactNode;
  /** Set false when the card holds full-width ListRows. */
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Bordered container. Uses borderStrong (4.5:1 on white) rather than the
 * lighter `border` token so the edge of an interactive card meets WCAG 1.4.11.
 */
export function Card({ children, padded = true, style }: Props) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: colors.background,
          borderWidth: borderWidth.thin,
          borderColor: colors.borderStrong,
          borderRadius: radius.md,
          overflow: "hidden",
          padding: padded ? layout.cardPadding : 0,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
