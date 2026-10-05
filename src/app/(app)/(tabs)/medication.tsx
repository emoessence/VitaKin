//src/app/(app)/(tabs)/medication.tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { MemberSelector } from "@/components/MemberSelector";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { borderWidth, iconSize, layout, radius, spacing, touchTarget } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { FamilyContext, getFamilyMembers } from "@/services/familyService";
import {
  getDoseLogs,
  getMedicationsForFamily,
  getMedicationsForMember,
  recordDose,
  stopMedication,
} from "@/services/medicationService";
import { deleteRemindersForEntity } from "@/services/reminderService";
import type { FamilyMember } from "@/types/FamilyMember";
import type { Medication, MedicationDoseLog } from "@/types/Medication";
import { firstName } from "@/utils/family";
import { describeMedicationLine } from "@/utils/medication";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from "react-native";

/**
 * A dose with no "taken" / "skipped" log becomes "missed" this long after its scheduled time.
 * Same value as the Home screen and the missed-dose Cloud Function (FR8).
 */
const MISSED_GRACE_MS = 30 * 60 * 1000;

type ListStatus = "missed" | "upcoming" | "taken";

interface DoseItem {
  key: string;
  medication: Medication;
  time: Date;
  status: ListStatus;
  takenAt?: Date;
}

interface MedicationData {
  members: FamilyMember[];
  hasMedications: boolean;
  missed: DoseItem[];
  upcoming: DoseItem[];
  taken: DoseItem[];
}

const EMPTY: MedicationData = { members: [], hasMedications: false, missed: [], upcoming: [], taken: [] };

function formatTime(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** Dose times for today, honouring the medication's weekdays, start date and end date. */
function dosesScheduledToday(med: Medication, now: Date): Date[] {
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
}

async function loadMedication(ctx: FamilyContext | null): Promise<MedicationData> {
  if (!ctx) return EMPTY;
  const { family, access, ownMember } = ctx;
  const familyId = family.familyId;
  const isCaregiver = access.accessRole === "caregiver";
  const ownId = ownMember?.memberId;
  if (!isCaregiver && !ownId) return EMPTY;

  // Dependents may only read their own data (security rules), so they use the single-member query.
  const [members, medications] = await Promise.all([
    isCaregiver ? getFamilyMembers(familyId) : Promise.resolve(ownMember ? [ownMember] : []),
    isCaregiver
      ? getMedicationsForFamily(familyId, "active")
      : getMedicationsForMember(familyId, ownId as string, "active"),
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
  const missed: DoseItem[] = [];
  const upcoming: DoseItem[] = [];
  const taken: DoseItem[] = [];

  medications.forEach((medication, index) => {
    for (const time of dosesScheduledToday(medication, now)) {
      const log = logsPerMedication[index].find((l) => l.scheduledTime.toMillis() === time.getTime());
      if (log?.status === "skipped") continue;

      const key = `dose-${medication.medicationId}-${time.getTime()}`;
      if (log?.status === "taken") {
        taken.push({ key, medication, time, status: "taken", takenAt: log.takenAt?.toDate() });
      } else if (log?.status === "missed" || now.getTime() - time.getTime() > MISSED_GRACE_MS) {
        missed.push({ key, medication, time, status: "missed" });
      } else {
        upcoming.push({ key, medication, time, status: "upcoming" });
      }
    }
  });

  const earliestFirst = (a: DoseItem, b: DoseItem) => a.time.getTime() - b.time.getTime();
  missed.sort(earliestFirst);
  upcoming.sort(earliestFirst);
  taken.sort((a, b) => b.time.getTime() - a.time.getTime());

  // Own profile last, like the Figma strip (Mum, Dad, Sister, Me).
  const sortedMembers = [...members].sort((a, b) => {
    if (a.memberId === ownId) return 1;
    if (b.memberId === ownId) return -1;
    return a.name.localeCompare(b.name);
  });

  return { members: sortedMembers, hasMedications: medications.length > 0, missed, upcoming, taken };
}

interface DoseCardProps {
  item: DoseItem;
  /** Shown for caregivers only; dependents only ever see their own doses. */
  memberName?: string;
  memberPhotoUrl?: string;
  canManage: boolean;
  busy: boolean;
  onOpen: () => void;
  onMarkTaken: () => void;
  onMenu: () => void;
}

/** One dose. Local to this screen: it is the only place this layout is used. */
function DoseCard({ item, memberName, memberPhotoUrl, canManage, busy, onOpen, onMarkTaken, onMenu }: DoseCardProps) {
  const { colors } = useTheme();
  const { medication, time, status, takenAt } = item;
  const missed = status === "missed";
  const title = `${medication.name} ${medication.dosage}`;
  const when = `Today, ${formatTime(time)}`;
  const statusLabel = missed ? "Missed" : status === "taken" ? "Taken" : "Upcoming";
  const detailLine = describeMedicationLine(medication);
  const spoken = [memberName, statusLabel, when, title, detailLine].filter(Boolean).join(", ");

  return (
    <Card
      style={missed ? { backgroundColor: colors.errorSoft, borderColor: colors.error, borderWidth: borderWidth.medium } : undefined}
    >
      <View style={styles.cardTop}>
        <View style={styles.who}>
          {memberName ? (
            <>
              <Avatar name={memberName} size={24} photoUrl={memberPhotoUrl} />
              <AppText variant="caption">{memberName}</AppText>
            </>
          ) : null}
        </View>

        {missed && (
          <View style={styles.tag}>
            <Ionicons name="close-circle" size={iconSize.sm} color={colors.error} accessibilityElementsHidden importantForAccessibility="no" />
            <AppText variant="caption" color="error" style={styles.tagText}>
              Missed
            </AppText>
          </View>
        )}
        {status === "taken" && (
          <View style={styles.tag}>
            <Ionicons name="checkmark-circle" size={iconSize.sm} color={colors.success} accessibilityElementsHidden importantForAccessibility="no" />
            <AppText variant="caption" color="success" style={styles.tagText}>
              Taken
            </AppText>
          </View>
        )}
        {status === "upcoming" && canManage && (
          <Pressable
            onPress={onMenu}
            accessibilityRole="button"
            accessibilityLabel={`More options for ${title}`}
            style={styles.menu}
          >
            <Ionicons name="ellipsis-vertical" size={iconSize.md} color={colors.textPrimary} />
          </Pressable>
        )}
      </View>

      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={spoken}
        accessibilityHint="Opens medication details"
        style={styles.info}
      >
        <View style={styles.row}>
          <Ionicons name="time-outline" size={iconSize.md} color={colors.textPrimary} accessibilityElementsHidden importantForAccessibility="no" />
          <AppText variant="bodyLarge">{when}</AppText>
        </View>
        <AppText style={styles.indent}>{title}</AppText>
        {detailLine ? (
          <View style={[styles.row, styles.indent]}>
            <Ionicons name="medical-outline" size={iconSize.sm} color={colors.textSecondary} accessibilityElementsHidden importantForAccessibility="no" />
            <AppText variant="caption" color="textSecondary" style={styles.flex}>
              {detailLine}
            </AppText>
          </View>
        ) : null}
        {status === "taken" && takenAt ? (
          <AppText variant="caption" color="textSecondary" style={styles.indent}>
            {`Taken at ${formatTime(takenAt)}`}
          </AppText>
        ) : null}
      </Pressable>

      {status !== "taken" && (
        <View style={styles.markButton}>
          <Button
            label="Mark as Taken"
            tone={missed ? "danger" : "default"}
            onPress={onMarkTaken}
            loading={busy}
            accessibilityHint={`Records ${title} as taken`}
          />
        </View>
      )}
    </Card>
  );
}

export default function MedicationScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const { familyContext } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [stopTarget, setStopTarget] = useState<Medication | null>(null);
  const [stopping, setStopping] = useState(false);

  const familyId = familyContext?.family.familyId;
  const ownId = familyContext?.ownMember?.memberId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  const { data, loading, error, reload } = useFocusLoad(() => loadMedication(familyContext), [
    familyId,
    ownId,
    isCaregiver,
  ]);

  const med = data ?? EMPTY;
  const visible = (items: DoseItem[]) =>
    selectedId ? items.filter((i) => i.medication.memberId === selectedId) : items;
  const missed = visible(med.missed);
  const upcoming = visible(med.upcoming);
  const taken = visible(med.taken);
  const selectedMember = med.members.find((m) => m.memberId === selectedId);

  // Adding while one member is selected pre-fills "For" with that member.
  const openAdd = () =>
    router.push({ pathname: "/medication-form", params: selectedId ? { memberId: selectedId } : {} });
  const openDetail = (item: DoseItem) =>
    router.push({ pathname: "/medication/[medicationId]", params: { medicationId: item.medication.medicationId } });
  const openEdit = (medication: Medication) =>
    router.push({ pathname: "/medication-form", params: { medicationId: medication.medicationId } });

  async function handleMarkTaken(item: DoseItem) {
    setBusyKey(item.key);
    try {
      await recordDose({ medication: item.medication, scheduledTime: item.time, status: "taken" });
      toast.show("Marked as taken.");
      reload();
    } catch {
      toast.show("We could not save this. Please try again.", "error");
    } finally {
      setBusyKey(null);
    }
  }

  function openMenu(medication: Medication) {
    Alert.alert(`${medication.name} ${medication.dosage}`, undefined, [
      { text: "Edit", onPress: () => openEdit(medication) },
      { text: "Stop medication", style: "destructive", onPress: () => setStopTarget(medication) },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function handleStop() {
    if (!stopTarget) return;
    setStopping(true);
    try {
      await stopMedication(stopTarget.medicationId);
      await deleteRemindersForEntity(
        { familyId: stopTarget.familyId, memberId: stopTarget.memberId },
        "medication",
        stopTarget.medicationId
      );
      toast.show("Medication stopped.");
    } catch {
      toast.show("We could not stop this medication. Please try again.", "error");
    } finally {
      setStopping(false);
      setStopTarget(null);
      reload();
    }
  }

  function renderSection(title: string, items: DoseItem[]) {
    if (items.length === 0) return null;
    return (
      <View style={styles.section}>
        <AppText variant="label" header>
          {title}
        </AppText>
        {items.map((item) => {
          const member = med.members.find((m) => m.memberId === item.medication.memberId);
          const name = isCaregiver
            ? item.medication.memberId === ownId
              ? "You"
              : firstName(member?.name ?? "Family member")
            : undefined;
          return (
            <DoseCard
              key={item.key}
              item={item}
              memberName={name}
              memberPhotoUrl={member?.photoUrl}
              canManage={!!isCaregiver}
              busy={busyKey === item.key}
              onOpen={() => openDetail(item)}
              onMarkTaken={() => handleMarkTaken(item)}
              onMenu={() => openMenu(item.medication)}
            />
          );
        })}
      </View>
    );
  }

  const nothingToShow = missed.length + upcoming.length + taken.length === 0;

  return (
    <View style={styles.root}>
      <Screen edges={["left", "right"]}>
        {isCaregiver && med.members.length > 0 && (
          <MemberSelector
            members={med.members}
            selectedId={selectedId}
            onSelect={(id) => setSelectedId(id === selectedId ? null : id)}
            ownMemberId={ownId}
          />
        )}

        {selectedMember && (
          <AppText variant="caption" color="textSecondary">
            {`Showing ${firstName(selectedMember.name)} only. Tap again to show everyone.`}
          </AppText>
        )}

        {loading ? (
          <ActivityIndicator accessibilityLabel="Loading medication" />
        ) : error ? (
          <>
            <Banner tone="error" message={error} />
            <Button label="Try again" variant="secondary" onPress={reload} />
          </>
        ) : (
          <>
            {renderSection("Missed", missed)}
            {renderSection("Upcoming", upcoming)}
            {renderSection("Taken", taken)}

            {nothingToShow && (
              <AppText color="textSecondary">
                {med.hasMedications
                  ? "No doses are scheduled for today."
                  : "No medications yet. Tap the + button to add one."}
              </AppText>
            )}

            {/* Keeps the last card clear of the add button. */}
            <View style={styles.fabSpace} />
          </>
        )}
      </Screen>

      <Pressable
        onPress={openAdd}
        accessibilityRole="button"
        accessibilityLabel="Add medication"
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: pressed ? colors.primarySoft : colors.background, borderColor: colors.primary },
        ]}
      >
        <Ionicons name="add" size={iconSize.lg} color={colors.primary} />
      </Pressable>

      <ConfirmDialog
        visible={!!stopTarget}
        title="Stop this medication?"
        message={
          stopTarget
            ? `${stopTarget.name} ${stopTarget.dosage} will no longer send reminders. Its history is kept.`
            : ""
        }
        confirmLabel="Stop medication"
        destructive
        loading={stopping}
        onConfirm={handleStop}
        onCancel={() => setStopTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  section: { gap: spacing.sm },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: spacing.lg },
  who: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
  tag: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  tagText: { fontWeight: "600" },
  menu: {
    width: touchTarget.min,
    height: touchTarget.min,
    marginRight: -spacing.sm,
    marginVertical: -spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  info: { gap: spacing.xs, paddingVertical: spacing.sm, minHeight: touchTarget.min },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  indent: { marginLeft: iconSize.md + spacing.sm },
  markButton: { marginTop: spacing.xs },
  fabSpace: { height: layout.fabSize + spacing.lg },
  fab: {
    position: "absolute",
    right: layout.screenPadding,
    bottom: spacing.md,
    width: layout.fabSize,
    height: layout.fabSize,
    borderRadius: radius.md,
    borderWidth: borderWidth.medium,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
});
