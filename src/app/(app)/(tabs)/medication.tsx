//src/app/(app)/(tabs)/medication.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { CardDetail, CardTag, ItemCard } from "@/components/ItemCard";
import { ListRow } from "@/components/ListRow";
import { MemberSelector } from "@/components/MemberSelector";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { borderWidth, iconSize, layout, radius, spacing } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useMemberFilter } from "@/context/MemberFilterContext";
import { useTheme } from "@/context/ThemeContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { FamilyContext, getFamilyMembers } from "@/services/familyService";
import {
  getDoseLogs,
  getMedicationsForFamily,
  getMedicationsForMember,
  recordDose,
} from "@/services/medicationService";
import type { FamilyMember } from "@/types/FamilyMember";
import type { Medication, MedicationDoseLog } from "@/types/Medication";
import { formatTimeOfDayMYT } from "@/utils/date";
import { firstName } from "@/utils/family";
import { describeMedicationLine, describeSchedule, dosesScheduledToday, medicationTitle, MISSED_GRACE_MS } from "@/utils/medication";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

/** A dose counts as "due now" from this long before its scheduled time until it becomes missed. */
const DUE_WINDOW_MS = 60 * 60 * 1000;

type ListStatus = "due" | "missed" | "upcoming" | "taken";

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
  due: DoseItem[];
  upcoming: DoseItem[];
  taken: DoseItem[];
  all: Medication[];
}

const EMPTY: MedicationData = { members: [], hasMedications: false, due: [], missed: [], upcoming: [], taken: [], all: [] };

function formatTime(date: Date): string {
  //return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return formatTimeOfDayMYT(date);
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
  const due: DoseItem[] = [];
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
      } else if (time.getTime() - now.getTime() <= DUE_WINDOW_MS) {
        due.push({ key, medication, time, status: "due" });
      } else {
        upcoming.push({ key, medication, time, status: "upcoming" });
      }
    }
  });

  const earliestFirst = (a: DoseItem, b: DoseItem) => a.time.getTime() - b.time.getTime();
  due.sort(earliestFirst);
  missed.sort(earliestFirst);
  upcoming.sort(earliestFirst);
  taken.sort((a, b) => b.time.getTime() - a.time.getTime());

  // Own profile last, like the Figma strip (Mum, Dad, Sister, Me).
  const sortedMembers = [...members].sort((a, b) => {
    if (a.memberId === ownId) return 1;
    if (b.memberId === ownId) return -1;
    return a.name.localeCompare(b.name);
  });

  return { members: sortedMembers, hasMedications: medications.length > 0, due, missed, upcoming, taken, all: medications };
}

export default function MedicationScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const { familyContext } = useAuth();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const familyId = familyContext?.family.familyId;
  const ownId = familyContext?.ownMember?.memberId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  const { data, loading, error, reload } = useFocusLoad(() => loadMedication(familyContext), [
    familyId,
    ownId,
    isCaregiver,
  ]);

  const med = data ?? EMPTY;
  const { selectedId, toggle } = useMemberFilter(med.members);
  const visible = (items: DoseItem[]) =>
    selectedId ? items.filter((i) => i.medication.memberId === selectedId) : items;
  const missed = visible(med.missed);
  const due = visible(med.due);
  const upcoming = visible(med.upcoming);
  const taken = visible(med.taken);
  const selectedMember = med.members.find((m) => m.memberId === selectedId);
  
// in MedicationScreen, after `const taken = visible(med.taken);`
const allMeds = selectedId ? med.all.filter((m) => m.memberId === selectedId) : med.all;

  // Adding while one member is selected pre-fills "For" with that member.
  const openAdd = () =>
    router.push({ pathname: "/medication-form", params: selectedId ? { memberId: selectedId } : {} });
  const openDetail = (item: DoseItem) =>
    router.push({ pathname: "/medication/[medicationId]", params: { medicationId: item.medication.medicationId } });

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

  /** One dose. Decides the status, tags and buttons; ItemCard draws the layout. */
  function renderDose(item: DoseItem) {
    const { medication, time, status, takenAt } = item;
    const member = med.members.find((m) => m.memberId === medication.memberId);
    // Caregivers see whose dose it is; dependents only ever see their own.
    const memberLabel = isCaregiver
      ? medication.memberId === ownId
        ? "You"
        : firstName(member?.name ?? "Family member")
      : undefined;
    const missed = status === "missed";
    const title = medicationTitle(medication);
    const when = `Today, ${formatTime(time)}`;
    const statusLabel = missed ? "Missed" : status === "taken" ? "Taken" : status === "due" ? "Due now" : "Later today";
    const detailLine = describeMedicationLine(medication);
    const spoken = [memberLabel, statusLabel, when, title, detailLine].filter(Boolean).join(", ");

    const right = missed ? (
      <CardTag icon="close-circle" label="Missed" tone="error" />
    ) : status === "taken" ? (
      <CardTag icon="checkmark-circle" label="Taken" tone="success" />
    ) : undefined;

    const meta =
      detailLine || (status === "taken" && takenAt) ? (
        <>
          {detailLine ? <CardDetail icon="medical-outline" text={detailLine} /> : null}
          {status === "taken" && takenAt ? <CardDetail text={`Taken at ${formatTime(takenAt)}`} /> : null}
        </>
      ) : undefined;

    return (
      <ItemCard
        key={item.key}
        member={member}
        memberLabel={memberLabel}
        tone={missed ? "alert" : "default"}
        right={right}
        chip={formatTime(time).split(/\s+/)}
        title={title}
        meta={meta}
        spoken={spoken}
        accessibilityHint="Opens medication details"
        onOpen={() => openDetail(item)}
        footer={
          status !== "taken" ? (
            <Button
              label="Mark as Taken"
              shape="rounded"
              tone={missed ? "danger" : "default"}
              onPress={() => handleMarkTaken(item)}
              loading={busyKey === item.key}
              accessibilityHint={`Records ${title}, ${medication.dosage} as taken`}
            />
          ) : undefined
        }
      />
    );
  }

  function renderSection(title: string, items: DoseItem[]) {
    if (items.length === 0) return null;
    return (
      <View style={styles.section}>
        <AppText variant="label" header>
          {title}
        </AppText>
        {items.map(renderDose)}
      </View>
    );
  }

  const nothingToShow = due.length + missed.length + upcoming.length + taken.length === 0;

  return (
    <View style={styles.root}>
      <Screen edges={["left", "right"]}>
        {isCaregiver && med.members.length > 0 && (
          <MemberSelector
            members={med.members}
            selectedId={selectedId}
            onSelect={toggle}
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
            {renderSection("Due now", due)}
            {renderSection("Missed today", missed)}
            {renderSection("Later today", upcoming)}
            {renderSection("Taken today", taken)}

            {nothingToShow && (
              <AppText color="textSecondary">
                {med.hasMedications
                  ? "No doses are scheduled for today."
                  : "No medications yet. Tap the + button to add one."}
              </AppText>
            )}

{allMeds.length > 0 && (
  <View style={styles.section}>
    <AppText variant="label" header>
      All active medications
    </AppText>
    {allMeds.map((m) => {
      const who = isCaregiver
        ? m.memberId === ownId
          ? "You"
          : firstName(med.members.find((x) => x.memberId === m.memberId)?.name ?? "Family member")
        : undefined;
      return (
        <Card key={m.medicationId} padded={false}>
          <ListRow
            label={medicationTitle(m)}
            subtitle={[who, m.dosage, describeSchedule(m.schedule)].filter(Boolean).join(" · ")}
            onPress={() =>
              router.push({ pathname: "/medication/[medicationId]", params: { medicationId: m.medicationId } })
            }
            accessibilityHint="Opens medication details"
          />
        </Card>
      );
    })}
  </View>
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  section: { gap: spacing.sm },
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