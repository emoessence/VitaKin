//src/app/(app)/appointment-form.tsx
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
import {
  createAppointment,
  getAppointment,
  updateAppointment,
} from "@/services/appointmentService";
import { getFamilyMembers } from "@/services/familyService";
import { getRemindersForEntity, replaceAppointmentReminders } from "@/services/reminderService";
import type { Appointment, AppointmentType } from "@/types/Appointment";
import type { FamilyMember } from "@/types/FamilyMember";
import {
  combineDateAndTime,
  DEFAULT_REMINDER,
  describeReminder,
  REMINDER_OPTIONS,
  reminderOffsetOf,
} from "@/utils/appointment";
import { getServiceErrorMessage } from "@/utils/family";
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

/**
 * One form for two cases:
 *  - add (no appointmentId): optional ?memberId= preselects who it is for.
 *    ?title=, ?type= and ?source=ai_suggested prefill it from an accepted AI suggestion (FR10).
 *  - edit (appointmentId): edits an upcoming appointment (caregivers: anyone's; dependents: their own); "for" is fixed
 */
export default function AppointmentFormScreen() {
  const router = useRouter();
  const toast = useToast();
  const { user, familyContext } = useAuth();
  const {
    /* appointmentId,
    memberId: presetMemberId,
    title: presetTitle,
    type: presetType,
    source: presetSource, */
    appointmentId,
    memberId: presetMemberId,
    title: presetTitle,
    type: presetType,
    source: presetSource,
    guidelineId: presetGuidelineId,
    doseNumber: presetDoseNumber,
  } = useLocalSearchParams<{
    appointmentId?: string;
    memberId?: string;
    title?: string;
    type?: string;
    source?: string;
    guidelineId?: string;
    doseNumber?: string;
  }>();

  const familyId = familyContext?.family.familyId;
  const ownMember = familyContext?.ownMember;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";
  const editing = !!appointmentId;
  const allowed = !!familyId;

  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [existing, setExisting] = useState<Appointment | null>(null);

  const [memberId, setMemberId] = useState<string | null>(
    isCaregiver ? (presetMemberId ?? null) : (ownMember?.memberId ?? null)
  );
  const [title, setTitle] = useState(presetTitle ?? "");
  const [date, setDate] = useState<Date | null>(null);
  const [time, setTime] = useState<Date | null>(null);
  const [location, setLocation] = useState("");
  const [remind, setRemind] = useState<string>(DEFAULT_REMINDER);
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
        let appt: Appointment | null = null;
        let offset: number | undefined;
        if (appointmentId) {
          appt = await getAppointment(appointmentId);
          if (!appt || appt.familyId !== familyId) {
            if (active) setBlocked("This appointment could not be found.");
            return;
          }
          if (!isCaregiver && appt.memberId !== ownMember?.memberId) {
            if (active) setBlocked("You can only edit your own appointments.");
            return;
          }
          if (appt.status !== "upcoming") {
            if (active) setBlocked("A cancelled or completed appointment cannot be edited.");
            return;
          }
          const reminders = await getRemindersForEntity(
            { familyId: appt.familyId, memberId: appt.memberId },
            "appointment",
            appt.appointmentId
          ).catch(() => []);
          offset = reminderOffsetOf(reminders);
        }
        if (!active) return;
        setMembers(list);
        if (appt) {
          const at = appt.scheduledAt.toDate();
          setExisting(appt);
          setMemberId(appt.memberId);
          setTitle(appt.title);
          setDate(at);
          setTime(at);
          setLocation(appt.location ?? "");
          setNotes(appt.notes ?? "");
          setRemind(offset === undefined ? "none" : String(offset));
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
  }, [familyId, appointmentId, isCaregiver, allowed]);

  const memberOptions = useMemo(
    () =>
      members.map((m) => ({
        value: m.memberId,
        label: m.memberId === ownMember?.memberId ? `${m.name} (you)` : m.name,
      })),
    [members, ownMember?.memberId]
  );

  // Keep a reminder offset that is not in the standard list selectable.
  const reminderOptions = useMemo(
    () =>
      remind !== "none" && !REMINDER_OPTIONS.some((o) => o.value === remind)
        ? [...REMINDER_OPTIONS, { value: remind, label: describeReminder(Number(remind)) }]
        : REMINDER_OPTIONS,
    [remind]
  );

  //clear field errors live
  const clearError = (key: string) =>
  setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

  async function handleSave() {
    if (!familyId || !user) return;

    const next: Record<string, string | undefined> = {
      member: memberId ? undefined : "Choose who this is for.",
      title: title.trim() ? undefined : "Enter a title, like Dental check-up.",
      date: date ? undefined : "Choose a date.",
      time: time ? undefined : "Choose a time.",
    };
    const scheduledAt = date && time ? combineDateAndTime(date, time) : null;
    const changed = !existing || (scheduledAt && scheduledAt.getTime() !== existing.scheduledAt.toMillis());
    if (scheduledAt && changed && scheduledAt.getTime() <= Date.now()) {
      next.time = "Choose a time in the future.";
    }
    setErrors(next);
    setFormError(null);
    if (Object.values(next).some(Boolean) || !memberId || !scheduledAt) return;

    const offsets = remind === "none" ? [] : [Number(remind)];

    setSaving(true);
    try {
      let remindersFailed = false;
      let saved: Appointment | null;
      if (existing) {
        await updateAppointment(existing.appointmentId, {
          title,
          scheduledAt,
          location, // empty string clears it
          notes,
        });
        saved = await getAppointment(existing.appointmentId);
      } else {
        const type: AppointmentType = presetType === "vaccination" ? "vaccination" : "appointment";
        saved = await createAppointment({
          familyId,
          memberId,
          type,
          title,
          scheduledAt,
          location,
          notes,
          source: presetSource === "ai_suggested" ? "ai_suggested" : "manual",
          guidelineId: presetSource === "ai_suggested" ? presetGuidelineId : undefined,
          doseNumber:
            presetSource === "ai_suggested" && Number(presetDoseNumber) > 0 ? Number(presetDoseNumber) : undefined,
          createdBy: user.userId,
          createdByName: ownMember?.name ?? "",
        });
      }
      if (saved) {
        await replaceAppointmentReminders(saved, offsets).catch(() => {
          remindersFailed = true;
        });
      }

      const reminderPassed = offsets.length > 0 && scheduledAt.getTime() - offsets[0] * 60_000 <= Date.now();
      if (remindersFailed) {
        toast.show("Saved, but reminders could not be set. Open the appointment and save again.", "error");
      } else if (reminderPassed) {
        toast.show("Saved. That reminder time has already passed, so no reminder was set.", "info");
      } else {
        toast.show(existing ? "Changes saved." : `${title.trim()} was added.`);
      }
      router.back();
    } catch (error) {
      setFormError(getServiceErrorMessage(error, "We could not save this. Please try again."));
      setSaving(false);
    }
  }

  const screenTitle = editing ? "Edit appointment" : "Add appointment";
  const editingMemberName = members.find((m) => m.memberId === memberId)?.name;

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: screenTitle,
          headerLeft: editing ? undefined : () => <HeaderClose onPress={() => router.back()} />,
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
            label="Title"
            //placeholder="Medical appointment"
            value={title}
            onChangeText={(v) => { setTitle(v); clearError("title"); }}
            autoCapitalize="sentences"
            autoComplete="off"
            error={errors.title}
          />

          <DateField
            label="Date"
            placeholder="Select date"
            allowFuture
            value={date}
            onChange={setDate}
            error={errors.date}
          />

          <DateField
            label="Time"
            mode="time"
            value={time}
            onChange={setTime}
            error={errors.time}
          />

          <TextField
            label="Location (optional)"
            //placeholder="Sunway Medical Centre"
            value={location}
            onChangeText={setLocation}
            autoCapitalize="words"
            autoComplete="off"
          />

          <Select label="Remind me" options={reminderOptions} value={remind} onChange={setRemind} />

          <TextField
            label="Notes (optional)"
            //placeholder="Bring results"
            value={notes}
            onChangeText={setNotes}
            multiline
            textAlignVertical="top"
          />

          <Button
            label={editing ? "Save Changes" : "Save Appointment"}
            onPress={handleSave}
            loading={saving}
          />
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
});
