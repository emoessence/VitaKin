//src/app/(app)/member/[memberId].tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { InviteRoleDialog } from "@/components/InviteRoleDialog";
import { ListRow } from "@/components/ListRow";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { spacing } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useAvatarColors } from "@/context/AvatarColorContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import {
  deleteFamilyMember,
  getFamilyAccessList,
  getFamilyMember,
  getFamilyMembers,
} from "@/services/familyService";
import { createInvite, getInviteErrorMessage, revokeInvite } from "@/services/inviteService";
import type { AccessRole } from "@/types/FamilyAccess";
import { formatDate } from "@/utils/date";
import { getFamilyPermissions } from "@/utils/familyPermissions";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

export default function MemberDetailScreen() {
  const router = useRouter();
  const toast = useToast();
  const { familyContext } = useAuth();
  const { memberId } = useLocalSearchParams<{ memberId: string }>();
  const { refresh: refreshAvatarColors } = useAvatarColors();

  const family = familyContext?.family;
  const myUserId = familyContext?.access.userId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";
  const perms = getFamilyPermissions(family, familyContext?.access);

  const [inviting, setInviting] = useState(false);
  const [roleDialog, setRoleDialog] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const { data, loading, error, reload } = useFocusLoad(async () => {
    if (!family || !isCaregiver) return null;
    const [member, accessList, members] = await Promise.all([
      getFamilyMember(memberId),
      getFamilyAccessList(family.familyId),
      getFamilyMembers(family.familyId),
    ]);
    return member && member.familyId === family.familyId ? { member, accessList, members } : null;
  }, [memberId, family?.familyId, isCaregiver]);

  const member = data?.member;
  const linked = member?.linkStatus === "linked" && !!member.linkedUserId;
  const pending = member?.linkStatus === "pending";

  async function handleInvite(role: AccessRole) {
    if (!family || !member) return;
    setInviting(true);
    try {
      const { code, expiresAt, inviteId } = await createInvite({
        familyId: family.familyId,
        role,
        memberId: member.memberId,
      });
      router.push({
        pathname: "/invite-code",
        params: { code, expiresAt: String(expiresAt), name: member.name, role, inviteId },
      });
    } catch (e) {
      toast.show(getInviteErrorMessage(e), "error");
    } finally {
      setInviting(false);
    }
  }

  async function handleCancelInvite() {
    if (!family || !member) return;
    try {
      await revokeInvite({ familyId: family.familyId, memberId: member.memberId });
      toast.show("Invite cancelled.");
      reload();
    } catch (e) {
      toast.show(getInviteErrorMessage(e), "error");
    }
  }

  // Who can see this member's data: their own account (if linked), then caregivers, owner first.
  const accessRows = (() => {
    if (!data || !family || !member) return [];
    const nameOf = (userId: string) =>
      data.members.find((m) => m.linkedUserId === userId)?.name ?? "Family member";
    const memberIdOf = (userId: string) =>
      data.members.find((m) => m.linkedUserId === userId)?.memberId;
    const relationshipOf = (userId: string) =>
      data.members.find((m) => m.linkedUserId === userId)?.relationship;

    const rows: { key: string; name: string; subtitle: string; memberId?: string; relationship?: string }[] = [];

    if (linked && member.linkedUserId) {
      rows.push({
        key: "own",
        name: member.name,
        subtitle: "Own account",
        memberId: member.memberId,
        relationship: member.relationship,
      });
    }

    data.accessList
      .filter((a) => a.accessRole === "caregiver" && a.userId !== member.linkedUserId)
      .sort((a, b) => {
        if (a.userId === family.createdBy) return -1;
        if (b.userId === family.createdBy) return 1;
        return nameOf(a.userId).localeCompare(nameOf(b.userId));
      })
      .forEach((a) => {
        const isOwner = a.userId === family.createdBy;
        const you = a.userId === myUserId ? " (you)" : "";
        rows.push({
          key: a.accessId,
          name: `${nameOf(a.userId)}${you}`,
          subtitle: isOwner ? "Owner" : "Caregiver · Full access",
          memberId: memberIdOf(a.userId),
          relationship: relationshipOf(a.userId)
        });
      });
    return rows;
  })();

  async function handleRemove() {
    if (!family || !member) return;
    setRemoving(true);
    try {
      await deleteFamilyMember(family.familyId, member.memberId);
      toast.show(`${member.name} was removed from your family.`);
      void refreshAvatarColors();
      router.back();
    } catch (e) {
      toast.show(getInviteErrorMessage(e), "error");
      setRemoving(false);
      setConfirmRemove(false);
    }
  }

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: member?.name ?? "Profile" }} />

      {!isCaregiver ? (
        <Banner tone="error" message="Only caregivers can view family member profiles." />
      ) : loading ? (
        <ActivityIndicator accessibilityLabel="Loading profile" />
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
            <AppText variant="h3" header>
              {member.name}
            </AppText>
            <AppText color="textSecondary">
              {linked ? "Linked profile" : "Managed profile · no linked account"}
            </AppText>
            <AppText color="textSecondary">
              Date of birth: {formatDate(member.dateOfBirth.toDate())}
            </AppText>
          </View>

          {linked ? (
            // A linked person edits their own details; the caregiver only sets the relationship.
            <Button
              label="Edit relationship"
              variant="secondary"
              icon="pencil"
              onPress={() =>
                router.push({ pathname: "/edit-relationship", params: { memberId } })
              }
            />
          ) : (
            <Button
              label="Edit profile info"
              variant="secondary"
              icon="pencil"
              onPress={() => router.push({ pathname: "/member-form", params: { memberId } })}
            />
          )}
          {!linked && (
            <Button
              label={pending ? "Create new invite code" : "Invite to join"} 
              variant="secondary"
              icon="link-outline"
              loading={inviting}
              //onPress={handleInvite}
              onPress={() => (perms.canInviteCaregivers ? setRoleDialog(true) : handleInvite("dependent"))}
              accessibilityHint="Creates a code this person uses to join and link their account"
            />
          )}
          {pending && (
            <Button 
              label="Cancel pending invite" 
              variant="secondary" 
              tone="danger" 
              onPress={handleCancelInvite} 
            />
          )}
          <Button
            label="Family health history"
            variant="secondary"
            icon="document-text-outline"
            onPress={() => router.push({ pathname: "/family-health-history", params: { memberId } })}
          />

          <AppText variant="label" header>
            Access
          </AppText>
          {accessRows.map((r) => (
            <Card key={r.key} padded={false}>
              <ListRow
                label={r.name}
                subtitle={r.subtitle}
                leading={<Avatar name={r.name} id={r.memberId} relationship={r.relationship} />}
              />
            </Card>
          ))}
          <AppText variant="caption" color="textSecondary">
            To change access, go to Manage family access.
          </AppText>

          {!linked && (
            <Button
              label="Remove from family"
              variant="secondary"
              tone="danger"
              icon="trash-outline"
              onPress={() => setConfirmRemove(true)}
            />
          )}

          <ConfirmDialog
            visible={confirmRemove}
            title="Remove this person?"
            message={`${member?.name ?? "This person"}'s profile and all their medications, appointments, readings and family health history will be permanently deleted. This cannot be undone.`}
            confirmLabel="Remove permanently"
            destructive
            loading={removing}
            onConfirm={handleRemove}
            onCancel={() => setConfirmRemove(false)}
          />

          <InviteRoleDialog
            visible={roleDialog}
            title={`Invite ${member?.name ?? "this person"}`}
            message="They will be linked to this profile. Their existing records stay with it."
            onConfirm={(role) => {
              setRoleDialog(false);
              void handleInvite(role);
            }}
            onCancel={() => setRoleDialog(false)}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { alignItems: "center", gap: spacing.xs },
});
