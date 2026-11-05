//src/app/(app)/notifications.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Screen } from "@/components/Screen";
import { borderWidth, iconSize, spacing, touchTarget } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { getAppointmentsForFamily, getAppointmentsForMember } from "@/services/appointmentService";
import { markNotificationsSeen } from "@/services/authService";
import { FamilyContext, getFamilyMembers } from "@/services/familyService";
import {
  getDoseLogs,
  getMedicationsForFamily,
  getMedicationsForMember,
} from "@/services/medicationService";
import type { FamilyMember } from "@/types/FamilyMember";
import type { MedicationDoseLog } from "@/types/Medication";
import { formatTimeOfDay } from "@/utils/date";
import { firstName } from "@/utils/family";
import { dosesScheduledToday, MISSED_GRACE_MS } from "@/utils/medication";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useRouter } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

/** How far back missed doses are listed, and how far ahead appointments are announced. */
const LOOKBACK_DAYS = 3;
const UPCOMING_WINDOW_MS = 48 * 60 * 60 * 1000;

interface NotificationItem {
  key: string;
  kind: "missed" | "appointment";
  text: string;
  /** "10 minutes ago" / "In 5 hours" */
  when: string;
  sortAt: number;
  unread: boolean;
}

const EMPTY: NotificationItem[] = [];

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

function timeAgo(date: Date, now: Date): string {
  const minutes = Math.max(Math.round((now.getTime() - date.getTime()) / 60_000), 0);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${plural(minutes, "minute")} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${plural(hours, "hour")} ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Yesterday" : `${plural(days, "day")} ago`;
}

function timeUntil(date: Date, now: Date): string {
  const minutes = Math.max(Math.round((date.getTime() - now.getTime()) / 60_000), 1);
  if (minutes < 60) return `In ${plural(minutes, "minute")}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `In ${plural(hours, "hour")}`;
  return `In ${plural(Math.floor(hours / 24), "day")}`;
}

function dayWord(date: Date, now: Date): string {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const diff = Math.floor((date.getTime() - start.getTime()) / 86_400_000);
  if (diff <= 0) return "today";
  if (diff === 1) return "tomorrow";
  return `on ${date.toLocaleDateString(undefined, { weekday: "long" })}`;
}

const possessive = (name: string) => (name.endsWith("s") ? `${name}'` : `${name}'s`);

/**
 * Builds the feed from data the app already stores: missed doses (last few days) and
 * appointments in the next 48 hours. Items newer than User.notificationsSeenAt are unread.
 * TODO: when the FCM dispatcher Cloud Function stores what it sends, read that instead.
 */
async function loadNotifications(ctx: FamilyContext | null, seenAt: number, includeOthersMissed: boolean) {
  if (!ctx) return EMPTY;
  const { family, access, ownMember } = ctx;
  const familyId = family.familyId;
  const isCaregiver = access.accessRole === "caregiver";
  const ownId = ownMember?.memberId;
  if (!isCaregiver && !ownId) return EMPTY;

  // Dependents may only read their own data (security rules), so they use the single-member queries.
  const [members, medications, appointments] = await Promise.all([
    isCaregiver ? getFamilyMembers(familyId) : Promise.resolve(ownMember ? [ownMember] : []),
    isCaregiver
      ? getMedicationsForFamily(familyId, "active")
      : getMedicationsForMember(familyId, ownId as string, "active"),
    isCaregiver
      ? getAppointmentsForFamily(familyId, "upcoming")
      : getAppointmentsForMember(familyId, ownId as string, "upcoming"),
  ]);

  const logsPerMedication = await Promise.all(
    medications.map((m) =>
      m.hasDoseHistory
        ? getDoseLogs(m.medicationId, m.familyId, m.memberId, 20)
        : Promise.resolve([] as MedicationDoseLog[])
    )
  );

  const now = new Date();
  const who = (memberId: string, members: FamilyMember[]) =>
    memberId === ownId ? "You" : firstName(members.find((m) => m.memberId === memberId)?.name ?? "Family member");

  const items: NotificationItem[] = [];

  medications.forEach((med, index) => {
    if (!includeOthersMissed && med.memberId !== ownId) return;

    const createdAt = med.createdAt.toMillis();
    for (let back = 0; back < LOOKBACK_DAYS; back++) {
      const day = new Date(now);
      day.setDate(day.getDate() - back);
      for (const time of dosesScheduledToday(med, day)) {
        if (now.getTime() - time.getTime() <= MISSED_GRACE_MS) continue; // not missed (yet)
        const log = logsPerMedication[index].find((l) => l.scheduledTime.toMillis() === time.getTime());
        if (log && log.status !== "missed") continue; // taken or skipped

        const missedAt = new Date(time.getTime() + MISSED_GRACE_MS);
        items.push({
          key: `missed-${med.medicationId}-${time.getTime()}`,
          kind: "missed",
          text: `${who(med.memberId, members)} missed ${med.name} ${med.dosage}`,
          when: timeAgo(missedAt, now),
          sortAt: missedAt.getTime(),
          unread: missedAt.getTime() > seenAt,
        });
      }
    }
  });

  appointments.forEach((a) => {
    const at = a.scheduledAt.toDate();
    if (at.getTime() <= now.getTime() || at.getTime() - now.getTime() > UPCOMING_WINDOW_MS) return;
    const name = who(a.memberId, members);
    const owner = name === "You" ? "Your" : possessive(name);
    items.push({
      key: `appointment-${a.appointmentId}`,
      kind: "appointment",
      text: `${owner} ${a.title} ${dayWord(at, now)}, ${formatTimeOfDay(at)}`,
      when: timeUntil(at, now),
      sortAt: at.getTime(),
      // It first appears when it enters the 48-hour window.
      unread: at.getTime() - UPCOMING_WINDOW_MS > seenAt,
    });
  });

  // Missed doses first (newest first), then appointments (soonest first).
  return items.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "missed" ? -1 : 1;
    return a.kind === "missed" ? b.sortAt - a.sortAt : a.sortAt - b.sortAt;
  });
}

interface CardProps {
  item: NotificationItem;
  onOpen: () => void;
}

/**
 * One notification. Local to this screen. Unread = tinted background + "New" label;
 * unread missed dose = red border and icon on top of that; read = muted text and a light border.
 * Meaning never relies on colour alone.
 */
function NotificationCard({ item, onOpen }: CardProps) {
  const { colors } = useTheme();
  const alert = item.kind === "missed" && item.unread;
  const textColor = item.unread ? "textPrimary" : "textSecondary";

  const cardStyle = alert
    ? { backgroundColor: colors.errorSoft, borderColor: colors.error, borderWidth: borderWidth.medium }
    : item.unread
      ? { backgroundColor: colors.unreadBackground }
      : { borderColor: colors.border };

  const spoken = `${item.unread ? "New. " : ""}${item.text}, ${item.when}`;

  return (
    <Card style={cardStyle}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={spoken}
        accessibilityHint={item.kind === "missed" ? "Opens Medication" : "Opens Appointments"}
        style={styles.body}
      >
        <Ionicons
          name={item.kind === "missed" ? "medkit-outline" : "calendar-outline"}
          size={iconSize.md}
          color={alert ? colors.error : item.unread ? colors.textPrimary : colors.textSecondary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <View style={styles.text}>
          <AppText color={textColor}>{item.text}</AppText>
          <View style={styles.meta}>
            <AppText variant="caption" color="textSecondary">
              {item.when}
            </AppText>
            {item.unread && (
              <View style={styles.tag}>
                <Ionicons
                  name="ellipse"
                  size={8}
                  color={alert ? colors.error : colors.primary}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
                <AppText variant="caption" style={styles.tagText}>
                  New
                </AppText>
              </View>
            )}
          </View>
        </View>
      </Pressable>
    </Card>
  );
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { user, familyContext, refreshUser } = useAuth();
  const familyId = familyContext?.family.familyId;
  const ownId = familyContext?.ownMember?.memberId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";
  const userId = user?.userId;

  // seenAt is read when the loader runs but is not a dependency: marking notifications
  // as seen below must not trigger another load.
  const { data, loading, error, reload } = useFocusLoad(
    () => loadNotifications(familyContext, user?.notificationsSeenAt?.toMillis() ?? 0, user?.familyMissedDoseAlerts !== false),
[   familyId, ownId, isCaregiver, user?.familyMissedDoseAlerts]
  );

  const items = data ?? EMPTY;
  const hasUnread = items.some((i) => i.unread);

  // Opening the screen counts as reading. The unread styling above was decided at load time.
  useEffect(() => {
    if (!hasUnread || !userId) return;
    markNotificationsSeen(userId)
      .then(refreshUser)
      .catch(() => undefined);
  }, [hasUnread, userId, data, refreshUser]);

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: "Notifications" }} />

      {loading ? (
        <ActivityIndicator accessibilityLabel="Loading notifications" />
      ) : error ? (
        <>
          <Banner tone="error" message={error} />
          <Button label="Try again" variant="secondary" onPress={reload} />
        </>
      ) : items.length === 0 ? (
        <AppText color="textSecondary">
          You are all caught up. Missed doses and upcoming appointments will show here.
        </AppText>
      ) : (
        items.map((item) => (
          <NotificationCard
            key={item.key}
            item={item}
            onOpen={() => router.push(item.kind === "missed" ? "/medication" : "/appointment")}
          />
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flexDirection: "row", gap: spacing.sm, minHeight: touchTarget.min, alignItems: "flex-start" },
  text: { flex: 1, gap: spacing.xs },
  meta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  tag: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  tagText: { fontWeight: "700" },
});
