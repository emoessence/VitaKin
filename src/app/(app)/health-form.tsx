//src/app/(app)/health-form.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import type { Option } from "@/components/OptionGroup";
import { Screen } from "@/components/Screen";
import { Select } from "@/components/Select";
import { TextField } from "@/components/TextField";
import { useToast } from "@/components/Toast";
import { iconSize, spacing, touchTarget } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { getFamilyMembers } from "@/services/familyService";
import {
  createHealthRecord,
  CreateHealthRecordInput,
  getHealthRecord,
  isRecordEditable,
  updateHealthRecord,
  UpdateHealthRecordInput,
} from "@/services/healthService";
import type { FamilyMember } from "@/types/FamilyMember";
import type { HealthIndicatorType, HealthRecord } from "@/types/HealthRecord";
import { getServiceErrorMessage } from "@/utils/family";
import { INDICATOR_LABELS, INDICATOR_ORDER } from "@/utils/health";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

type GlucoseUnit = "mmol/L" | "mg/dL";

const INDICATOR_OPTIONS: Option<HealthIndicatorType>[] = INDICATOR_ORDER.map((value) => ({
  value,
  label: INDICATOR_LABELS[value],
}));

const UNIT_OPTIONS: Option<GlucoseUnit>[] = [
  { value: "mmol/L", label: "mmol/L" },
  { value: "mg/dL", label: "mg/dL" },
];

function HeaderClose({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
      <Ionicons name="close" size={iconSize.lg} color={colors.textPrimary} />
    </Pressable>
  );
}

/** Accepts "5.6" or "5,6". Returns null for empty, non-numeric or non-positive input. */
function parsePositive(text: string): number | null {
  /* const n = Number(text.trim().replace(",", "."));
  return text.trim() !== "" && Number.isFinite(n) && n > 0 ? n : null; */
  const normalized = text.trim().replace(",", ".");

  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }

  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * One form for two cases (Figma "Log reading" / "Edit reading"):
 *  - add (no recordId): optional ?memberId= and ?type= preselect the fields
 *  - edit (recordId): only today's readings; "For" and "Indicator" are fixed because
 *    updateHealthRecord cannot move a reading to another member or indicator
 */
export default function HealthFormScreen() {
  const router = useRouter();
  const toast = useToast();
  const { familyContext } = useAuth();
  const { recordId, memberId: presetMemberId, type: presetType } = useLocalSearchParams<{
    recordId?: string;
    memberId?: string;
    type?: string;
  }>();

  const familyId = familyContext?.family.familyId;
  const ownMember = familyContext?.ownMember;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";
  const editing = !!recordId;
  const allowed = !!familyId;

  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [existing, setExisting] = useState<HealthRecord | null>(null);

  const [memberId, setMemberId] = useState<string | null>(
    isCaregiver ? (presetMemberId ?? null) : (ownMember?.memberId ?? null)
  );
  const [type, setType] = useState<HealthIndicatorType>(
    INDICATOR_ORDER.find((t) => t === presetType) ?? "bloodPressure"
  );
  const [systolic, setSystolic] = useState("");
  const [diastolic, setDiastolic] = useState("");
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState<GlucoseUnit>("mmol/L");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!allowed || !familyId) {
      setReady(true);
      return;
    }
    let active = true;
    (async () => {
      try {
        const list = isCaregiver ? await getFamilyMembers(familyId) : ownMember ? [ownMember] : [];
        let record: HealthRecord | null = null;
        if (recordId) {
          record = await getHealthRecord(recordId);
          if (!record || record.familyId !== familyId) {
            if (active) setBlocked("This reading could not be found.");
            return;
          }
          if (!isCaregiver && record.memberId !== ownMember?.memberId) {
            if (active) setBlocked("You can only edit your own readings.");
            return;
          }
          if (!isRecordEditable(record)) {
            if (active) setBlocked("Only readings from today can be edited.");
            return;
          }
        }
        if (!active) return;
        setMembers(list);
        if (record) {
          setExisting(record);
          setMemberId(record.memberId);
          setType(record.type);
          if (record.type === "bloodPressure") {
            setSystolic(String(record.systolic));
            setDiastolic(String(record.diastolic));
          } else {
            setValue(String(record.value));
            if (record.type === "bloodGlucose") setUnit(record.unit);
          }
        }
      } catch {
        if (active) setBlocked("We could not load this. Check your connection and try again.");
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
    // ownMember is read once on load; re-running would overwrite what the user has typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familyId, recordId, isCaregiver, allowed]);

  const memberOptions = useMemo(
    () =>
      members.map((m) => ({
        value: m.memberId,
        label: m.memberId === ownMember?.memberId ? `${m.name} (you)` : m.name,
      })),
    [members, ownMember?.memberId]
  );

  function handleTypeChange(nextType: HealthIndicatorType) {
    setType(nextType);
    setSystolic("");
    setDiastolic("");
    setValue("");
    setErrors({});
    setFormError(null);
  }

  async function handleSave() {
    if (!familyId) return;
    const s = parsePositive(systolic);
    const d = parsePositive(diastolic);
    const v = parsePositive(value);

    const next: Record<string, string | undefined> = {
      member: memberId ? undefined : "Choose who this is for.",
    };
    if (type === "bloodPressure") {
      if (s === null) next.systolic = "Enter a number, like 120.";
      if (d === null) next.diastolic = "Enter a number, like 80.";
      if (s !== null && d !== null && s <= d) next.systolic = "Systolic must be higher than diastolic.";
    } else if (v === null) {
      next.value = type === "heartRate" ? "Enter a number, like 72." : "Enter a number, like 5.6.";
    }
    setErrors(next);
    setFormError(null);
    if (Object.values(next).some(Boolean) || !memberId) return;

    let create: CreateHealthRecordInput | null = null;
    let update: UpdateHealthRecordInput | null = null;
    const base = { familyId, memberId };
    if (type === "bloodPressure" && s !== null && d !== null) {
      create = { ...base, type, systolic: s, diastolic: d };
      update = { type, systolic: s, diastolic: d };
    } else if (type === "heartRate" && v !== null) {
      create = { ...base, type, value: v };
      update = { type, value: v };
    } else if (type === "bloodGlucose" && v !== null) {
      create = { ...base, type, value: v, unit };
      update = { type, value: v, unit };
    }
    if (!create || !update) return;

    setSaving(true);
    try {
      if (existing) await updateHealthRecord(existing.recordId, update);
      else await createHealthRecord(create);
      toast.show(existing ? "Changes saved." : `${INDICATOR_LABELS[type]} reading saved.`);
      router.back();
    } catch (error) {
      setFormError(getServiceErrorMessage(error, "We could not save this. Please try again."));
      setSaving(false);
    }
  }

  const memberName = members.find((m) => m.memberId === memberId)?.name;
  const numberKeyboard = type === "bloodGlucose" ? "decimal-pad" : "number-pad";

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: editing ? "Edit reading" : "Log reading",
          // Figma: Log reading has a back arrow, Edit reading has a close (X).
          headerLeft: editing ? () => <HeaderClose onPress={() => router.back()} /> : undefined,
        }}
      />

      {!allowed ? (
        <Banner tone="error" message="Your family group could not be loaded." />
      ) : blocked ? (
        <Banner tone="error" message={blocked} />
      ) : !ready ? null : (
        <>
          {formError && <Banner tone="error" message={formError} />}

          {isCaregiver &&
            (editing ? (
              <View style={styles.readOnly}>
                <AppText variant="label">For</AppText>
                <AppText>{memberName ?? "Family member"}</AppText>
              </View>
            ) : (
              <Select
                label="For"
                placeholder="Choose family member"
                options={memberOptions}
                value={memberId}
                onChange={setMemberId}
                error={errors.member}
              />
            ))}

          {editing ? (
            <View style={styles.readOnly}>
              <AppText variant="label">Indicator</AppText>
              <AppText>{INDICATOR_LABELS[type]}</AppText>
            </View>
          ) : (
            <Select label="Indicator" options={INDICATOR_OPTIONS} value={type} onChange={handleTypeChange} />
          )}

          {type === "bloodPressure" ? (
            <View style={styles.pair}>
              <View style={styles.half}>
                <TextField
                  label="Systolic (mmHg)"
                  //placeholder="120"
                  value={systolic}
                  onChangeText={setSystolic}
                  keyboardType={numberKeyboard}
                  autoComplete="off"
                  error={errors.systolic}
                />
              </View>
              <View style={styles.half}>
                <TextField
                  label="Diastolic (mmHg)"
                  //placeholder="80"
                  value={diastolic}
                  onChangeText={setDiastolic}
                  keyboardType={numberKeyboard}
                  autoComplete="off"
                  error={errors.diastolic}
                />
              </View>
            </View>
          ) : (
            <>
              <TextField
                label={type === "heartRate" ? "Heart rate (bpm)" : "Blood glucose"}
                //placeholder={type === "heartRate" ? "72" : "5.6"}
                value={value}
                onChangeText={setValue}
                keyboardType={numberKeyboard}
                autoComplete="off"
                error={errors.value}
              />
              {type === "bloodGlucose" && (
                <Select label="Unit" options={UNIT_OPTIONS} value={unit} onChange={setUnit} />
              )}
            </>
          )}

          <Button label={editing ? "Save Changes" : "Save Reading"} onPress={handleSave} loading={saving} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  close: {
    width: touchTarget.min,
    height: touchTarget.min,
    alignItems: "center",
    justifyContent: "center",
  },
  readOnly: { gap: spacing.xs },
  pair: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  half: { flexGrow: 1, flexBasis: 140 },
});
