//src/app/(auth)/_layout.tsx
import { useStackOptions } from "@/hooks/useStackOptions";
import { Stack } from "expo-router";

// Without this, Expo Router opens whichever file in the group it lists first (here, Terms of Service).
export const unstable_settings = { initialRouteName: "login" };

export default function AuthLayout() {
  const options = useStackOptions();
  return <Stack screenOptions={{ ...options, headerShown: false }} />;
}

/* export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
} */