//src/app/(app)/appointment/[appointmentId].tsx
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
import { cancelAppointment, getAppointment } from "@/services/appointmentService";
import { getFamilyMember } from "@/services/familyService";
import { deleteRemindersForEntity, getRemindersForEntity } from "@/services/reminderService";
import type { FamilyMember } from "@/types/FamilyMember";
import { describeReminder, formatWhen, reminderOffsetOf } from "@/utils/appointment";
import { getServiceErrorMessage } from "@/utils/family";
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

export default function AppointmentDetailScreen() {
  const router = useRouter();
  const toast = useToast();
  const { user, familyContext } = useAuth();
  const { appointmentId } = useLocalSearchParams<{ appointmentId: string }>();
  const familyId = familyContext?.family.familyId;
  const ownMember = familyContext?.ownMember;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const { data, loading, error, reload } = useFocusLoad(async () => {
    const appointment = await getAppointment(appointmentId);
    if (!appointment || appointment.familyId !== familyId) return null;
    if (!isCaregiver && appointment.memberId !== ownMember?.memberId) return null;

    const memberPromise: Promise<FamilyMember | null> =
      ownMember?.memberId === appointment.memberId
        ? Promise.resolve(ownMember)
        : getFamilyMember(appointment.memberId).catch(() => null);
    const remindersPromise = getRemindersForEntity(
      { familyId: appointment.familyId, memberId: appointment.memberId },
      "appointment",
      appointment.appointmentId
    ).catch(() => []);
    const [member, reminders] = await Promise.all([memberPromise, remindersPromise]);
    return { appointment, member, reminderOffset: reminderOffsetOf(reminders) };
  }, [appointmentId, familyId, isCaregiver, ownMember?.memberId]);

  const appointment = data?.appointment;
  const upcoming = appointment?.status === "upcoming";

  async function handleCancel() {
    if (!appointment) return;
    setBusy(true);
    try {
      await cancelAppointment(appointment.appointmentId);
      await deleteRemindersForEntity(
        { familyId: appointment.familyId, memberId: appointment.memberId },
        "appointment",
        appointment.appointmentId
      );
      toast.show("Appointment cancelled.");
      router.back();
    } catch (e) {
      toast.show(getServiceErrorMessage(e, "We could not do that. Please try again."), "error");
      setBusy(false);
      setConfirming(false);
    }
  }

  const footer =
    appointment && upcoming ? (
      <View style={styles.footer}>
        <View style={styles.flex}>
          <Button
            label="Edit"
            variant="secondary"
            onPress={() =>
              router.push({ pathname: "/appointment-form", params: { appointmentId: appointment.appointmentId } })
            }
          />
        </View>
        <View style={styles.flex}>
          <Button label="Cancel" variant="secondary" tone="danger" onPress={() => setConfirming(true)} />
        </View>
      </View>
    ) : undefined;

  return (
    <Screen edges={["bottom", "left", "right"]} footer={footer}>
      <Stack.Screen options={{ headerShown: true, title: "Appointment details" }} />

      {loading ? (
        <ActivityIndicator accessibilityLabel="Loading appointment" />
      ) : error ? (
        <>
          <Banner tone="error" message={error} />
          <Button label="Try again" variant="secondary" onPress={reload} />
        </>
      ) : !data || !appointment ? (
        <Banner tone="error" message="This appointment could not be found." />
      ) : (
        <>
          <View style={styles.heading}>
            <AppText variant="h2" header style={styles.center}>
              {appointment.title}
            </AppText>
            {isCaregiver && data.member && (
              <View style={styles.row}>
                <Avatar id={data.member.memberId} name={data.member.name} size={24} photoUrl={data.member.photoUrl} />
                <AppText variant="label">
                  {data.member.memberId === ownMember?.memberId ? "You" : data.member.name}
                </AppText>
              </View>
            )}
          </View>

          {!upcoming && (
            <AppText color="textSecondary" style={styles.center}>
              {appointment.status === "cancelled"
                ? "This appointment was cancelled."
                : "This appointment was completed."}
            </AppText>
          )}

          <Card style={styles.info}>
            <InfoRow icon="time-outline" text={formatWhen(appointment.scheduledAt.toDate())} />
            {appointment.location ? <InfoRow icon="location-outline" text={appointment.location} /> : null}
            {data.reminderOffset !== undefined && upcoming && (
              <InfoRow
                icon="notifications-outline"
                text={`Reminder: ${describeReminder(data.reminderOffset)}`}
              />
            )}
          </Card>

          {appointment.createdBy ? (
            <AppText variant="caption" color="textSecondary" style={styles.addedBy}>
              {`Added by: ${appointment.createdBy === user?.userId ? "You" : (appointment.createdByName ?? "A family member")}`}
            </AppText>
          ) : null}

          {appointment.notes ? (
            <View style={styles.section}>
              <AppText variant="label" header>
                Notes
              </AppText>
              <AppText>{appointment.notes}</AppText>
            </View>
          ) : null}
        </>
      )}

      <ConfirmDialog
        visible={confirming}
        title="Cancel this appointment?"
        message="It will be marked as cancelled and its reminders will be removed."
        confirmLabel="Cancel appointment"
        cancelLabel="Keep appointment"
        destructive
        loading={busy}
        onConfirm={handleCancel}
        onCancel={() => setConfirming(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  addedBy: { textAlign: "right" },
  heading: { alignItems: "center", gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  info: { gap: spacing.sm },
  section: { gap: spacing.sm },
  footer: { flexDirection: "row", gap: spacing.md },
});
