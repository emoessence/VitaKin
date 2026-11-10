//src/app/(app)/member-form.tsx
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
import { useAvatarColors } from "@/context/AvatarColorContext";
import { useTheme } from "@/context/ThemeContext";
import { addFamilyMember, getFamilyMember, updateFamilyMember } from "@/services/familyService";
import type { Sex } from "@/types/FamilyMember";
import { getServiceErrorMessage, RELATIONSHIP_OPTIONS, SEX_OPTIONS } from "@/utils/family";
import { validateDateOfBirth, validateName, validateSex } from "@/utils/validation";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet } from "react-native";

function HeaderClose({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Close"
      style={styles.close}
    >
      <Ionicons name="close" size={iconSize.lg} color={colors.textPrimary} />
    </Pressable>
  );
}

/**
 * One form for three cases:
 *  - add (no memberId): caregiver adds a managed profile (no login; the caregiver manages it)
 *  - edit another member (memberId): caregiver edits a managed profile
 *  - edit own profile (memberId === ownMember): name + date of birth only
 * Giving someone their own login is done from their profile ("Invite to join").
 */
export default function MemberFormScreen() {
  const router = useRouter();
  const toast = useToast();

  const { familyContext, refreshFamily } = useAuth();
  const { memberId } = useLocalSearchParams<{ memberId?: string }>();
  const { refresh: refreshAvatarColors } = useAvatarColors();

  const familyId = familyContext?.family.familyId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";
  const editing = !!memberId;
  const isOwn = editing && memberId === familyContext?.ownMember?.memberId;
  const allowed = isCaregiver || isOwn;

  const [ready, setReady] = useState(!editing);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [dob, setDob] = useState<Date | null>(null);
  const [sex, setSex] = useState<Sex | null>(null);
  const [relationship, setRelationship] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!memberId) return;
    let active = true;
    getFamilyMember(memberId)
      .then((m) => {
        if (!active) return;
        if (!m || m.familyId !== familyId) {
          setBlocked("This profile could not be found.");
        } else {
          setName(m.name);
          setDob(m.dateOfBirth.toDate());
          setSex(m.sex ?? null);
          setRelationship(m.relationship);
        }
        setReady(true);
      })
      .catch(() => {
        if (!active) return;
        setBlocked("We could not load this profile. Check your connection and try again.");
        setReady(true);
      });
    return () => {
      active = false;
    };
  }, [memberId, familyId]);

  // Keep a relationship that is not in the standard list (e.g. older data) selectable.
  const relationshipOptions = useMemo(() => {
    if (relationship && !RELATIONSHIP_OPTIONS.some((o) => o.value === relationship)) {
      return [{ value: relationship, label: relationship }, ...RELATIONSHIP_OPTIONS];
    }
    return RELATIONSHIP_OPTIONS;
  }, [relationship]);

  const title = !editing ? "Add family member" : isOwn ? "Edit profile" : "Edit family member";

  async function handleSave() {
    if (!familyId) return;
    const next = {
      name: validateName(name),
      dob: validateDateOfBirth(dob),
      sex: validateSex(sex),
      relationship: isOwn || relationship ? undefined : "Choose a relationship.",
    };
    setErrors(next);
    setFormError(null);
    if (Object.values(next).some(Boolean) || !dob || !sex) return;

    setSaving(true);
    try {
      if (editing && memberId) {
        await updateFamilyMember(memberId, {
          name,
          dateOfBirth: dob,
          sex,
          relationship: isOwn ? undefined : (relationship ?? undefined),
        });
        if (isOwn) await refreshFamily(); // so the new name shows in Profile settings
        toast.show("Changes saved.");
      } else {
        await addFamilyMember({
          familyId,
          name,
          dateOfBirth: dob,
          sex,
          relationship: relationship ?? "",
        });
        toast.show(`${name.trim()} was added to your family.`);
      }
      void refreshAvatarColors();
      router.back();
    } catch (error) {
      setFormError(getServiceErrorMessage(error, "We could not save this. Please try again."));
      setSaving(false);
    }
  }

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
        <Banner tone="error" message="Only caregivers can add or edit family members." />
      ) : blocked ? (
        <Banner tone="error" message={blocked} />
      ) : !ready ? null : (
        <>
          {formError && <Banner tone="error" message={formError} />}

          {/* <View style={styles.photo}>
            <Avatar name={name || "?"} size={80} />
          </View> */}

          <TextField
            label="Name"
            placeholder="Full name"
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            autoComplete="off"
            error={errors.name}
          />

          {!isOwn && (
            <Select
              label="Relationship"
              placeholder="Choose relationship"
              options={relationshipOptions}
              value={relationship}
              onChange={setRelationship}
              error={errors.relationship}
            />
          )}

          <DateField label="Date of birth" value={dob} onChange={setDob} error={errors.dob} />

          <Select
            label="Sex"
            placeholder="Choose an option"
            options={SEX_OPTIONS}
            value={sex}
            onChange={setSex}
            error={errors.sex}
          />

          {!editing && (
            <AppText variant="caption" color="textSecondary">
              This creates a profile you manage for them. To give them their own login later, open their profile
              and tap Invite to join.
            </AppText>
          )}

          <Button
            label={editing ? "Save Changes" : "Add Member"}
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
  photo: { alignItems: "center", gap: spacing.xs },
});
