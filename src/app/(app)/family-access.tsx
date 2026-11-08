//src/app/(app)/family-access.tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ListRow } from "@/components/ListRow";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { useAuth } from "@/context/AuthContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { getFamilyAccessList, getFamilyMembers, setFamilyAccessRole } from "@/services/familyService";
import { getInviteErrorMessage, revokeMemberAccess } from "@/services/inviteService";
import type { AccessRole, FamilyAccess } from "@/types/FamilyAccess";
import type { FamilyMember } from "@/types/FamilyMember";
import { accessSubtitle, findOwner, firstName, getServiceErrorMessage, groupTitle } from "@/utils/family";
import { getFamilyPermissions } from "@/utils/familyPermissions";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert } from "react-native";

type Target = { access: FamilyAccess; name: string };

/**
 * Who can sign in to this family. Caregivers see "Family access"; dependents see "Data access".
 * The family owner change a user access level, and unlink anyone's account.
 */
export default function FamilyAccessScreen() {
  const router = useRouter();
  const toast = useToast();
  const { familyContext } = useAuth();
  const family = familyContext?.family;
  const access = familyContext?.access;
  const isCaregiver = access?.accessRole === "caregiver";
  const perms = getFamilyPermissions(family, access);

  const [levelTarget, setLevelTarget] = useState<Target | null>(null);
  const [removeTarget, setRemoveTarget] = useState<Target | null>(null);
  const [removing, setRemoving] = useState(false);
  const [roleTarget, setRoleTarget] = useState<Target | null>(null);
  const [changingRole, setChangingRole] = useState(false);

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
  const nameOf = (userId: string) => members.find((m) => m.linkedUserId === userId)?.name ?? "Family member";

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

  //const ownerName = owner?.name.trim().split(/\s+/)[0];
  const ownerName = owner ? firstName(owner.name) : undefined;

  async function handleChangeRole() {
    if (!family || !roleTarget) return;
    const next: AccessRole = roleTarget.access.accessRole === "caregiver" ? "dependent" : "caregiver";
    setChangingRole(true);
    try {
      await setFamilyAccessRole(family.familyId, roleTarget.access.userId, next);
      toast.show(`${roleTarget.name} is now a ${next}.`);
      reload();
    } catch (e) {
      toast.show(getServiceErrorMessage(e, "We could not change the role. Please try again."), "error");
    } finally {
      setChangingRole(false);
      setRoleTarget(null);
    }
  }

  async function handleRemove() {
    if (!family || !removeTarget) return;
    setRemoving(true);
    try {
      await revokeMemberAccess(family.familyId, removeTarget.access.userId);
      toast.show(`${removeTarget.name}'s account was unlinked.`);
      reload();
    } catch (e) {
      toast.show(getInviteErrorMessage(e), "error");
    } finally {
      setRemoving(false);
      setRemoveTarget(null);
    }
  }

  /* function openActions(target: Target) {
    setRemoveTarget(target);
  } */
  function openActions(target: Target) {
    const toCaregiver = target.access.accessRole === "dependent";
    Alert.alert(target.name, undefined, [
      { text: toCaregiver ? "Make caregiver" : "Make dependent", onPress: () => setRoleTarget(target) },
      { text: "Unlink account", style: "destructive", onPress: () => setRemoveTarget(target) },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: isCaregiver ? "Family access" : "Data access" }} />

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
            const name = nameOf(a.userId);
            const person = members.find((m) => m.linkedUserId === a.userId);
            const editable = perms.canManageFamilyAccess && !isOwner;
            return (
              <Card key={a.accessId} padded={false}>
                <ListRow
                  label={`${name}${isYou ? " (you)" : ""}`}
                  subtitle={accessSubtitle(a.accessRole, isOwner)}
                  leading={<Avatar name={name} id={person?.memberId} relationship={person?.relationship} />}
                  onPress={editable ? () => openActions({ access: a, name }) : undefined}
                  accessibilityHint={editable ? "Change this person's role or unlink their account" : undefined}
                />
              </Card>
            );
          })}

          {data?.limited && (
            <AppText variant="caption" color="textSecondary">
              Only your own access could be shown.
            </AppText>
          )}

          <AppText variant="caption" color="textSecondary">
            {perms.canManageFamilyAccess
              ? "Tap a person to change their role or unlink their account. To invite a dependent, open their profile under Manage family members."
              : `To change access, contact ${ownerName ? `${ownerName} (the family group owner)` : "the family group owner"}.`}
          </AppText>
        </>
      )}
      
      <ConfirmDialog
        visible={!!removeTarget}
        title="Unlink account?"
        message={
          removeTarget
            ? `${removeTarget.name} will no longer be able to sign in to this family. Their profile and health records stay as a managed profile.`
            : ""
        }
        confirmLabel="Unlink account"
        destructive
        loading={removing}
        onConfirm={handleRemove}
        onCancel={() => setRemoveTarget(null)}
      />

      <ConfirmDialog
        visible={!!roleTarget}
        title={roleTarget?.access.accessRole === "dependent" ? "Make caregiver?" : "Make dependent?"}
        message={
          !roleTarget
            ? ""
            : roleTarget.access.accessRole === "dependent"
              ? `${roleTarget.name} will be able to view and manage health information for the whole family.`
              : `${roleTarget.name} will only see and manage their own health information, and will stop receiving family alerts such as missed medications.`
        }
        confirmLabel={roleTarget?.access.accessRole === "dependent" ? "Make caregiver" : "Make dependent"}
        loading={changingRole}
        onConfirm={handleChangeRole}
        onCancel={() => setRoleTarget(null)}
      />
    </Screen>
  );
}