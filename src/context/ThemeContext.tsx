//src/context/ThemeContext.tsx
import {
  ColorPalette,
  getColors,
  getTypography,
  maxFontScaleFor,
  resolveTextScale,
  TypographyVariant,
} from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import type { TextStyle } from "react-native";
import { AccessibilityInfo } from "react-native";

interface ThemeValue {
  colors: ColorPalette;
  type: Record<TypographyVariant, TextStyle>;
  /** In-app text scale, 1 to 2. */
  textScale: number;
  /** Pass to Text/TextInput as maxFontSizeMultiplier. Keeps total scaling at 200%. */
  maxFontScale: number;
  highContrast: boolean;
  /** True when the user turned it on in the app OR the phone's Reduce Motion setting is on. */
  reducedMotion: boolean;
  /** The phone's own Reduce Motion setting. */
  osReducedMotion: boolean;
  screenReader: boolean;
}

const ThemeContext = createContext<ThemeValue | null>(null);

/** Reads User.accessibilityPreference so every screen follows the user's settings. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const pref = user?.accessibilityPreference;

  // The phone's Reduce Motion setting always applies; the in-app switch can only add to it.
  const [osReducedMotion, setOsReducedMotion] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => active && setOsReducedMotion(on))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setOsReducedMotion);
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  const textScale = resolveTextScale(pref);

  const value = useMemo<ThemeValue>(
    () => ({
      colors: getColors(!!pref?.highContrast),
      type: getTypography(textScale),
      textScale,
      maxFontScale: maxFontScaleFor(textScale),
      highContrast: !!pref?.highContrast,
      reducedMotion: !!pref?.reducedMotion || osReducedMotion,
      osReducedMotion,
      screenReader: !!pref?.screenReaderOptimized,
    }),
    [pref?.highContrast, pref?.reducedMotion, pref?.screenReaderOptimized, textScale, osReducedMotion],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}
