//src/app/(app)/family-access.tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ListRow } from "@/components/ListRow";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { useAuth } from "@/context/AuthContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { getFamilyAccessList, getFamilyMembers, isFamilyCreator } from "@/services/familyService";
import { createInvite, getInviteErrorMessage } from "@/services/inviteService";
import type { FamilyAccess } from "@/types/FamilyAccess";
import type { FamilyMember } from "@/types/FamilyMember";
import { accessSubtitle, findOwner, groupTitle } from "@/utils/family";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator } from "react-native";

/**
 * Read-only list of who can sign in to this family.
 * Caregivers see "Family access"; dependents see "Data access" (Figma).
 * Invite / change role / remove are later work (need a Cloud Function to look users up by email).
 */
export default function FamilyAccessScreen() {
  const router = useRouter();
  const toast = useToast();
  const { familyContext } = useAuth();
  const [inviting, setInviting] = useState(false);
  const family = familyContext?.family;
  const access = familyContext?.access;
  const isCaregiver = access?.accessRole === "caregiver";
  const creator = !!family && !!access && isFamilyCreator(family, access.userId);

  async function handleInvite() {
    if (!family) return;
    setInviting(true);
    try {
      const { code, expiresAt } = await createInvite({ familyId: family.familyId, role: "caregiver" });
      router.push({ pathname: "/invite-code", params: { code, expiresAt: String(expiresAt) } });
    } catch (e) {
      toast.show(getInviteErrorMessage(e), "error");
    } finally {
      setInviting(false);
    }
  }
  
  const { data, loading, error, reload } = useFocusLoad(async () => {
    if (!family || !access) return null;
    let accessList: FamilyAccess[] = [access];
    let members: FamilyMember[] = familyContext?.ownMember ? [familyContext.ownMember] : [];
    let limited = false;

    if (isCaregiver) {
      [accessList, members] = await Promise.all([
        getFamilyAccessList(family.familyId),
        getFamilyMembers(family.familyId),
      ]);
    } else {
      // Dependents may not be allowed to list the family; fall back to their own entry.
      try {
        accessList = await getFamilyAccessList(family.familyId);
      } catch {
        limited = true;
      }
    }
    return { accessList, members, limited };
  }, [family?.familyId, isCaregiver]);

  const members = data?.members ?? [];
  const owner = family ? findOwner(members, family) : undefined;
  const nameOf = (userId: string) =>
    members.find((m) => m.linkedUserId === userId)?.name ?? "Family member";

  const entries = [...(data?.accessList ?? [])]
    .map((a) => ({
      a,
      isOwner: !!family && a.userId === family.createdBy,
      isYou: a.userId === access?.userId,
    }))
    .sort((x, y) => {
      if (x.isOwner !== y.isOwner) return x.isOwner ? -1 : 1;
      if (x.a.accessRole !== y.a.accessRole) return x.a.accessRole === "caregiver" ? -1 : 1;
      return nameOf(x.a.userId).localeCompare(nameOf(y.a.userId));
    });

  const ownerName = owner?.name.trim().split(/\s+/)[0];

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen
        options={{ headerShown: true, title: isCaregiver ? "Family access" : "Data access" }}
      />

      {loading ? (
        <ActivityIndicator accessibilityLabel="Loading access list" />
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
          {entries.map(({ a, isOwner, isYou }) => {
            const name = `${nameOf(a.userId)}${isYou ? " (you)" : ""}`;
            const person = members.find((m) => m.linkedUserId === a.userId);
            return (
              <Card key={a.accessId} padded={false}>
                <ListRow
                  label={name}
                  subtitle={accessSubtitle(a.accessRole, isOwner)}
                  leading={<Avatar name={nameOf(a.userId)} id={person?.memberId} />}
                />
              </Card>
            );
          })}

          {data?.limited && (
            <AppText variant="caption" color="textSecondary">
              Only your own access could be shown.
            </AppText>
          )}

          {creator ? (
            <>
              <Button
                label="Invite caregiver access"
                variant="secondary"
                icon="add"
                disabled
                onPress={handleInvite}
                accessibilityHint="Creates a code to share with a new caregiver"
              />
              <AppText variant="caption" color="textSecondary">
                {`To change access, contact ${ownerName ? `${ownerName} (the family group owner)` : "the family group owner"}.`}
              </AppText>
            </>
          ) : (
            <AppText variant="caption" color="textSecondary">
              {`To change access, contact ${ownerName ? `${ownerName} (the family group owner)` : "the family group owner"}.`}
            </AppText>
          )}
        </>
      )}
    </Screen>
  );
}
