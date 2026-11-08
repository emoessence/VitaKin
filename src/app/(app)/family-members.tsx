//src/app/(app)/family-members.tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { InviteRoleDialog } from "@/components/InviteRoleDialog";
import { ListRow } from "@/components/ListRow";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { useAuth } from "@/context/AuthContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { getFamilyMembers, isFamilyCreator } from "@/services/familyService";
import { createInvite, getInviteErrorMessage } from "@/services/inviteService";
import type { AccessRole } from "@/types/FamilyAccess";
import { findOwner, groupTitle } from "@/utils/family";
import { getFamilyPermissions } from "@/utils/familyPermissions";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator } from "react-native";

export default function FamilyMembersScreen() {
  const router = useRouter();
  const toast = useToast();
  const { familyContext } = useAuth();
  const family = familyContext?.family;
  const ownId = familyContext?.ownMember?.memberId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";
  const perms = getFamilyPermissions(family, familyContext?.access);

  const [roleDialog, setRoleDialog] = useState(false);
  const [inviting, setInviting] = useState(false);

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

  /** A code with no profile attached: the person brings their own profile and records. */
  async function handleInvite(role: AccessRole) {
    if (!family) return;
    setInviting(true);
    try {
      const invite = await createInvite({ familyId: family.familyId, role });
      router.push({
        pathname: "/invite-code",
        params: { code: invite.code, expiresAt: String(invite.expiresAt), role, inviteId: invite.inviteId },
      });
    } catch (e) {
      toast.show(getInviteErrorMessage(e), "error");
    } finally {
      setInviting(false);
    }
  }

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
                  leading={
                    <Avatar 
                      id={m.memberId} 
                      name={m.name} 
                      photoUrl={m.photoUrl} 
                      relationship={m.relationship}
                    />
                  }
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

          {perms.canInviteDependents && (
            <>
              <Button
                label="Invite someone to join"
                variant="secondary"
                icon="person-add-outline"
                loading={inviting}
                onPress={() => (perms.canInviteCaregivers ? setRoleDialog(true) : handleInvite("dependent"))}
                accessibilityHint="Creates a code for someone who already uses VitaKin"
              />
              <AppText variant="caption" color="textSecondary">
                For people who already use VitaKin on their own: their profile and health records move in with
                them. To link someone you have already added, open their profile and tap Invite to join.
              </AppText>
            </>
          )}
        </>
      )}

      <InviteRoleDialog
        visible={roleDialog}
        title="Invite someone to join"
        message="Choose the role they will have in your family."
        loading={inviting}
        onConfirm={(role) => {
          setRoleDialog(false);
          void handleInvite(role);
        }}
        onCancel={() => setRoleDialog(false)}
      />
    </Screen>
  );
}