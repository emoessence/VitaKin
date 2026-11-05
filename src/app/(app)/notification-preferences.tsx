//src/app/(app)/notification-preferences.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Card } from "@/components/Card";
import { Screen } from "@/components/Screen";
import { ToggleRow } from "@/components/ToggleRow";
import { useToast } from "@/components/Toast";
import { spacing } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { updateNotificationPreferences, type NotificationPreferenceChanges } from "@/services/authService";
import { registerForPush } from "@/services/pushService";
import { Stack } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

/**
 * FR16. Two settings, both saved straight away:
 *  - notificationPreference: master switch for every push notification (default on)
 *  - familyMissedDoseAlerts: caregivers only; missed-dose alerts about OTHER family members (default on).
 *    Your own missed doses are always sent while the master switch is on.
 * The Cloud Functions read both fields (see FamilyLookup.missedDoseRecipients and push.ts).
 */
export default function NotificationPreferencesScreen() {
  const toast = useToast();
  const { user, familyContext, refreshUser } = useAuth();
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  // Changes show immediately; they are dropped again if saving fails.
  const [pending, setPending] = useState<NotificationPreferenceChanges>({});
  const pushOn = pending.notificationPreference ?? user?.notificationPreference !== false;
  const familyAlertsOn = pending.familyMissedDoseAlerts ?? user?.familyMissedDoseAlerts !== false;

  async function change(changes: NotificationPreferenceChanges) {
    if (!user) return;
    setPending((p) => ({ ...p, ...changes }));
    try {
      await updateNotificationPreferences(user.userId, changes);
      await refreshUser();
      // Turning notifications back on: make sure this phone still has a saved push token.
      if (changes.notificationPreference) registerForPush(user.userId).catch(() => undefined);
    } catch {
      toast.show("We could not save this setting. Please try again.", "error");
    } finally {
      setPending((p) => {
        const next = { ...p };
        (Object.keys(changes) as (keyof NotificationPreferenceChanges)[]).forEach((k) => delete next[k]);
        return next;
      });
    }
  }

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: "Notification preferences" }} />

      {!user ? (
        <Banner tone="error" message="Your settings could not be loaded." />
      ) : (
        <>
          <View style={styles.section}>
            <AppText variant="label" header>
              Notifications
            </AppText>
            <Card padded={false}>
              <ToggleRow
                label="Push notifications"
                description="Medication and appointment reminders, and missed-dose alerts."
                value={pushOn}
                onChange={(notificationPreference) => change({ notificationPreference })}
              />
            </Card>
          </View>

          {isCaregiver && (
            <View style={styles.section}>
              <AppText variant="label" header>
                Family alerts
              </AppText>
              <Card padded={false}>
                <ToggleRow
                  label="Missed doses of other family members"
                  description={
                    pushOn
                      ? "Get an alert when someone else in your family misses a dose. You always get alerts for your own."
                      : "Turn on push notifications first."
                  }
                  value={familyAlertsOn}
                  disabled={!pushOn}
                  onChange={(familyMissedDoseAlerts) => change({ familyMissedDoseAlerts })}
                />
              </Card>
            </View>
          )}

          <AppText variant="caption" color="textSecondary">
            These settings only apply to your account. Missed doses still appear on the Home screen, and you can
            turn notifications back on at any time. Your phone's own notification settings must also allow
            VitaKin.
          </AppText>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
});
