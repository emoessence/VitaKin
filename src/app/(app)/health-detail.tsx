//src/app/(app)/health-detail.tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { TrendChart } from "@/components/TrendChart";
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { getFamilyMember } from "@/services/familyService";
import { ChartPeriod, deleteHealthRecord, getHealthRecords, isRecordEditable } from "@/services/healthService";
import type { FamilyMember } from "@/types/FamilyMember";
import type { HealthRecord } from "@/types/HealthRecord";
import { getServiceErrorMessage } from "@/utils/family";
import {
  averageReading,
  chartSeries,
  chartUnit,
  classifyReading,
  DIRECTION_ICON,
  formatReading,
  formatReadingTime,
  INDICATOR_LABELS,
  INDICATOR_ORDER,
  PERIOD_OPTIONS,
  periodLabel,
  readingTrend
} from "@/utils/health";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

const RECENT_LIMIT = 10;

/** Segmented control from the Figma. Selected = lavender fill + dark border + bold label (not colour alone). */
function PeriodTabs({ value, onChange }: { value: ChartPeriod; onChange: (p: ChartPeriod) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {PERIOD_OPTIONS.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected }}
            style={[
              styles.tab,
              {
                backgroundColor: selected ? colors.field : colors.background,
                borderColor: selected ? colors.primary : colors.borderStrong,
                borderWidth: selected ? borderWidth.medium : borderWidth.thin,
              },
            ]}
          >
            <AppText variant={selected ? "label" : "body"}>{o.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function HealthDetailScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const { familyContext } = useAuth();
  const { memberId, type: typeParam } = useLocalSearchParams<{ memberId: string; type: string }>();
  const type = INDICATOR_ORDER.find((t) => t === typeParam);
  const familyId = familyContext?.family.familyId;
  const ownMember = familyContext?.ownMember;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  const [period, setPeriod] = useState<ChartPeriod>("30d");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const { data, loading, error, reload } = useFocusLoad(async () => {
    if (!familyId || !type || !memberId) return null;
    if (!isCaregiver && memberId !== ownMember?.memberId) return null;

    const member: FamilyMember | null =
      ownMember?.memberId === memberId ? ownMember : await getFamilyMember(memberId).catch(() => null);
    if (!member || member.familyId !== familyId) return null;

    const records = await getHealthRecords(familyId, memberId, type, period);
    return { member, records };
  }, [familyId, memberId, type, period, isCaregiver, ownMember?.memberId]);

  const records: HealthRecord[] = data?.records ?? [];
  const latest = records[0];
  const latestStatus = latest ? classifyReading(latest) : undefined;
  const attention = latestStatus?.level === "attention";
  const tone = attention ? colors.warning : colors.success;
  const average = averageReading(records);
  const trend = readingTrend(records);

  const label = type ? INDICATOR_LABELS[type] : "";
  const canManage = isCaregiver || memberId === ownMember?.memberId;
  const editable = !!latest && canManage && isRecordEditable(latest);

  async function handleDelete() {
    if (!latest) return;
    setBusy(true);
    try {
      await deleteHealthRecord(latest.recordId);
      toast.show("Reading deleted.");
      reload();
    } catch (e) {
      toast.show(getServiceErrorMessage(e, "We could not do that. Please try again."), "error");
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  const footer = editable ? (
    <View style={styles.footer}>
      <View style={styles.flex}>
        <Button
          label="Edit"
          variant="secondary"
          onPress={() => router.push({ pathname: "/health-form", params: { recordId: latest.recordId } })}
        />
      </View>
      <View style={styles.flex}>
        <Button label="Delete" variant="secondary" tone="danger" onPress={() => setConfirming(true)} />
      </View>
    </View>
  ) : undefined;

  return (
    <Screen edges={["bottom", "left", "right"]} footer={footer}>
      <Stack.Screen options={{ headerShown: true, title: "Health details" }} />

      {loading ? (
        <ActivityIndicator accessibilityLabel="Loading readings" />
      ) : error ? (
        <>
          <Banner tone="error" message={error} />
          <Button label="Try again" variant="secondary" onPress={reload} />
        </>
      ) : !data || !type ? (
        <Banner tone="error" message="These readings could not be found." />
      ) : (
        <>
          <View style={styles.heading}>
            <AppText variant="h2" header style={styles.center}>
              {label}
            </AppText>
            {/* Caregivers see whose readings these are; dependents only ever see their own (Figma). */}
            {isCaregiver && (
              <View style={styles.row}>
                <Avatar 
                  name={data.member.name} 
                  size={24} 
                  photoUrl={data.member.photoUrl} 
                  relationship={data.member.relationship} 
                />
                <AppText variant="label">
                  {data.member.memberId === ownMember?.memberId ? "You" : data.member.name}
                </AppText>
              </View>
            )}
          </View>

          <PeriodTabs value={period} onChange={setPeriod} />

          {!latest || !latestStatus ? (
            <AppText color="textSecondary" style={styles.center}>
              {`No readings in the last ${periodLabel(period)}. Try a longer period, or log a reading from the Health tab.`}
            </AppText>
          ) : (
            <>
              <TrendChart
                series={chartSeries(records)}
                unit={chartUnit(records)}
                accessibilityLabel={`${label} trend over ${periodLabel(period)}. ${records.length} ${
                  records.length === 1 ? "reading" : "readings"
                }. Latest ${formatReading(latest)}, ${latestStatus.note}.`}
              />

              <Card
                style={
                  attention
                    ? { backgroundColor: colors.warningSoft, borderColor: colors.warning, borderWidth: borderWidth.medium }
                    : undefined
                }
              >
                <View
                  style={styles.cardBody}
                  accessible
                  accessibilityLabel={`Latest, ${attention ? "Attention" : "Normal"}, ${formatReading(latest)}, ${formatReadingTime(latest)}, ${latestStatus.note}`}
                >
                  <View style={styles.spread}>
                    <AppText variant="label">Latest</AppText>
                    <View style={styles.row}>
                      <Ionicons name={attention ? "warning-outline" : "checkmark"} size={iconSize.sm} color={tone} />
                      <AppText variant="caption" style={{ color: tone, fontWeight: "600" }}>
                        {attention ? "Attention" : "Normal"}
                      </AppText>
                    </View>
                  </View>
                  <AppText variant="bodyLarge">{`${formatReading(latest)} · ${formatReadingTime(latest)}`}</AppText>
                  <View style={styles.row}>
                    <Ionicons name={DIRECTION_ICON[latestStatus.direction]} size={iconSize.sm} color={colors.textPrimary} />
                    <AppText variant="caption">{latestStatus.note}</AppText>
                  </View>
                </View>
              </Card>

              {average && (
                <Card>
                  <View style={styles.cardBody} accessible accessibilityLabel={`Average over ${periodLabel(period)}, ${average}`}>
                    <AppText variant="label">{`Average (${periodLabel(period)})`}</AppText>
                    <AppText variant="bodyLarge">{average}</AppText>
                  </View>
                </Card>
              )}

              {trend && (
                <Card>
                  <View
                    style={styles.cardBody}
                    accessible
                    accessibilityLabel={`Trend over ${periodLabel(period)}, ${trend.note}. ${trend.detail}`}
                  >
                    <AppText variant="label">{`Trend (${periodLabel(period)})`}</AppText>
                    <View style={styles.row}>
                      <Ionicons name={DIRECTION_ICON[trend.direction]} size={iconSize.md} color={colors.textPrimary} />
                      <AppText variant="bodyLarge">{trend.note}</AppText>
                    </View>
                    <AppText variant="caption" color="textSecondary">{trend.detail}</AppText>
                  </View>
                </Card>
              )}

              <View style={styles.section}>
                <AppText variant="label" header>
                  Recent readings
                </AppText>
                {records.slice(0, RECENT_LIMIT).map((r) => {
                  const s = classifyReading(r);
                  const flagged = s.level === "attention";
                  return (
                    <View
                      key={r.recordId}
                      style={styles.row}
                      accessible
                      accessibilityLabel={`${formatReading(r)}, ${formatReadingTime(r)}, ${s.note}`}
                    >
                      <Ionicons
                        name={flagged ? "warning-outline" : "checkmark"}
                        size={iconSize.md}
                        color={flagged ? colors.warning : colors.success}
                      />
                      <AppText style={styles.flex}>{`${formatReading(r)} — ${formatReadingTime(r)}`}</AppText>
                    </View>
                  );
                })}
                {!editable && canManage && (
                  <AppText variant="caption" color="textSecondary">
                    Only readings from today can be edited or deleted.
                  </AppText>
                )}
              </View>

              <View style={styles.row}>
                <Ionicons name="warning-outline" size={iconSize.sm} color={colors.warning} />
                <AppText variant="caption" color="warning" style={styles.flex}>
                  Ranges are general guides, not medical advice. Consult a doctor about your readings.
                </AppText>
              </View>
            </>
          )}
        </>
      )}

      <ConfirmDialog
        visible={confirming}
        title="Delete this reading?"
        message="The latest reading will be removed and cannot be restored."
        confirmLabel="Delete reading"
        destructive
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirming(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  heading: { alignItems: "center", gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  spread: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  cardBody: { gap: spacing.sm },
  section: { gap: spacing.sm },
  footer: { flexDirection: "row", gap: spacing.md },
  tabs: { flexDirection: "row", gap: spacing.sm },
  tab: {
    flex: 1,
    minHeight: touchTarget.min,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
  },
});
