//src/app/(app)/(tabs)/appointment.tsx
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
import {
  cancelAppointment,
  getAppointmentsForFamily,
  getAppointmentsForMember,
} from "@/services/appointmentService";
import { FamilyContext, getFamilyMembers } from "@/services/familyService";
import { deleteRemindersForEntity, getRemindersForEntity } from "@/services/reminderService";
import type { Appointment, AppointmentType } from "@/types/Appointment";
import type { FamilyMember } from "@/types/FamilyMember";
import { formatWhen } from "@/utils/appointment";
import { firstName } from "@/utils/family";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from "react-native";

interface AppointmentItem {
  appointment: Appointment;
  hasReminder: boolean;
}

interface Suggestion {
  key: string;
  memberId: string;
  /** e.g. "This week" */
  when: string;
  /** e.g. "Flu vaccination" */
  title: string;
  type: AppointmentType;
}

interface AppointmentData {
  members: FamilyMember[];
  hasAppointments: boolean;
  today: AppointmentItem[];
  upcoming: AppointmentItem[];
}

const EMPTY: AppointmentData = { members: [], hasAppointments: false, today: [], upcoming: [] };

/**
 * TODO (FR10): fill from the AI Assistance Module once it exists (Cloud Function).
 * Until then the Suggested section stays hidden. Same stub as the Home screen.
 */
const suggestions: Suggestion[] = [];

async function loadAppointments(ctx: FamilyContext | null): Promise<AppointmentData> {
  if (!ctx) return EMPTY;
  const { family, access, ownMember } = ctx;
  const familyId = family.familyId;
  const isCaregiver = access.accessRole === "caregiver";
  const ownId = ownMember?.memberId;
  if (!isCaregiver && !ownId) return EMPTY;

  // Dependents may only read their own data (security rules), so they use the single-member query.
  const [members, appointments] = await Promise.all([
    isCaregiver ? getFamilyMembers(familyId) : Promise.resolve(ownMember ? [ownMember] : []),
    isCaregiver
      ? getAppointmentsForFamily(familyId, "upcoming")
      : getAppointmentsForMember(familyId, ownId as string, "upcoming"),
  ]);

  // A failed reminder lookup only hides the "Reminder set" label; it must not hide the appointment.
  const items: AppointmentItem[] = await Promise.all(
    appointments.map(async (appointment) => {
      const reminders = await getRemindersForEntity(
        { familyId: appointment.familyId, memberId: appointment.memberId },
        "appointment",
        appointment.appointmentId
      ).catch(() => []);
      return { appointment, hasReminder: reminders.some((r) => r.isEnabled) };
    })
  );

  const tomorrow = new Date();
  tomorrow.setHours(0, 0, 0, 0);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dayStart = new Date(tomorrow);
  dayStart.setDate(dayStart.getDate() - 1);

  const today: AppointmentItem[] = [];
  const upcoming: AppointmentItem[] = [];
  for (const item of items) {
    const at = item.appointment.scheduledAt.toMillis();
    if (at >= tomorrow.getTime()) upcoming.push(item);
    else if (at >= dayStart.getTime()) today.push(item);
  }

  // Own profile last, like the Figma strip (Mum, Dad, Sister, Me).
  const sortedMembers = [...members].sort((a, b) => {
    if (a.memberId === ownId) return 1;
    if (b.memberId === ownId) return -1;
    return a.name.localeCompare(b.name);
  });

  return { members: sortedMembers, hasAppointments: items.length > 0, today, upcoming };
}

function WhoRow({ name, photoUrl }: { name?: string; photoUrl?: string }) {
  return (
    <View style={styles.who}>
      {name ? (
        <>
          <Avatar name={name} size={24} photoUrl={photoUrl} />
          <AppText variant="caption">{name}</AppText>
        </>
      ) : null}
    </View>
  );
}

function MenuButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.menu}
    >
      <Ionicons name="ellipsis-vertical" size={iconSize.md} color={colors.textPrimary} />
    </Pressable>
  );
}

interface AppointmentCardProps {
  item: AppointmentItem;
  /** Shown for caregivers only; dependents only ever see their own appointments. */
  memberName?: string;
  memberPhotoUrl?: string;
  canManage: boolean;
  onOpen: () => void;
  onMenu: () => void;
}

/** One appointment. Local to this screen: it is the only place this layout is used. */
function AppointmentCard({ item, memberName, memberPhotoUrl, canManage, onOpen, onMenu }: AppointmentCardProps) {
  const { colors } = useTheme();
  const { appointment, hasReminder } = item;
  const when = formatWhen(appointment.scheduledAt.toDate());
  const typeLabel = appointment.type === "vaccination" ? "Vaccination" : "Appointment";
  const spoken = [
    memberName,
    typeLabel,
    when,
    appointment.title,
    appointment.location,
    hasReminder ? "Reminder set" : undefined,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Card>
      <View style={styles.cardTop}>
        <WhoRow name={memberName} photoUrl={memberPhotoUrl} />
        {canManage && (
          <MenuButton label={`More options for ${appointment.title}`} onPress={onMenu} />
        )}
      </View>

      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={spoken}
        accessibilityHint="Opens appointment details"
        style={styles.info}
      >
        <View style={styles.row}>
          <Ionicons name="time-outline" size={iconSize.md} color={colors.textPrimary} accessibilityElementsHidden importantForAccessibility="no" />
          <AppText variant="bodyLarge" style={styles.flex}>
            {when}
          </AppText>
        </View>
        <AppText style={styles.indent}>{appointment.title}</AppText>

        {(appointment.location || hasReminder) && (
          <View style={[styles.metaRow, styles.indent]}>
            {appointment.location ? (
              <View style={[styles.row, styles.flex]}>
                <Ionicons name="location-outline" size={iconSize.sm} color={colors.textSecondary} accessibilityElementsHidden importantForAccessibility="no" />
                <AppText variant="caption" color="textSecondary" style={styles.flex}>
                  {appointment.location}
                </AppText>
              </View>
            ) : null}
            {hasReminder && (
              <View style={styles.row}>
                <Ionicons name="notifications-outline" size={iconSize.sm} color={colors.success} accessibilityElementsHidden importantForAccessibility="no" />
                <AppText variant="caption" color="success" style={styles.tagText}>
                  Reminder set
                </AppText>
              </View>
            )}
          </View>
        )}
      </Pressable>
    </Card>
  );
}

interface SuggestionCardProps {
  suggestion: Suggestion;
  memberName?: string;
  memberPhotoUrl?: string;
  onAccept: () => void;
  onDismiss: () => void;
}

function SuggestionCard({ suggestion, memberName, memberPhotoUrl, onAccept, onDismiss }: SuggestionCardProps) {
  const { colors } = useTheme();
  return (
    <Card>
      <View style={styles.cardTop}>
        <WhoRow name={memberName} photoUrl={memberPhotoUrl} />
      </View>
      <View
        style={styles.info}
        accessible
        accessibilityLabel={[memberName, "AI-assisted suggestion", suggestion.when, suggestion.title]
          .filter(Boolean)
          .join(", ")}
      >
        <View style={styles.row}>
          <Ionicons name="time-outline" size={iconSize.md} color={colors.textPrimary} accessibilityElementsHidden importantForAccessibility="no" />
          <AppText variant="bodyLarge">{suggestion.when}</AppText>
        </View>
        <AppText style={styles.indent}>{suggestion.title}</AppText>
      </View>
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button label="Accept" variant="secondary" onPress={onAccept} accessibilityHint={`Adds ${suggestion.title} as an appointment`} />
        </View>
        <View style={styles.flex}>
          <Button label="Dismiss" variant="secondary" tone="danger" onPress={onDismiss} accessibilityHint="Hides this suggestion" />
        </View>
      </View>
    </Card>
  );
}

export default function AppointmentScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const { familyContext } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>([]);

  const familyId = familyContext?.family.familyId;
  const ownId = familyContext?.ownMember?.memberId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  const { data, loading, error, reload } = useFocusLoad(() => loadAppointments(familyContext), [
    familyId,
    ownId,
    isCaregiver,
  ]);

  const appts = data ?? EMPTY;
  const forSelected = <T,>(items: T[], memberOf: (item: T) => string) =>
    selectedId ? items.filter((i) => memberOf(i) === selectedId) : items;
  const today = forSelected(appts.today, (i) => i.appointment.memberId);
  const upcoming = forSelected(appts.upcoming, (i) => i.appointment.memberId);
  const shownSuggestions = forSelected(
    suggestions.filter((s) => !dismissed.includes(s.key)),
    (s) => s.memberId
  );
  const selectedMember = appts.members.find((m) => m.memberId === selectedId);

  // Adding while one member is selected pre-fills "For" with that member.
  const openAdd = () =>
    router.push({ pathname: "/appointment-form", params: selectedId ? { memberId: selectedId } : {} });
  const openDetail = (a: Appointment) =>
    router.push({ pathname: "/appointment/[appointmentId]", params: { appointmentId: a.appointmentId } });
  const openEdit = (a: Appointment) =>
    router.push({ pathname: "/appointment-form", params: { appointmentId: a.appointmentId } });
  const acceptSuggestion = (s: Suggestion) =>
    router.push({
      pathname: "/appointment-form",
      params: { memberId: s.memberId, title: s.title, type: s.type, source: "ai_suggested" },
    });

  function openMenu(a: Appointment) {
    Alert.alert(a.title, undefined, [
      { text: "Edit", onPress: () => openEdit(a) },
      { text: "Cancel appointment", style: "destructive", onPress: () => setCancelTarget(a) },
      { text: "Close", style: "cancel" },
    ]);
  }

  async function handleCancel() {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await cancelAppointment(cancelTarget.appointmentId);
      await deleteRemindersForEntity(
        { familyId: cancelTarget.familyId, memberId: cancelTarget.memberId },
        "appointment",
        cancelTarget.appointmentId
      );
      toast.show("Appointment cancelled.");
    } catch {
      toast.show("We could not cancel this appointment. Please try again.", "error");
    } finally {
      setCancelling(false);
      setCancelTarget(null);
      reload();
    }
  }

  function whoOf(memberId: string) {
    const member = appts.members.find((m) => m.memberId === memberId);
    const name = isCaregiver
      ? memberId === ownId
        ? "You"
        : firstName(member?.name ?? "Family member")
      : undefined;
    return { name, photoUrl: member?.photoUrl };
  }

  function renderSection(title: string, items: AppointmentItem[]) {
    if (items.length === 0) return null;
    return (
      <View style={styles.section}>
        <AppText variant="label" header>
          {title}
        </AppText>
        {items.map((item) => {
          const who = whoOf(item.appointment.memberId);
          return (
            <AppointmentCard
              key={item.appointment.appointmentId}
              item={item}
              memberName={who.name}
              memberPhotoUrl={who.photoUrl}
              canManage={!!isCaregiver}
              onOpen={() => openDetail(item.appointment)}
              onMenu={() => openMenu(item.appointment)}
            />
          );
        })}
      </View>
    );
  }

  const nothingToShow = today.length + upcoming.length === 0;

  return (
    <View style={styles.root}>
      <Screen edges={["left", "right"]}>
        {isCaregiver && appts.members.length > 0 && (
          <MemberSelector
            members={appts.members}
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
          <ActivityIndicator accessibilityLabel="Loading appointments" />
        ) : error ? (
          <>
            <Banner tone="error" message={error} />
            <Button label="Try again" variant="secondary" onPress={reload} />
          </>
        ) : (
          <>
            {renderSection("Today", today)}
            {renderSection("Upcoming", upcoming)}

            {nothingToShow && (
              <AppText color="textSecondary">
                {appts.hasAppointments
                  ? "No appointments for this person."
                  : "No appointments yet. Tap the + button to add one."}
              </AppText>
            )}

            {shownSuggestions.length > 0 && (
              <View style={styles.section}>
                <View style={styles.suggestedHeader}>
                  <AppText variant="label" header>
                    Suggested
                  </AppText>
                  <View style={styles.row}>
                    <Ionicons
                      name="sparkles-outline"
                      size={iconSize.sm}
                      color={colors.aiBadge}
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                    />
                    <AppText variant="caption" color="aiBadge">
                      AI-assisted
                    </AppText>
                  </View>
                </View>
                {shownSuggestions.map((s) => {
                  const who = whoOf(s.memberId);
                  return (
                    <SuggestionCard
                      key={s.key}
                      suggestion={s}
                      memberName={who.name}
                      memberPhotoUrl={who.photoUrl}
                      onAccept={() => acceptSuggestion(s)}
                      onDismiss={() => setDismissed((d) => [...d, s.key])}
                    />
                  );
                })}
                <View style={styles.row}>
                  <Ionicons
                    name="warning-outline"
                    size={iconSize.sm}
                    color={colors.warning}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                  <AppText variant="caption" color="warning" style={styles.flex}>
                    Suggestions are general information, not medical advice. Consult a doctor for guidance specific
                    to your condition.
                  </AppText>
                </View>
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
        accessibilityLabel="Add appointment"
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: pressed ? colors.primarySoft : colors.background, borderColor: colors.primary },
        ]}
      >
        <Ionicons name="add" size={iconSize.lg} color={colors.primary} />
      </Pressable>

      <ConfirmDialog
        visible={!!cancelTarget}
        title="Cancel this appointment?"
        message={
          cancelTarget
            ? `${cancelTarget.title} on ${formatWhen(cancelTarget.scheduledAt.toDate())} will be cancelled and its reminders removed.`
            : ""
        }
        confirmLabel="Cancel appointment"
        cancelLabel="Keep appointment"
        destructive
        loading={cancelling}
        onConfirm={handleCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  section: { gap: spacing.sm },
  suggestedHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: spacing.lg },
  who: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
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
  metaRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  indent: { marginLeft: iconSize.md + spacing.sm },
  actions: { flexDirection: "row", gap: spacing.md, marginTop: spacing.xs },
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
