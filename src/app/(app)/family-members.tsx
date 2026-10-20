//src/app/(app)/family-members.tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ListRow } from "@/components/ListRow";
import { Screen } from "@/components/Screen";
import { useAuth } from "@/context/AuthContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { getFamilyMembers, isFamilyCreator } from "@/services/familyService";
import { findOwner, groupTitle } from "@/utils/family";
import { Stack, useRouter } from "expo-router";
import { ActivityIndicator } from "react-native";

export default function FamilyMembersScreen() {
  const router = useRouter();
  const { familyContext } = useAuth();
  const family = familyContext?.family;
  const ownId = familyContext?.ownMember?.memberId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";

  const { data, loading, error, reload } = useFocusLoad(
    () => (family && isCaregiver ? getFamilyMembers(family.familyId) : Promise.resolve([])),
    [family?.familyId, isCaregiver]
  );

  const members = [...(data ?? [])].sort((a, b) => {
    if (a.memberId === ownId) return -1;
    if (b.memberId === ownId) return 1;
    return a.name.localeCompare(b.name);
  });
  const owner = family ? findOwner(members, family) : undefined;
  const iAmCreator = family && familyContext ? isFamilyCreator(family, familyContext.access.userId) : false;

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: "Family members" }} />

      {!isCaregiver ? (
        <Banner tone="error" message="Only caregivers can manage family members." />
      ) : loading ? (
        <ActivityIndicator accessibilityLabel="Loading family members" />
      ) : error ? (
        <>
          <Banner tone="error" message={error} />
          <Button label="Try again" variant="secondary" onPress={reload} />
        </>
      ) : (
        <>
          <AppText variant="label" header>
            {groupTitle(owner)}
          </AppText>
          {members.map((m) => {
            const isYou = m.memberId === ownId;
            const you = isYou ? " (you)" : "";
            const subtitle = isYou ? (iAmCreator ? "Owner" : "Caregiver") : m.relationship;
            return (
              <Card key={m.memberId} padded={false}>
                <ListRow
                  label={`${m.name}${you}`}
                  subtitle={subtitle}
                  //leading={<Avatar name={m.name} photoUrl={m.photoUrl} />}
                  leading={<Avatar id={m.memberId} name={m.name} photoUrl={m.photoUrl} />}
                  // Your own row has no detail screen; edit it from Profile settings.
                  onPress={
                    isYou
                      ? undefined
                      : () =>
                          router.push({
                            pathname: "/member/[memberId]",
                            params: { memberId: m.memberId },
                          })
                  }
                />
              </Card>
            );
          })}
          <Button
            label="Add family member"
            variant="secondary"
            icon="add"
            onPress={() => router.push("/member-form")}
          />
        </>
      )}
    </Screen>
  );
}
