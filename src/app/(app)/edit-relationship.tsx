//src/app/(app)/edit-relationship.tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Screen } from "@/components/Screen";
import { Select } from "@/components/Select";
import { useToast } from "@/components/Toast";
import { spacing } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useAvatarColors } from "@/context/AvatarColorContext";
import { getFamilyMember, updateFamilyMember } from "@/services/familyService";
import type { FamilyMember } from "@/types/FamilyMember";
import { formatDate } from "@/utils/date";
import { getServiceErrorMessage, RELATIONSHIP_OPTIONS } from "@/utils/family";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

/** Caregiver sets how a linked person is related to them. Name and date of birth belong to that person. */
export default function EditRelationshipScreen() {
  const router = useRouter();
  const toast = useToast();

  const { familyContext } = useAuth();
  const { memberId } = useLocalSearchParams<{ memberId: string }>();
  const { refresh: refreshAvatarColors } = useAvatarColors();

  const familyId = familyContext?.family.familyId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  const [member, setMember] = useState<FamilyMember | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [relationship, setRelationship] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getFamilyMember(memberId)
      .then((m) => {
        if (!active) return;
        if (!m || m.familyId !== familyId) setLoadError("This profile could not be found.");
        else {
          setMember(m);
          setRelationship(m.relationship);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoadError("We could not load this profile. Check your connection and try again.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [memberId, familyId]);

  const options = useMemo(() => {
    const current = member?.relationship;
    if (current && !RELATIONSHIP_OPTIONS.some((o) => o.value === current)) {
      return [{ value: current, label: current }, ...RELATIONSHIP_OPTIONS];
    }
    return RELATIONSHIP_OPTIONS;
  }, [member?.relationship]);

  async function handleSave() {
    if (!relationship) {
      setError("Choose a relationship.");
      return;
    }
    setError(undefined);
    setFormError(null);
    setSaving(true);
    try {
      await updateFamilyMember(memberId, { relationship });
      toast.show("Relationship saved.");
      void refreshAvatarColors();
      router.back();
    } catch (e) {
      setFormError(getServiceErrorMessage(e, "We could not save this. Please try again."));
      setSaving(false);
    }
  }

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: "Edit relationship" }} />

      {!isCaregiver ? (
        <Banner tone="error" message="Only caregivers can edit relationships." />
      ) : loading ? (
        <ActivityIndicator accessibilityLabel="Loading profile" />
      ) : loadError || !member ? (
        <Banner tone="error" message={loadError ?? "This profile could not be found."} />
      ) : (
        <>
          {formError && <Banner tone="error" message={formError} />}
          <View style={styles.identity}>
            <Avatar 
              id={member.memberId} 
              name={member.name} 
              size={80} 
              photoUrl={member.photoUrl} 
              relationship={member.relationship}
            />
            <AppText variant="h3" header>
              {member.name}
            </AppText>
            <AppText color="textSecondary">Linked profile</AppText>
            <AppText color="textSecondary">
              Date of birth: {formatDate(member.dateOfBirth.toDate())}
            </AppText>
          </View>
          <Select
            label="Relationship"
            options={options}
            value={relationship}
            onChange={setRelationship}
            error={error}
          />
          <Button label="Save Relationship" onPress={handleSave} loading={saving} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { alignItems: "center", gap: spacing.xs },
});
