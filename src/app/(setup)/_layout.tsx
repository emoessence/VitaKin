//src/app/(setup)/_layout.tsx
import { useStackOptions } from "@/hooks/useStackOptions";
import { Stack } from "expo-router";

// Profile setup is a single route ("setup") that handles both steps itself.
export const unstable_settings = { anchor: "setup" };

export default function SetupLayout() {
  const options = useStackOptions();
  return <Stack screenOptions={{ ...options, headerShown: false }} />;
   {/*  <Stack.Screen name="setup" />
  </Stack>; */}
}

/* export default function SetupLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
} */