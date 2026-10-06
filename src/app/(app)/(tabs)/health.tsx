//src/app/(app)/(tabs)/health.tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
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

interface MemberReadings {
  member: FamilyMember;
  /** Latest reading per indicator, in INDICATOR_ORDER. Indicators with no reading are left out. */
  readings: HealthRecord[];
}

interface HealthData {
  members: FamilyMember[];
  groups: MemberReadings[];
}

const EMPTY: HealthData = { members: [], groups: [] };

const DIRECTION_ICON: Record<ReadingDirection, keyof typeof Ionicons.glyphMap> = {
  up: "arrow-up",
  down: "arrow-down",
  steady: "arrow-forward",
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

  const groups = await Promise.all(
    sortedMembers.map(async (member) => {
      const latest = await Promise.all(
        INDICATOR_ORDER.map((type) => getLatestHealthRecord(familyId, member.memberId, type))
      );
      return { member, readings: latest.filter((r): r is HealthRecord => r !== null) };
    })
  );

  return { members: sortedMembers, groups };
}

interface ReadingCardProps {
  record: HealthRecord;
  /** Caregivers only; dependents only ever see their own readings. */
  memberName?: string;
  onOpen: () => void;
}

/** One indicator's latest reading. Local to this screen: it is the only place this layout is used. */
function ReadingCard({ record, memberName, onOpen }: ReadingCardProps) {
  const { colors } = useTheme();
  const status = classifyReading(record);
  const attention = status.level === "attention";
  const title = INDICATOR_LABELS[record.type];
  const value = formatReading(record);
  const when = formatReadingTime(record);
  const statusLabel = attention ? "Attention" : "Normal";
  const tone = attention ? colors.warning : colors.success;
  const spoken = [memberName, title, statusLabel, value, when, status.note].filter(Boolean).join(", ");

  return (
    <Card
      style={
        attention
          ? { backgroundColor: colors.warningSoft, borderColor: colors.warning, borderWidth: borderWidth.medium }
          : undefined
      }
    >
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={spoken}
        accessibilityHint="Opens the trend and recent readings"
        style={styles.cardBody}
      >
        <View style={styles.spread}>
          <AppText variant="label" style={styles.flex}>
            {title}
          </AppText>
          <View style={styles.row}>
            <Ionicons
              name={attention ? "warning-outline" : "checkmark"}
              size={iconSize.sm}
              color={tone}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <AppText variant="caption" style={{ color: tone, fontWeight: "600" }}>
              {statusLabel}
            </AppText>
          </View>
        </View>

        <View style={styles.spread}>
          <AppText variant="bodyLarge" style={styles.flex}>
            {`${value} · ${when}`}
          </AppText>
          <Ionicons
            name="chevron-forward"
            size={iconSize.sm}
            color={colors.textPrimary}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        </View>

        <View style={styles.row}>
          <Ionicons
            name={DIRECTION_ICON[status.direction]}
            size={iconSize.sm}
            color={colors.textPrimary}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <AppText variant="caption">{status.note}</AppText>
        </View>
      </Pressable>
    </Card>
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
  const groups = health.groups.filter(
    (g) => g.readings.length > 0 && (!selectedId || g.member.memberId === selectedId)
  );
  const hasAnyReading = health.groups.some((g) => g.readings.length > 0);

  const openDetail = (record: HealthRecord) =>
    router.push({ pathname: "/health-detail", params: { memberId: record.memberId, type: record.type } });
  // Adding while one member is selected pre-fills "For" with that member.
  const openAdd = () =>
    router.push({ pathname: "/health-form", params: selectedId ? { memberId: selectedId } : {} });

  function nameOf(member: FamilyMember): string {
    return member.memberId === ownId ? "You" : firstName(member.name);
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
            {groups.map(({ member, readings }) => (
              <View key={member.memberId} style={styles.section}>
                {isCaregiver && (
                  <View style={styles.row}>
                    <Avatar name={member.name} size={24} photoUrl={member.photoUrl} />
                    <AppText variant="label" header>
                      {nameOf(member)}
                    </AppText>
                  </View>
                )}
                {readings.map((record) => (
                  <ReadingCard
                    key={record.recordId}
                    record={record}
                    memberName={isCaregiver ? nameOf(member) : undefined}
                    onOpen={() => openDetail(record)}
                  />
                ))}
              </View>
            ))}

            {groups.length === 0 && (
              <AppText color="textSecondary">
                {selectedMember && hasAnyReading
                  ? `No readings for ${firstName(selectedMember.name)} yet. Tap the + button to log one.`
                  : "No readings yet. Tap the + button to log one."}
              </AppText>
            )}

            {groups.length > 0 && (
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
  spread: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  cardBody: { gap: spacing.sm, minHeight: 48 },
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
