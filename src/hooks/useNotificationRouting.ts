//src/hooks/useNotificationRouting.ts
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";

/**
 * Opens the right tab when a push notification is tapped (also when it launched the app).
 * Mount it inside the signed-in layout (src/app/(app)/_layout.tsx) so routes exist when it fires.
 */
export function useNotificationRouting() {
  const router = useRouter();

  useEffect(() => {
    const open = (response: Notifications.NotificationResponse) => {
      const type = response.notification.request.content.data?.type;
      router.push(type === "appointment" ? "/appointment" : "/medication");
    };

    const sub = Notifications.addNotificationResponseReceivedListener(open);
    Notifications.getLastNotificationResponseAsync().then((r) => r && open(r));
    return () => sub.remove();
  }, [router]);
}
