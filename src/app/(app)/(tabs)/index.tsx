//src/app/(app)/(tabs)/index.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { MemberSelector } from "@/components/MemberSelector";
import { ScheduleCard } from "@/components/ScheduleCard";
import { Screen } from "@/components/Screen";
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { getTodaysAppointments } from "@/services/appointmentService";
import { FamilyContext, getFamilyMembers } from "@/services/familyService";
import { getDoseLogs, getMedicationsForFamily, getMedicationsForMember } from "@/services/medicationService";
import type { FamilyMember } from "@/types/FamilyMember";
import type { MedicationDoseLog } from "@/types/Medication";
import { firstName } from "@/utils/family";
import { dosesScheduledToday } from "@/utils/medication";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

/**
 * A dose with no "taken" / "skipped" log becomes "missed" this long after its scheduled time.
 * Keep in step with the Cloud Function that sends missed-dose alerts (FR8).
 */
const MISSED_GRACE_MS = 30 * 60 * 1000;

interface HomeItem {
  key: string;
  kind: "dose" | "appointment";
  memberId: string;
  time: Date;
  /** "Amlodipine 5mg" or the appointment title. */
  text: string;
}

interface Suggestion {
  key: string;
  memberId: string;
  /** e.g. "This week" */
  when: string;
  /** e.g. "Flu vaccination" */
  text: string;
}

interface HomeData {
  members: FamilyMember[];
  attention: HomeItem[];
  today: HomeItem[];
}

interface QuickActionProps {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}

const EMPTY: HomeData = { members: [], attention: [], today: [] };

/**
 * TODO (FR10): fill from the AI Assistance Module once it exists (Cloud Function).
 * Until then the Suggested section stays hidden.
 */
const suggestions: Suggestion[] = [];

function formatTime(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** Dose times for today, honouring the medication's weekdays, start date and end date. */
/*function dosesScheduledToday(med: Medication, now: Date): Date[] {
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  if (med.endDate && med.endDate.toDate().getTime() < dayStart.getTime()) return [];

  const days = med.schedule.daysOfWeek;
  if (days && days.length > 0 && !days.includes(now.getDay())) return [];

  const startsAt = med.startDate.toDate().getTime();
  return med.schedule.times
    .map((time) => {
      const [hours, minutes] = time.split(":").map(Number);
      const date = new Date(now);
      date.setHours(hours, minutes, 0, 0);
      return date;
    })
    .filter((date) => date.getTime() >= startsAt);
} */

function QuickAction({ label, icon, onPress }: QuickActionProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={touchTarget.hitSlop}
      style={({ pressed }) => [
        styles.action,
        {
          borderColor: colors.primary,
          backgroundColor: pressed ? colors.primarySoft : colors.background,
        },
      ]}
    >
      <Ionicons
        name={icon}
        size={iconSize.md}
        color={colors.primary}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <AppText variant="button" color="primary" style={styles.actionLabel}>
        {label}
      </AppText>
    </Pressable>
  );
}

async function loadHome(ctx: FamilyContext | null): Promise<HomeData> {
  //console.log("home ctx:", ctx?.family?.familyId, ctx?.access?.accessRole, ctx?.ownMember?.memberId);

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
    getTodaysAppointments(familyId, isCaregiver ? undefined : ownId),
  ]);

  // Medications with no dose history cannot have logs, so skip their query.
  const logsPerMedication = await Promise.all(
    medications.map((m) =>
      m.hasDoseHistory
        ? getDoseLogs(m.medicationId, m.familyId, m.memberId, 20)
        : Promise.resolve([] as MedicationDoseLog[])
    )
  );

  const now = new Date();
  const attention: HomeItem[] = [];
  const today: HomeItem[] = [];

  medications.forEach((med, index) => {
    for (const time of dosesScheduledToday(med, now)) {
      const log = logsPerMedication[index].find((l) => l.scheduledTime.toMillis() === time.getTime());
      if (log && log.status !== "missed") continue; // taken or skipped: nothing to show

      const item: HomeItem = {
        key: `dose-${med.medicationId}-${time.getTime()}`,
        kind: "dose",
        memberId: med.memberId,
        time,
        text: `${med.name} ${med.dosage}`,
      };
      const missed = log?.status === "missed" || now.getTime() - time.getTime() > MISSED_GRACE_MS;
      (missed ? attention : today).push(item);
    }
  });

  appointments.forEach((a) =>
    today.push({
      key: `appointment-${a.appointmentId}`,
      kind: "appointment",
      memberId: a.memberId,
      time: a.scheduledAt.toDate(),
      text: a.title,
    })
  );

  const byTime = (a: HomeItem, b: HomeItem) => a.time.getTime() - b.time.getTime();
  attention.sort(byTime);
  today.sort(byTime);

  // Own profile last, like the Figma strip (Mum, Dad, Sister, Me).
  const sortedMembers = [...members].sort((a, b) => {
    if (a.memberId === ownId) return 1;
    if (b.memberId === ownId) return -1;
    return a.name.localeCompare(b.name);
  });

  return { members: sortedMembers, attention, today };
}

export default function HomeScreen() {
  const router = useRouter();
  //const toast = useToast();
  const { colors } = useTheme();
  const { familyContext } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const familyId = familyContext?.family.familyId;
  const ownId = familyContext?.ownMember?.memberId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  const { data, loading, error, reload } = useFocusLoad(() => loadHome(familyContext), [
    familyId,
    ownId,
    isCaregiver,
  ]);

  const home = data ?? EMPTY;
  const visible = <T extends { memberId: string }>(items: T[]) =>
    selectedId ? items.filter((i) => i.memberId === selectedId) : items;

  const attention = visible(home.attention);
  const today = visible(home.today);
  const shownSuggestions = visible(suggestions);

  const selectedMember = home.members.find((m) => m.memberId === selectedId);

  /** Caregivers see whose item it is; dependents only ever see their own, so no label. */
  function withWho(memberId: string, text: string): string {
    if (!isCaregiver) return text;
    const who = memberId === ownId ? "You" : firstName(home.members.find((m) => m.memberId === memberId)?.name ?? "Family member");
    return `${who} — ${text}`;
  }

  //const comingSoon = () => toast.show("This is coming soon.", "info");
  // Caregivers: with one person selected the add forms open with "For" pre-filled.
  // Dependents: the forms always use their own profile.
  const addParams = isCaregiver && selectedId ? { memberId: selectedId } : {};

  return (
    <Screen edges={["left", "right"]}>
      {isCaregiver && home.members.length > 0 && (
        <View style={styles.people}>
          <View style={styles.peopleStrip}>
            <MemberSelector
              members={home.members}
              selectedId={selectedId}
              onSelect={(id) => setSelectedId(id === selectedId ? null : id)}
              ownMemberId={ownId}
            />
          </View>
          <Pressable
            onPress={() => router.push("/member-form")}
            accessibilityRole="button"
            accessibilityLabel="Add family member"
            style={styles.addTile}
          >
            <View style={[styles.addCircle, { borderColor: colors.primary }]}>
              <Ionicons
                name="add"
                size={iconSize.lg}
                color={colors.primary}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
            </View>
            <AppText variant="caption">Add</AppText>
          </Pressable>
        </View>
      )}

      {selectedMember && (
        <AppText variant="caption" color="textSecondary">
          {`Showing ${firstName(selectedMember.name)} only. Tap again to show everyone.`}
        </AppText>
      )}

      {loading ? (
        <ActivityIndicator accessibilityLabel="Loading your day" />
      ) : error ? (
        <>
          <Banner tone="error" message={error} />
          <Button label="Try again" variant="secondary" onPress={reload} />
        </>
      ) : (
        <>
          {attention.length > 0 && (
            <View style={styles.section}>
              <View style={styles.headerRow}>
                <Ionicons
                  name="warning-outline"
                  size={iconSize.md}
                  color={colors.textPrimary}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
                <AppText variant="label" header>
                  Needs attention
                </AppText>
              </View>
              {attention.map((item) => (
                <ScheduleCard
                  key={item.key}
                  tone="alert"
                  icon="medkit-outline"
                  title={`Missed · ${formatTime(item.time)}`}
                  subtitle={withWho(item.memberId, item.text)}
                  onPress={() => router.push("/medication")}
                  accessibilityHint="Opens Medication"
                />
              ))}
            </View>
          )}

          <View style={styles.section}>
            <AppText variant="label" header>
              Today
            </AppText>
            {today.length === 0 ? (
              <AppText color="textSecondary">Nothing else is scheduled for today.</AppText>
            ) : (
              today.map((item) => (
                <ScheduleCard
                  key={item.key}
                  icon={item.kind === "dose" ? "medkit-outline" : "calendar-outline"}
                  title={formatTime(item.time)}
                  subtitle={withWho(item.memberId, item.text)}
                  onPress={() => router.push(item.kind === "dose" ? "/medication" : "/appointment")}
                  accessibilityHint={item.kind === "dose" ? "Opens Medication" : "Opens Appointment"}
                />
              ))
            )}
          </View>

          {shownSuggestions.length > 0 && (
            <View style={styles.section}>
              <View style={styles.suggestedHeader}>
                <AppText variant="label" header>
                  Suggested
                </AppText>
                <View style={styles.headerRow}>
                  <Ionicons
                    name="sparkles-outline"
                    size={iconSize.sm}
                    color={colors.aiBadge}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                  <AppText variant="caption" color="aiBadge">
                    AI-assisted
                  </AppText>
                </View>
              </View>
              {shownSuggestions.map((s) => (
                <ScheduleCard
                  key={s.key}
                  icon="calendar-outline"
                  title={s.when}
                  subtitle={withWho(s.memberId, s.text)}
                  onPress={() => router.push("/appointment")}
                  accessibilityHint="AI-assisted suggestion. Opens Appointment"
                />
              ))}
            </View>
          )}

          <View style={styles.section}>
            <AppText variant="label" header>
              Quick actions
            </AppText>

            {/* <View style={styles.actions}>
              <View style={styles.action}>
                <Button label="Add medication" variant="secondary" icon="medkit-outline" onPress={() => router.push("/medication-form")} />
              </View>
              <View style={styles.action}>
                <Button label="Add appointment" variant="secondary" icon="calendar-outline" onPress={() => router.push("/appointment-form")} />
              </View>
              <View style={styles.action}>
                <Button label="Add reading" variant="secondary" icon="heart-outline" onPress={() => router.push("/health-form")} />
              </View>
            </View>
          </View> */}
            <View style={styles.actions}>
              <QuickAction
                label="Add medication"
                icon="medkit-outline"
                onPress={() => router.push({ pathname: "/medication-form", params: addParams })}
              />
              <QuickAction
                label="Add appointment"
                icon="calendar-outline"
                onPress={() => router.push({ pathname: "/appointment-form", params: addParams })}
              />
              <QuickAction
                label="Log reading"
                icon="heart-outline"
                onPress={() => router.push({ pathname: "/health-form", params: addParams })}
              />
            </View>
          </View>
        </>
      )}
    </Screen>
  );
}

const CIRCLE = 56; // matches an Avatar (48) plus the selector's ring

const styles = StyleSheet.create({
  people: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  peopleStrip: { flex: 1 },
  addTile: {
    minWidth: touchTarget.min + spacing.md,
    minHeight: touchTarget.min,
    alignItems: "center",
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  addCircle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: radius.pill,
    borderWidth: borderWidth.medium,
    alignItems: "center",
    justifyContent: "center",
  },
  section: { gap: spacing.sm },
  headerRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  suggestedHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  action: {
    flexShrink: 1,
    maxWidth: "100%",
    minHeight: touchTarget.min + 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderWidth: borderWidth.medium,
    borderRadius: radius.md,
  },
  actionLabel: { flexShrink: 1, textAlign: "center" },
});
