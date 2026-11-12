//src/components/AppText.tsx
import { ColorPalette, TypographyVariant } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Text, TextProps } from "react-native";

interface Props extends TextProps {
  variant?: TypographyVariant;
  color?: keyof ColorPalette;
  /** Marks the text as a screen/section heading for VoiceOver / TalkBack. */
  header?: boolean;
}

export function AppText({ variant = "body", color = "textPrimary", header, style, ...rest }: Props) {
  const { colors, type, maxFontScale } = useTheme();
  return (
    <Text
      accessibilityRole={header ? "header" : undefined}
      maxFontSizeMultiplier={maxFontScale}
      style={[type[variant], { color: colors[color] }, style]}
      {...rest}
    />
  );
}
