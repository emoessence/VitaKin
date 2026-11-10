//src/app/(app)/_layout.tsx
import { useAuth } from "@/context/AuthContext";
import { AvatarColorProvider } from "@/context/AvatarColorContext";
import { MemberFilterProvider } from "@/context/MemberFilterContext";
import { useNotificationRouting } from "@/hooks/useNotificationRouting";
import { useStackOptions } from "@/hooks/useStackOptions";
import { registerForPush } from "@/services/pushService";
import { Stack } from "expo-router";
import { useEffect } from "react";

// Open on the tabs, not on whichever file in the group Expo Router lists first.
export const unstable_settings = { anchor: "(tabs)" };

/**
 * Stack for everything after login. The tabs hide this header (they own their UI);
 * every other screen (profile, family-members, member-form, ...) turns the header on
 * itself with <Stack.Screen options={{ headerShown: true, title }} />.
 */
export default function AppLayout() {
  const options = useStackOptions();
  const { user } = useAuth();
  useNotificationRouting();
  useEffect(() => {
    if (user) registerForPush(user.userId).catch(() => undefined);
  }, [user?.userId]);
  
  return (
    <MemberFilterProvider>
      <AvatarColorProvider>
        <Stack screenOptions={{ ...options, headerShown: false }}>
          <Stack.Screen name="(tabs)" options={{ title: "Home" }} />
        </Stack>
      </AvatarColorProvider>
  </MemberFilterProvider>
  );
}