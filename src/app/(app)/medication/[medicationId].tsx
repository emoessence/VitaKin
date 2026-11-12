//src/app/(app)/medication/[medicationId].tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { iconSize, spacing } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { fetchMedicationInfo } from "@/services/aiService";
import { getFamilyMember } from "@/services/familyService";
import {
  deleteMedication,
  getDoseLogs,
  getMedication,
  saveMedicationAiInfo,
  stopMedication
} from "@/services/medicationService";
import { deleteRemindersForEntity } from "@/services/reminderService";
import type { FamilyMember } from "@/types/FamilyMember";
import type { DoseStatus, MedicationDoseLog } from "@/types/Medication";
import { formatDateShort, formatDayLabel, formatTimeOfDayMYT } from "@/utils/date";
import { getServiceErrorMessage } from "@/utils/family";
import { describeMedicationLine, describeSchedule } from "@/utils/medication";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

function InfoRow({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Ionicons
        name={icon}
        size={iconSize.md}
        color={colors.textPrimary}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <AppText style={styles.flex}>{text}</AppText>
    </View>
  );
}

interface AiInfo {
  purpose: string;
  sideEffects: string[];
  source?: string;
}

const DOSE_STATUS: Record<DoseStatus, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  taken: { label: "Taken", icon: "checkmark-circle" },
  missed: { label: "Missed", icon: "close-circle" },
  skipped: { label: "Skipped", icon: "remove-circle-outline" },
};

function HistoryRow({ log }: { log: MedicationDoseLog }) {
  const { colors } = useTheme();
  const { label, icon } = DOSE_STATUS[log.status];
  const color = log.status === "taken" ? colors.success : log.status === "missed" ? colors.error : colors.textSecondary;
  const when = log.scheduledTime.toDate();
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}, ${formatDayLabel(when)}, ${formatTimeOfDayMYT(when)}`}>
      <Ionicons name={icon} size={iconSize.md} color={color} />
      <AppText style={styles.flex}>{`${label} — ${formatDayLabel(when)}, ${formatTimeOfDayMYT(when)}`}</AppText>
    </View>
  );
}

export default function MedicationDetailScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const { familyContext } = useAuth();
  const { medicationId } = useLocalSearchParams<{ medicationId: string }>();
  const familyId = familyContext?.family.familyId;
  const ownMember = familyContext?.ownMember;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMissing, setAiMissing] = useState(false);
  // Shown straight away; used even if saving to the medication fails (then it is just not cached).
  const [aiLive, setAiLive] = useState<AiInfo | null>(null);

  const { data, loading, error, reload } = useFocusLoad(async () => {
    const medication = await getMedication(medicationId);
    if (!medication || medication.familyId !== familyId) return null;
    if (!isCaregiver && medication.memberId !== ownMember?.memberId) return null;

    const memberPromise: Promise<FamilyMember | null> =
      ownMember?.memberId === medication.memberId
        ? Promise.resolve(ownMember)
        : getFamilyMember(medication.memberId).catch(() => null);
    const logsPromise: Promise<MedicationDoseLog[]> = medication.hasDoseHistory
      ? getDoseLogs(medication.medicationId, medication.familyId, medication.memberId, 5)
      : Promise.resolve([]);
    const [member, logs] = await Promise.all([memberPromise, logsPromise]);
    return { medication, member, logs };
  }, [medicationId, familyId, isCaregiver, ownMember?.memberId]);

  const medication = data?.medication;
  const active = medication?.status === "active";
  // Medications with dose history can only be stopped (kept for the record); others can be deleted.
  const canDelete = !!medication && !medication.hasDoseHistory;
  const detailLine = medication ? describeMedicationLine(medication) : undefined;
  // Saved info wins; aiLive covers the moment between fetching and the reload.
  const purpose = medication?.purpose ?? aiLive?.purpose;
  const sideEffects = medication?.sideEffects ?? aiLive?.sideEffects;
  const aiSource = medication?.aiSource ?? aiLive?.source;

  /** FR5: only runs when the person asks. The result is cached on the medication, so it is fetched once. */
  async function handleGetInfo() {
    if (!medication) return;
    setAiLoading(true);
    setAiMissing(false);
    try {
      const result = await fetchMedicationInfo(medication.name);
      if (!result.found || !result.purpose) {
        setAiMissing(true);
        return;
      }
      const info: AiInfo = {
        purpose: result.purpose,
        sideEffects: result.sideEffects ?? [],
        source: result.source,
      };
      setAiLive(info);
      try {
        await saveMedicationAiInfo(medication.medicationId, info);
        reload();
      } catch {
        // Not cached (e.g. the rules do not allow this person to save); the info is still shown.
      }
    } catch (error: unknown) {
      toast.show("We could not get this information. Please try again.", "error");
      /* console.error("[Medication AI] Failed to fetch information:", error);

      const message =
        error instanceof Error
          ? error.message
          : "Unknown error occurred.";

      toast.show(message, "error"); */
    } finally {
      setAiLoading(false);
    }
  }

  async function handleConfirm() {
    if (!medication) return;
    setBusy(true);
    try {
      if (canDelete) await deleteMedication(medication.medicationId);
      else await stopMedication(medication.medicationId);
      await deleteRemindersForEntity(
        { familyId: medication.familyId, memberId: medication.memberId },
        "medication",
        medication.medicationId
      );
      toast.show(canDelete ? "Medication deleted." : "Medication stopped.");
      router.back();
    } catch (e) {
      toast.show(getServiceErrorMessage(e, "We could not do that. Please try again."), "error");
      setBusy(false);
      setConfirming(false);
    }
  }

  const footer =
    medication && active && isCaregiver ? (
      <View style={styles.footer}>
        <View style={styles.flex}>
          <Button
            label="Edit"
            variant="secondary"
            onPress={() =>
              router.push({ pathname: "/medication-form", params: { medicationId: medication.medicationId } })
            }
          />
        </View>
        <View style={styles.flex}>
          <Button
            label={canDelete ? "Delete" : "Stop"}
            variant="secondary"
            tone="danger"
            onPress={() => setConfirming(true)}
          />
        </View>
      </View>
    ) : undefined;

  return (
    <Screen edges={["bottom", "left", "right"]} footer={footer}>
      <Stack.Screen options={{ headerShown: true, title: "Medication details" }} />

      {loading ? (
        <ActivityIndicator accessibilityLabel="Loading medication" />
      ) : error ? (
        <>
          <Banner tone="error" message={error} />
          <Button label="Try again" variant="secondary" onPress={reload} />
        </>
      ) : !data || !medication ? (
        <Banner tone="error" message="This medication could not be found." />
      ) : (
        <>
          <View style={styles.heading}>
            <AppText variant="h2" header style={styles.center}>
              {`${medication.name}`}
            </AppText>
            {data.member && (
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

          {!active && (
            <AppText color="textSecondary" style={styles.center}>
              {medication.endDate
                ? `Stopped on ${formatDateShort(medication.endDate.toDate())}.`
                : "This medication was stopped."}
            </AppText>
          )}

          <Card style={styles.info}>
            {detailLine && <InfoRow icon="medical-outline" text={detailLine} />}
            <InfoRow icon="time-outline" text={`Scheduled: ${describeSchedule(medication.schedule)}`} />
            <InfoRow icon="calendar-outline" text={`Started: ${formatDateShort(medication.startDate.toDate())}`} />
          </Card>

          {medication.notes ? (
            <View style={styles.section}>
              <AppText variant="label" header>
                Notes
              </AppText>
              <AppText>{medication.notes}</AppText>
            </View>
          ) : null}

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <AppText variant="label" header>
                Purpose & side effects
              </AppText>
              {medication.purpose && (
                <View style={styles.row}>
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
              )}
            </View>

            {purpose ? (
              <>
                {aiSource && (
                  <AppText variant="caption" color="textSecondary">{`Source: ${aiSource}`}</AppText>
                )}
                <AppText>{purpose}</AppText>
                {sideEffects && sideEffects.length > 0 && (
                  <View style={styles.section}>
                    <AppText>Common side effects may include:</AppText>
                    {sideEffects.map((e) => (
                      <View key={e} style={styles.bullet} accessible accessibilityLabel={e}>
                        <AppText accessibilityElementsHidden importantForAccessibility="no">•</AppText>
                        <AppText style={styles.flex}>{e}</AppText>
                      </View>
                    ))}
                  </View>
                )}
                <View style={styles.row}>
                  <Ionicons
                    name="warning-outline"
                    size={iconSize.sm}
                    color={colors.warning}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                  <AppText variant="caption" color="warning" style={styles.flex}>
                    This is general information, not medical advice. Consult a doctor for guidance specific to your
                    condition.
                  </AppText>
                </View>
              </>
            ) : (
              <>
                <AppText color="textSecondary">
                  Purpose and side-effect information has not been loaded for this medication yet.
                </AppText>
                {aiMissing && (
                  <Banner
                    tone="error"
                    message="We couldn't find reliable information for this medication."
                  />
                )}
                <Button
                  label={aiMissing ? "Try again" : "Get information"}
                  variant="secondary"
                  icon="rocket-outline"
                  onPress={handleGetInfo}
                  loading={aiLoading}
                  accessibilityHint="Looks up general information from a trusted source. AI-assisted."
                />
              </>
            )}
          </View>

          <View style={styles.section}>
            <AppText variant="label" header>
              Recent history
            </AppText>
            {data.logs.length === 0 ? (
              <AppText color="textSecondary">No doses have been recorded yet.</AppText>
            ) : (
              data.logs.map((log) => <HistoryRow key={log.logId} log={log} />)
            )}
          </View>
        </>
      )}

      <ConfirmDialog
        visible={confirming}
        title={canDelete ? "Delete this medication?" : "Stop this medication?"}
        message={
          canDelete
            ? "This medication has no dose history. It will be removed and cannot be restored."
            : "It will no longer send reminders. Its dose history is kept."
        }
        confirmLabel={canDelete ? "Delete medication" : "Stop medication"}
        destructive
        loading={busy}
        onConfirm={handleConfirm}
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
  info: { gap: spacing.sm },
  bullet: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  section: { gap: spacing.sm },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  footer: { flexDirection: "row", gap: spacing.md },
});
