//src/app/(app)/family-health-history.tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { Option } from "@/components/OptionGroup";
import { Screen } from "@/components/Screen";
import { Select } from "@/components/Select";
import { TextField } from "@/components/TextField";
import { useToast } from "@/components/Toast";
import { iconSize, spacing, touchTarget } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import {
  addHistoryEntry,
  CONDITION_LABELS,
  deleteHistoryEntry,
  getConditionLabel,
  getHistoryForMember,
} from "@/services/familyHealthHistoryService";
import { getFamilyMember } from "@/services/familyService";
import type { FamilyHealthHistory, HereditaryCondition } from "@/types/FamilyHealthHistory";
import type { FamilyMember } from "@/types/FamilyMember";
import { getServiceErrorMessage } from "@/utils/family";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

/** Priority conditions (FR14) first: CONDITION_LABELS is already in that order. */
const ALL_OPTIONS: Option<HereditaryCondition>[] = (
  Object.keys(CONDITION_LABELS) as HereditaryCondition[]
).map((value) => ({ value, label: CONDITION_LABELS[value] }));

/**
 * Family health history (FR14) for one member (Figma "Family health history").
 * ?memberId= picks the member; without it, the signed-in user's own profile is shown.
 * Caregivers can open any member in the family; dependents only their own.
 */
export default function FamilyHealthHistoryScreen() {
  const toast = useToast();
  const { colors } = useTheme();
  const { familyContext } = useAuth();
  const { memberId: memberParam } = useLocalSearchParams<{ memberId?: string }>();

  const familyId = familyContext?.family.familyId;
  const ownMember = familyContext?.ownMember;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";
  const memberId = memberParam ?? ownMember?.memberId;
  const canManage = isCaregiver || (!!memberId && memberId === ownMember?.memberId);

  const [condition, setCondition] = useState<HereditaryCondition | null>(null);
  const [customName, setCustomName] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<FamilyHealthHistory | null>(null);
  const [removing, setRemoving] = useState(false);

  const { data, loading, error, reload } = useFocusLoad(async () => {
    if (!familyId || !memberId) return null;
    if (!canManage) return null;
    const member: FamilyMember | null =
      ownMember?.memberId === memberId ? ownMember : await getFamilyMember(memberId).catch(() => null);
    if (!member || member.familyId !== familyId) return null;
    const entries = await getHistoryForMember(familyId, memberId);
    return { member, entries };
  }, [familyId, memberId, canManage, ownMember?.memberId]);

  const member = data?.member;
  const entries = data?.entries ?? [];

  // A condition can only be recorded once per person ("Other" can repeat with different names).
  const taken = new Set(entries.filter((e) => e.condition !== "other").map((e) => e.condition));
  const options = ALL_OPTIONS.filter((o) => !taken.has(o.value));

  async function handleAdd() {
    if (!familyId || !member) return;
    const next: Record<string, string | undefined> = {
      condition: condition ? undefined : "Choose a condition.",
      custom:
        condition === "other" && !customName.trim() ? "Enter the name of the condition." : undefined,
    };
    setErrors(next);
    setFormError(null);
    if (Object.values(next).some(Boolean) || !condition) return;

    setSaving(true);
    try {
      await addHistoryEntry({
        familyId,
        memberId: member.memberId,
        condition,
        customConditionName: condition === "other" ? customName : undefined,
      });
      toast.show(`${condition === "other" ? customName.trim() : CONDITION_LABELS[condition]} was added.`);
      setCondition(null);
      setCustomName("");
      reload();
    } catch (e) {
      setFormError(getServiceErrorMessage(e, "We could not save this. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      await deleteHistoryEntry(removeTarget.historyId);
      toast.show("Condition removed.");
    } catch (e) {
      toast.show(getServiceErrorMessage(e, "We could not remove this. Please try again."), "error");
    } finally {
      setRemoving(false);
      setRemoveTarget(null);
      reload();
    }
  }

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: "Family health history" }} />

      {!canManage ? (
        <Banner tone="error" message="You can only view your own family health history." />
      ) : loading ? (
        <ActivityIndicator accessibilityLabel="Loading family health history" />
      ) : error ? (
        <>
          <Banner tone="error" message={error} />
          <Button label="Try again" variant="secondary" onPress={reload} />
        </>
      ) : !member ? (
        <Banner tone="error" message="This profile could not be found." />
      ) : (
        <>
          <View style={styles.identity}>
            <Avatar 
              id={member.memberId} 
              name={member.name} 
              size={80} 
              photoUrl={member.photoUrl} 
              relationship={member.relationship}
            />
            <AppText variant="h2" header>
              {member.name}
            </AppText>
          </View>

          <View style={styles.section}>
            <AppText variant="label" header>
              Hereditary conditions
            </AppText>
            {entries.length === 0 ? (
              <AppText color="textSecondary">No conditions recorded yet.</AppText>
            ) : (
              entries.map((entry) => {
                const label = getConditionLabel(entry);
                return (
                  <View key={entry.historyId} style={styles.entry}>
                    <View style={styles.entryText} accessible accessibilityLabel={label}>
                      <AppText accessibilityElementsHidden importantForAccessibility="no">
                        •
                      </AppText>
                      <AppText style={styles.flex}>{label}</AppText>
                    </View>
                    <Pressable
                      onPress={() => setRemoveTarget(entry)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${label}`}
                      style={styles.remove}
                    >
                      <Ionicons name="trash-outline" size={iconSize.md} color={colors.textPrimary} />
                    </Pressable>
                  </View>
                );
              })
            )}
          </View>

          <Card style={styles.form}>
            <AppText variant="label" header>
              Add condition
            </AppText>
            {formError && <Banner tone="error" message={formError} />}
            {options.length === 0 ? (
              <AppText color="textSecondary">All listed conditions have been added.</AppText>
            ) : (
              <>
                <Select
                  label="Condition name"
                  placeholder="Choose condition"
                  options={options}
                  value={condition}
                  onChange={setCondition}
                  error={errors.condition}
                />
                {condition === "other" && (
                  <TextField
                    label="Other condition"
                    placeholder="e.g. Thyroid disease"
                    value={customName}
                    onChangeText={setCustomName}
                    autoCapitalize="sentences"
                    autoComplete="off"
                    error={errors.custom}
                  />
                )}
                <Button label="Add Condition" onPress={handleAdd} loading={saving} />
              </>
            )}
          </Card>
        </>
      )}

      <ConfirmDialog
        visible={!!removeTarget}
        title="Remove this condition?"
        message={
          removeTarget
            ? `${getConditionLabel(removeTarget)} will be removed from ${member?.name ?? "this person"}'s history.`
            : ""
        }
        confirmLabel="Remove condition"
        destructive
        loading={removing}
        onConfirm={handleRemove}
        onCancel={() => setRemoveTarget(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  identity: { alignItems: "center", gap: spacing.xs },
  section: { gap: spacing.xs },
  entry: { flexDirection: "row", alignItems: "center", minHeight: touchTarget.min },
  entryText: { flex: 1, flexDirection: "row", gap: spacing.sm, paddingLeft: spacing.xs },
  remove: {
    width: touchTarget.min,
    height: touchTarget.min,
    alignItems: "center",
    justifyContent: "center",
  },
  form: { gap: spacing.md },
});
