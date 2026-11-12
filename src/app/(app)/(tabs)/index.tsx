//src/app/(app)/(tabs)/index.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { MemberSelector } from "@/components/MemberSelector";
import { ScheduleCard } from "@/components/ScheduleCard";
import { Screen } from "@/components/Screen";
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useMemberFilter } from "@/context/MemberFilterContext";
import { useTheme } from "@/context/ThemeContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { getTodaysAppointments } from "@/services/appointmentService";
import { FamilyContext, getFamilyMembers } from "@/services/familyService";
import { getLatestHealthRecord } from "@/services/healthService";
import { getDoseLogs, getMedicationsForFamily, getMedicationsForMember } from "@/services/medicationService";
import { fetchSuggestions, type Suggestion } from "@/services/suggestionService";
import type { FamilyMember } from "@/types/FamilyMember";
import type { HealthRecord } from "@/types/HealthRecord";
import type { MedicationDoseLog } from "@/types/Medication";
import { formatTimeOfDay, formatTimeOfDayMYT } from "@/utils/date";
import { firstName } from "@/utils/family";
import {
  classifyReading,
  formatReading,
  formatReadingTime,
  INDICATOR_LABELS,
  INDICATOR_ORDER,
} from "@/utils/health";
import { dosesScheduledToday, MISSED_GRACE_MS } from "@/utils/medication";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

/** Home only previews suggestions; the Appointment tab has the full list and the Accept / Dismiss buttons. */
const MAX_HOME_SUGGESTIONS = 3;
/** A flagged reading only counts as "needs attention" on Home for this long. Older ones stay on the Health tab. */
const HEALTH_ALERT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

interface HomeItem {
  key: string;
  kind: "dose" | "appointment";
  memberId: string;
  time: Date;
  /** "Amlodipine 1 tablet" or the appointment title. */
  text: string;
}

interface HomeData {
  members: FamilyMember[];
  attention: HomeItem[];
  healthAttention: HealthRecord[];
  today: HomeItem[];
  suggestions: Suggestion[];
}

interface QuickActionProps {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}

const EMPTY: HomeData = { members: [], attention: [], healthAttention: [], today: [], suggestions: [] };

/** Most urgent first: Overdue, Due now, then This month. */
const SUGGESTION_RANK: Record<string, number> = { Overdue: 0, "Due now": 1, "This month": 2 };
const suggestionRank = (s: Suggestion) => SUGGESTION_RANK[s.when] ?? 3;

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
  if (!ctx) return EMPTY;
  const { family, access, ownMember } = ctx;
  const familyId = family.familyId;
  const isCaregiver = access.accessRole === "caregiver";
  const ownId = ownMember?.memberId;
  if (!isCaregiver && !ownId) return EMPTY;

  // Dependents may only read their own data (security rules), so they use the single-member queries.
  const [members, medications, appointments, suggestions] = await Promise.all([
    isCaregiver ? getFamilyMembers(familyId) : Promise.resolve(ownMember ? [ownMember] : []),
    isCaregiver
      ? getMedicationsForFamily(familyId, "active")
      : getMedicationsForMember(familyId, ownId as string, "active"),
    getTodaysAppointments(familyId, isCaregiver ? undefined : ownId),
    // A failed suggestion lookup must never hide the rest of the home screen.
    fetchSuggestions(familyId, isCaregiver ? undefined : [ownId as string]).catch(() => [] as Suggestion[]),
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
    const createdAt = med.createdAt.toMillis();
    for (const time of dosesScheduledToday(med, now)) {
      // A dose from before the medication was added was never really due. The Cloud Function
      // and the Notifications screen skip these too, so Home must agree with them.
      if (time.getTime() < createdAt) continue;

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

  const sortedSuggestions = [...suggestions].sort((a, b) => suggestionRank(a) - suggestionRank(b));

  // Latest reading per person per indicator. A failed lookup must not hide the rest of Home.
  const since = Date.now() - HEALTH_ALERT_WINDOW_MS;
  const latest = await Promise.all(
    members.flatMap((m) =>
      INDICATOR_ORDER.map((type) => getLatestHealthRecord(familyId, m.memberId, type).catch(() => null))
    )
  );
  const healthAttention = latest
    .filter(
      (r): r is HealthRecord =>
        r !== null && r.recordedAt.toMillis() >= since && classifyReading(r).level === "attention"
    )
    .sort((a, b) => b.recordedAt.toMillis() - a.recordedAt.toMillis());

  return { members: sortedMembers, attention, healthAttention, today, suggestions: sortedSuggestions };
}

export default function HomeScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { familyContext } = useAuth();

  const familyId = familyContext?.family.familyId;
  const ownId = familyContext?.ownMember?.memberId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  const { data, loading, error, reload } = useFocusLoad(() => loadHome(familyContext), [
    familyId,
    ownId,
    isCaregiver,
  ]);

  const home = data ?? EMPTY;
  const { selectedId, toggle } = useMemberFilter(home.members);
  const visible = <T extends { memberId: string }>(items: T[]) =>
    selectedId ? items.filter((i) => i.memberId === selectedId) : items;

  const attention = visible(home.attention);
  const today = visible(home.today);
  const allSuggestions = visible(home.suggestions);
  const shownSuggestions = allSuggestions.slice(0, MAX_HOME_SUGGESTIONS);
  const moreSuggestions = allSuggestions.length - shownSuggestions.length;
  const healthAttention = visible(home.healthAttention);
  const needsAttention = attention.length + healthAttention.length;

  const selectedMember = home.members.find((m) => m.memberId === selectedId);

  /** Caregivers see whose item it is; dependents only ever see their own, so no label. */
  function withWho(memberId: string, text: string): string {
    if (!isCaregiver) return text;
    const who =
      memberId === ownId
        ? "You"
        : firstName(home.members.find((m) => m.memberId === memberId)?.name ?? "Family member");
    return `${who} · ${text}`;
  }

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
              onSelect={toggle}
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
          {needsAttention > 0 && (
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
                  title={`Missed · ${formatTimeOfDay(item.time)}`}
                  subtitle={withWho(item.memberId, item.text)}
                  onPress={() => router.push("/medication")}
                  accessibilityHint="Opens Medication"
                />
              ))}
              {healthAttention.map((r) => (
                <ScheduleCard
                  key={r.recordId}
                  tone="warning"
                  icon="heart-outline"
                  title={`Attention · ${INDICATOR_LABELS[r.type]}`}
                  subtitle={withWho(r.memberId, `${formatReading(r)} · ${formatReadingTime(r)}`)}
                  onPress={() =>
                    router.push({ pathname: "/health-detail", params: { memberId: r.memberId, type: r.type } })
                  }
                  accessibilityHint="Opens the trend and recent readings"
                />
              ))}
            </View>
          )}

          <View style={styles.section}>
            <AppText variant="label" header>
              Today
            </AppText>
            {today.length === 0 ? (
              <AppText color="textSecondary">
                {needsAttention > 0 ? "Nothing else is scheduled for today." : "Nothing is scheduled for today."}
              </AppText>
            ) : (
              today.map((item) => (
                <ScheduleCard
                  key={item.key}
                  icon={item.kind === "dose" ? "medkit-outline" : "calendar-outline"}
                  title={formatTimeOfDayMYT(item.time)}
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
                    name="rocket-outline"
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
                  icon={s.type === "vaccination" ? "medkit-outline" : "calendar-outline"}
                  title={withWho(s.memberId, s.title)}
                  onPress={() => router.push("/appointment")}
                  accessibilityHint="AI-assisted suggestion. Opens Appointment, where you can accept or dismiss it"
                />
              ))}
              {moreSuggestions > 0 && (
                <Button
                  label={`See ${moreSuggestions} more in Appointments`}
                  variant="text"
                  onPress={() => router.push("/appointment")}
                />
              )}
              <View style={styles.headerRow}>
                <Ionicons
                  name="warning-outline"
                  size={iconSize.sm}
                  color={colors.warning}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
                <AppText variant="caption" color="warning" style={styles.flex}>
                  Suggestions are general information, not medical advice. Consult a doctor for guidance specific to
                  your condition.
                </AppText>
              </View>
            </View>
          )}

          <View style={styles.section}>
            <AppText variant="label" header>
              Quick actions
            </AppText>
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
  flex: { flex: 1 },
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
