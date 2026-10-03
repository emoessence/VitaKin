//useStackOptions.ts
import { useTheme } from "@/context/ThemeContext";
import type { Stack } from "expo-router";
import type { ComponentProps } from "react";

// Take the option type from Expo Router's own Stack so it always matches the installed version.
type StackScreenOptions = Exclude<
  NonNullable<ComponentProps<typeof Stack>["screenOptions"]>,
  (...args: never[]) => unknown
>;

/** Shared header + animation options for every Stack. */
export function useStackOptions() {
  const { colors, type, reducedMotion, highContrast } = useTheme();
  return {
    animation: reducedMotion ? "none" : "default",
    headerStyle: { backgroundColor: colors.background },
    headerTintColor: colors.primary,
    headerTitleStyle: { color: colors.textPrimary, fontSize: type.h3.fontSize, fontWeight: "600" },
    headerShadowVisible: highContrast,
    contentStyle: { backgroundColor: colors.background },
  } satisfies StackScreenOptions;
}