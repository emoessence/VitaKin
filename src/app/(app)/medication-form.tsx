//src/app/(app)/medication-form.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { DateField } from "@/components/DateField";
import { Screen } from "@/components/Screen";
import { Select } from "@/components/Select";
import { TextField } from "@/components/TextField";
import { useToast } from "@/components/Toast";
import { iconSize, spacing, touchTarget } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { getFamilyMembers } from "@/services/familyService";
import { createMedication, getMedication, updateMedication } from "@/services/medicationService";
import { replaceMedicationReminders } from "@/services/reminderService";
import type { FamilyMember } from "@/types/FamilyMember";
import type { Medication, MedicationForm } from "@/types/Medication";
import { dateToTimeString, timeStringToDate } from "@/utils/date";
import { getServiceErrorMessage } from "@/utils/family";
import {
  defaultTimes,
  DoseUnit,
  FOOD_OPTIONS,
  FORM_OPTIONS,
  formatDose,
  Frequency,
  FREQUENCY_OPTIONS,
  frequencyCount,
  frequencyFromCount,
  MAX_AMOUNT_PER_DOSE,
  parseDose,
  unitOptions,
  UNITS_BY_FORM,
} from "@/utils/medication";
import { validateName } from "@/utils/validation";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

function HeaderClose({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
      <Ionicons name="close" size={iconSize.lg} color={colors.textPrimary} />
    </Pressable>
  );
}

const minutesOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();

/**
 * One form for two cases:
 *  - add (no medicationId): optional ?memberId= preselects who it is for
 *  - edit (medicationId): caregiver edits an active medication; "for" is fixed
 */
export default function MedicationFormScreen() {
  const router = useRouter();
  const toast = useToast();
  const { familyContext } = useAuth();
  const { medicationId, memberId: presetMemberId } = useLocalSearchParams<{
    medicationId?: string;
    memberId?: string;
  }>();

  const familyId = familyContext?.family.familyId;
  const ownMember = familyContext?.ownMember;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";
  const editing = !!medicationId;
  const allowed = !!familyId && (editing ? isCaregiver : true);
  
  const startOfToday = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  };

  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [existing, setExisting] = useState<Medication | null>(null);

  const [memberId, setMemberId] = useState<string | null>(
    isCaregiver ? (presetMemberId ?? null) : (ownMember?.memberId ?? null)
  );
  const [name, setName] = useState("");
  //const [dosage, setDosage] = useState("");
  const [form, setForm] = useState<MedicationForm>("tablet");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<DoseUnit>("tablet"); 
  const [strength, setStrength] = useState("");
  const [frequency, setFrequency] = useState<Frequency>("twice");
  const [times, setTimes] = useState<Date[]>(defaultTimes("twice"));
  const [food, setFood] = useState<string | null>("After food");
  const [startDate, setStartDate] = useState<Date | null>(startOfToday);
  const [notes, setNotes] = useState("");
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
        let med: Medication | null = null;
        if (medicationId) {
          med = await getMedication(medicationId);
          if (!med || med.familyId !== familyId) {
            if (active) setBlocked("This medication could not be found.");
            return;
          }
          if (med.status === "stopped") {
            if (active) setBlocked("A stopped medication cannot be edited.");
            return;
          }
        }
        if (!active) return;
        setMembers(list);
        if (med) {
          const sorted = [...med.schedule.times].sort();
          const medForm = med.form ?? "tablet";
          const parsed = parseDose(med.dosage);
          setExisting(med);
          setMemberId(med.memberId);
          setName(med.name);
          //setDosage(med.dosage);
          setForm(medForm);
          if (parsed && UNITS_BY_FORM[medForm].includes(parsed.unit)) {
            setAmount(parsed.amount);
            setUnit(parsed.unit);
            setStrength(med.strength ?? "");
          } else {
            // Older entry such as "500mg": that is a strength, not an amount per dose.
            // Leave the amount empty so the person confirms what they actually take each time.
            setAmount("");
            setUnit(UNITS_BY_FORM[medForm][0]);
            setStrength(med.strength ?? med.dosage);
          }
          //setAmount(parsed?.amount ?? "");
          //setUnit(parsed?.unit ?? UNITS_BY_FORM[med.form ?? "tablet"][0]);
          setFrequency(frequencyFromCount(sorted.length));
          setTimes(sorted.slice(0, 4).map((t) => timeStringToDate(t)));
          setFood(med.instructions ?? null);
          setStartDate(med.startDate.toDate());
          setNotes(med.notes ?? "");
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
  }, [familyId, medicationId, isCaregiver, allowed]);

  const memberOptions = useMemo(
    () =>
      members.map((m) => ({
        value: m.memberId,
        label: m.memberId === ownMember?.memberId ? `${m.name} (you)` : m.name,
      })),
    [members, ownMember?.memberId]
  );

  // Keep a food timing that is not in the standard list (e.g. older data) selectable.
  const foodOptions = useMemo(
    () => (food && !FOOD_OPTIONS.some((o) => o.value === food) ? [{ value: food, label: food }, ...FOOD_OPTIONS] : FOOD_OPTIONS),
    [food]
  );

  //clear field errors live
  const clearError = (key: string) =>
  setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  const clearTimeErrors = () =>
  setErrors((e) => ({ ...e, time0: undefined, time1: undefined, time2: undefined, time3: undefined }));

  function changeForm(next: MedicationForm) {
    setForm(next);
    // Keep the unit if it still makes sense for this form; otherwise use the form's default.
    setUnit((prev) => (UNITS_BY_FORM[next].includes(prev) ? prev : UNITS_BY_FORM[next][0]));
  }

  function changeFrequency(next: Frequency) {
    setFrequency(next);
    // Keep times already chosen; fill any new slots with the defaults.
    setTimes((prev) => defaultTimes(next).map((fallback, i) => prev[i] ?? fallback));
    clearTimeErrors();
  }

  function changeTime(index: number, date: Date) {
    setTimes((prev) => prev.map((t, i) => (i === index ? date : t)));
    clearTimeErrors();
  }

  async function handleSave() {
    if (!familyId) return;
    const count = frequencyCount(frequency);
    const activeTimes = times.slice(0, count);
    const amountNumber = Number(amount.trim().replace(",", "."))
    const amountValid = amount.trim() !== "" && Number.isFinite(amountNumber) && amountNumber > 0 && amountNumber <= MAX_AMOUNT_PER_DOSE[unit];

    const next: Record<string, string | undefined> = {
      member: memberId ? undefined : "Choose who this is for.",
      name: validateName(name) ? "Enter the medication name." : undefined,
      //dosage: dosage.trim() ? undefined : "Enter the dosage, like 500mg.",
      //dosage: Number.isFinite(amountNumber) && amountNumber > 0 ? undefined : "Enter an amount, like 1 or 500.",
      dosage: amountValid
        ? undefined
        : amountNumber > MAX_AMOUNT_PER_DOSE[unit]
          ? `Maximum ${MAX_AMOUNT_PER_DOSE[unit]} ${unit}.`
          : "Enter how much to take, like 1 or 2.",
      startDate: startDate ? undefined : "Choose a start date.",
    };
    activeTimes.forEach((t, i) => {
      if (activeTimes.findIndex((o) => minutesOfDay(o) === minutesOfDay(t)) !== i) {
        next[`time${i}`] = "Choose a different time from the one above.";
      }
    });
    setErrors(next);
    setFormError(null);
    if (Object.values(next).some(Boolean) || !memberId || !startDate) return;

    const dosage = formatDose(amountNumber, unit);
    const schedule = {
      times: activeTimes.map(dateToTimeString).sort(),
      // Weekday schedules are not editable here yet, so keep any that already exist.
      ...(existing?.schedule.daysOfWeek ? { daysOfWeek: existing.schedule.daysOfWeek } : {}),
    };

    setSaving(true);
    try {
      let remindersFailed = false;
      if (existing) {
        await updateMedication(existing.medicationId, {
          name,
          dosage,
          strength, // empty string clears it
          form,
          instructions: food ?? "",
          notes,
          schedule,
          startDate,
        });
        const updated = await getMedication(existing.medicationId);
        if (updated) {
          await replaceMedicationReminders(updated).catch(() => {
            remindersFailed = true;
          });
        }
      } else {
        const created = await createMedication({
          familyId,
          memberId,
          name,
          dosage,
          strength,
          form,
          instructions: food ?? undefined,
          notes,
          schedule,
          startDate,
        });
        await replaceMedicationReminders(created).catch(() => {
          remindersFailed = true;
        });
      }

      if (remindersFailed) {
        toast.show("Saved, but reminders could not be set. Open the medication and save again.", "error");
      } else {
        toast.show(existing ? "Changes saved." : `${name.trim()} was added.`);
      }
      router.back();
    } catch (error) {
      setFormError(getServiceErrorMessage(error, "We could not save this. Please try again."));
      setSaving(false);
    }
  }

  const title = editing ? "Edit medication" : "Add medication";
  const unitChoices = unitOptions(form);
  const count = frequencyCount(frequency);
  const editingMemberName = members.find((m) => m.memberId === memberId)?.name;

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title,
          headerLeft: editing ? undefined : () => <HeaderClose onPress={() => router.back()} />,
        }}
      />

      {!allowed ? (
        <Banner tone="error" message="Only caregivers can edit medications." />
      ) : blocked ? (
        <Banner tone="error" message={blocked} />
      ) : !ready ? null : (
        <>
          {formError && <Banner tone="error" message={formError} />}

          {isCaregiver &&
            (editing ? (
              <View style={styles.readOnly}>
                <AppText variant="label">For</AppText>
                <AppText>{editingMemberName ?? "Family member"}</AppText>
              </View>
            ) : (
              <Select
                label="For"
                placeholder="Choose family member"
                options={memberOptions}
                value={memberId}
                onChange={(v) => { setMemberId(v); clearError("member"); }}
                error={errors.member}
              />
            ))}

          <TextField
            label="Medication name"
            //placeholder="e.g. Metformin"
            value={name}
            onChangeText={(v) => { setName(v); clearError("name"); }}
            autoCapitalize="words"
            autoComplete="off"
            error={errors.name}
          />

          {/* <View style={styles.pair}>
            <View style={styles.half}>
              <TextField
                label="Dosage"
                //placeholder="e.g. 500mg"
                value={dosage}
                onChangeText={(v) => { setDosage(v); clearError("dosage"); }}
                autoCapitalize="none"
                autoComplete="off"
                error={errors.dosage}
              />
            </View>
            <View style={styles.half}>
              <Select label="Form" options={FORM_OPTIONS} value={form} onChange={setForm} />
            </View>
          </View> */}

          <Select label="Form" options={FORM_OPTIONS} value={form} onChange={changeForm} />

          {/* <View style={styles.pair}>
            <View style={styles.half}>
              <TextField
                label="Amount per dose"
                placeholder="e.g. 1"
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                autoComplete="off"
                error={errors.dosage}
              />
            </View>
            <View style={styles.half}>
              <Select label="Unit" options={unitOptions(form)} value={unit} onChange={setUnit} />
            </View>
          </View> */}

          <View style={styles.pair}>
            <View style={styles.half}>
              <TextField
                label="How much each time?"
                //placeholder="1"
                value={amount}
                onChangeText={(v) => {
                  setAmount(v);
                  clearError("dosage");
                }}
                keyboardType="decimal-pad"
                autoComplete="off"
                error={errors.dosage}
              />
            </View>
            <View style={styles.half}>
              {unitChoices.length > 1 ? (
                <Select label="Unit" options={unitChoices} value={unit} onChange={setUnit} />
              ) : (
                <View style={styles.readOnly}>
                  <AppText variant="label">Unit</AppText>
                  <AppText>{unitChoices[0].label}</AppText>
                </View>
              )}
            </View>
          </View>

          <Select label="Frequency" options={FREQUENCY_OPTIONS} value={frequency} onChange={changeFrequency} />

          {times.slice(0, count).map((t, i) => (
            <DateField
              key={i}
              mode="time"
              label={count === 1 ? "Time" : `Time ${i + 1}`}
              value={t}
              onChange={(date) => changeTime(i, date)}
              error={errors[`time${i}`]}
            />
          ))}

          <Select
            label="With food?"
            placeholder="Choose"
            options={foodOptions}
            value={food}
            onChange={setFood}
          />

          <DateField
            label="Start date"
            //placeholder="Select start date"
            allowFuture
            value={startDate}
            onChange={(d) => { setStartDate(d); clearError("startDate"); }}
            error={errors.startDate}
          />

          <TextField
            label="Notes (optional)"
            //placeholder="e.g. Take with a full glass of water"
            value={notes}
            onChangeText={setNotes}
            multiline
            textAlignVertical="top"
          />

          <Button label={editing ? "Save Changes" : "Save Medication"} onPress={handleSave} loading={saving} />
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
