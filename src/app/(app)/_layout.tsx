//src/app/(app)/_layout.tsx
import { useStackOptions } from "@/hooks/useStackOptions";
import { Stack } from "expo-router";

// Open on the tabs, not on whichever file in the group Expo Router lists first.
export const unstable_settings = { initialRouteName: "(tabs)" };

/**
 * Stack for everything after login. The tabs hide this header (they own their UI);
 * every other screen (profile, family-members, member-form, ...) turns the header on
 * itself with <Stack.Screen options={{ headerShown: true, title }} />.
 */
export default function AppLayout() {
  const options = useStackOptions();
  
  return (
    <Stack screenOptions={{ ...options, headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ title: "Home" }} />
    </Stack>
  );
}