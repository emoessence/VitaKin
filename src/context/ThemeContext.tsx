import { ColorPalette, getColors, getTypography, TypographyVariant } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { createContext, ReactNode, useContext, useMemo } from "react";
import type { TextStyle } from "react-native";

interface ThemeValue {
  colors: ColorPalette;
  type: Record<TypographyVariant, TextStyle>;
  highContrast: boolean;
  reducedMotion: boolean;
}

const ThemeContext = createContext<ThemeValue | null>(null);

/** Reads User.accessibilityPreference so every screen follows the user's settings. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const pref = user?.accessibilityPreference;

  /* const value = useMemo<ThemeValue>(
    () => ({
      colors: getColors(!!pref?.highContrast),
      //type: getTypography(pref?.largeText ? "large" : "default"),
      type: getTypography(pref?.textSize ?? (pref?.largeText ? "large" : "default")),
      highContrast: !!pref?.highContrast,
      reducedMotion: !!pref?.reducedMotion,
    }),
    [pref?.highContrast, pref?.largeText, pref?.reducedMotion],
  ); */

  const value = useMemo<ThemeValue>(
    () => ({
      colors: getColors(!!pref?.highContrast),
      type: getTypography(pref?.textSize ?? "default"),
      highContrast: !!pref?.highContrast,
      reducedMotion: !!pref?.reducedMotion,
    }),
    [pref?.highContrast, pref?.textSize, pref?.textSize, pref?.reducedMotion],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}
