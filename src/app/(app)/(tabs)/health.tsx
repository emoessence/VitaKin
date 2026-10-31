//src/app/(app)/(tabs)/health.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { CardDetail, CardTag, ItemCard } from "@/components/ItemCard";
import { MemberSelector } from "@/components/MemberSelector";
import { Screen } from "@/components/Screen";
import { borderWidth, iconSize, layout, radius, spacing } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { FamilyContext, getFamilyMembers } from "@/services/familyService";
import { getLatestHealthRecord } from "@/services/healthService";
import type { FamilyMember } from "@/types/FamilyMember";
import type { HealthRecord } from "@/types/HealthRecord";
import { firstName } from "@/utils/family";
import {
  classifyReading,
  formatReading,
  formatReadingTime,
  INDICATOR_LABELS,
  INDICATOR_ORDER,
  ReadingDirection,
} from "@/utils/health";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

interface HealthData {
  members: FamilyMember[];
  /** Latest reading per member per indicator. Combinations with no reading are left out. */
  readings: HealthRecord[];
}

const EMPTY: HealthData = { members: [], readings: [] };

const DIRECTION_ICON: Record<ReadingDirection, keyof typeof Ionicons.glyphMap> = {
  up: "arrow-up",
  down: "arrow-down",
  steady: "arrow-forward",
};

type IconName = keyof typeof Ionicons.glyphMap;

const HEALTH_ICON: Record<HealthRecord["type"], IconName> = {
  heartRate: "heart-outline",
  bloodPressure: "speedometer-outline",
  //bodyTemperature: "thermometer-outline",
  //oxygenSaturation: "water-outline",
  bloodGlucose: "water",
};

async function loadHealth(ctx: FamilyContext | null): Promise<HealthData> {
  if (!ctx) return EMPTY;
  const { family, access, ownMember } = ctx;
  const familyId = family.familyId;
  const isCaregiver = access.accessRole === "caregiver";
  const ownId = ownMember?.memberId;
  if (!isCaregiver && !ownMember) return EMPTY;

  // Dependents may only read their own data (security rules), so they only query their own memberId.
  const members = isCaregiver ? await getFamilyMembers(familyId) : [ownMember as FamilyMember];

  // Own profile last, like the Figma strip (Mum, Dad, Sister, Me).
  const sortedMembers = [...members].sort((a, b) => {
    if (a.memberId === ownId) return 1;
    if (b.memberId === ownId) return -1;
    return a.name.localeCompare(b.name);
  });

  const latest = await Promise.all(
    sortedMembers.flatMap((member) =>
      INDICATOR_ORDER.map((type) => getLatestHealthRecord(familyId, member.memberId, type))
    )
  );

  return { members: sortedMembers, readings: latest.filter((r): r is HealthRecord => r !== null) };
}

interface ReadingCardProps {
  record: HealthRecord;
  /** Shown for caregivers only; dependents only ever see their own readings. */
  member?: FamilyMember;
  memberLabel?: string;
  onOpen: () => void;
}

/** One reading. Decides the status, tag and detail line; ItemCard draws the layout. */
function ReadingCard({ record, member, memberLabel, onOpen }: ReadingCardProps) {
  const status = classifyReading(record);
  const attention = status.level === "attention";
  const title = INDICATOR_LABELS[record.type];
  const value = formatReading(record);
  const when = formatReadingTime(record);
  const statusLabel = attention ? "Attention" : "Normal";
  const spoken = [memberLabel, title, statusLabel, value, when, status.note]
    .filter(Boolean)
    .join(", ");

  /* return (
    <ItemCard
      member={member}
      memberLabel={memberLabel}
      tone={attention ? "warning" : "default"}
      right={
        <CardTag
          icon={attention ? "warning-outline" : "checkmark"}
          label={statusLabel}
          tone={attention ? "warning" : "success"}
        />
      }
      value={value}
      when={when}
      meta={<CardDetail icon={DIRECTION_ICON[status.direction]} text={status.note} />}
      spoken={spoken}
      accessibilityHint="Opens the trend and recent readings"
      onOpen={onOpen}
    />
  ); */

  const meta = (
    <>
      {/* <CardDetail text={value} /> */}
      <CardDetail
        icon={DIRECTION_ICON[status.direction]}
        text={status.note}
      />
      <CardDetail icon="time-outline" text={when} />
    </>
  );

  return (
    <ItemCard
      member={member}
      memberLabel={memberLabel}
      tone={attention ? "warning" : "default"}
      right={
        <CardTag
          icon={attention ? "warning-outline" : "checkmark"}
          label={statusLabel}
          tone={attention ? "warning" : "success"}
        />
      }
      chipIcon={HEALTH_ICON[record.type]}
      //title={title}
      title={value}
      meta={meta}
      spoken={spoken}
      accessibilityHint="Opens the trend and recent readings"
      onOpen={onOpen}
    />
  );
}

export default function HealthScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { familyContext } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const familyId = familyContext?.family.familyId;
  const ownId = familyContext?.ownMember?.memberId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  const { data, loading, error, reload } = useFocusLoad(() => loadHealth(familyContext), [
    familyId,
    ownId,
    isCaregiver,
  ]);

  const health = data ?? EMPTY;
  const selectedMember = health.members.find((m) => m.memberId === selectedId);
  const memberIndex = (memberId: string) => health.members.findIndex((m) => m.memberId === memberId);

  // One section per indicator. Readings that need attention come first, then family order.
  const sections = INDICATOR_ORDER.map((type) => ({
    type,
    items: health.readings
      .filter((r) => r.type === type && (!selectedId || r.memberId === selectedId))
      .sort((a, b) => {
        const rank = (r: HealthRecord) => (classifyReading(r).level === "attention" ? 0 : 1);
        return rank(a) - rank(b) || memberIndex(a.memberId) - memberIndex(b.memberId);
      }),
  })).filter((s) => s.items.length > 0);
  const hasAnyReading = health.readings.length > 0;

  const openDetail = (record: HealthRecord) =>
    router.push({ pathname: "/health-detail", params: { memberId: record.memberId, type: record.type } });
  // Adding while one member is selected pre-fills "For" with that member.
  const openAdd = () =>
    router.push({ pathname: "/health-form", params: selectedId ? { memberId: selectedId } : {} });

  function whoOf(memberId: string) {
    const member = health.members.find((m) => m.memberId === memberId);
    const label = isCaregiver
      ? memberId === ownId
        ? "You"
        : firstName(member?.name ?? "Family member")
      : undefined;
    return { member, label };
  }

  return (
    <View style={styles.root}>
      <Screen edges={["left", "right"]}>
        {isCaregiver && health.members.length > 0 && (
          <MemberSelector
            members={health.members}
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
          <ActivityIndicator accessibilityLabel="Loading health readings" />
        ) : error ? (
          <>
            <Banner tone="error" message={error} />
            <Button label="Try again" variant="secondary" onPress={reload} />
          </>
        ) : (
          <>
            {sections.map(({ type, items }) => (
              <View key={type} style={styles.section}>
                <AppText variant="label" header>
                  {INDICATOR_LABELS[type]}
                </AppText>
                {items.map((record) => {
                  const who = whoOf(record.memberId);
                  return (
                    <ReadingCard
                      key={record.recordId}
                      record={record}
                      member={who.member}
                      memberLabel={who.label}
                      onOpen={() => openDetail(record)}
                    />
                  );
                })}
              </View>
            ))}

            {sections.length === 0 && (
              <AppText color="textSecondary">
                {selectedMember && hasAnyReading
                  ? `No readings for ${firstName(selectedMember.name)} yet. Tap the + button to log one.`
                  : "No readings yet. Tap the + button to log one."}
              </AppText>
            )}

            {sections.length > 0 && (
              <View style={styles.row}>
                <Ionicons
                  name="warning-outline"
                  size={iconSize.sm}
                  color={colors.warning}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
                <AppText variant="caption" color="warning" style={styles.flex}>
                  Ranges are general guides, not medical advice. Consult a doctor about your readings.
                </AppText>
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
        accessibilityLabel="Log reading"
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
  flex: { flex: 1 },
  section: { gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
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
