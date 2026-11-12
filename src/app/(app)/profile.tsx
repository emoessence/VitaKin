//src/app/(app)/profile.tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ListRow } from "@/components/ListRow";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { spacing } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { getFamilyMembers, isFamilyCreator } from "@/services/familyService";
import { unregisterPush } from "@/services/pushService";
import { Stack, useRouter } from "expo-router";
import { ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="label" header>
        {title}
      </AppText>
      <Card padded={false}>{children}</Card>
    </View>
  );
}

/** Caregiver and dependent versions share one screen; only the middle section differs (Figma). */
export default function ProfileScreen() {
  const router = useRouter();
  const toast = useToast();
  const { user, familyContext, signOut } = useAuth();
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const ownMember = familyContext?.ownMember;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";
  // Only the family owner can move to another family (and only if theirs is empty).
  const isOwner = !!familyContext && isFamilyCreator(familyContext.family, familyContext.access.userId);

  // Only offer "Join a family" to someone who is alone in their own family group.
  const { data: familyMembers } = useFocusLoad(
    () =>
      familyContext && isCaregiver
        ? getFamilyMembers(familyContext.family.familyId)
        : Promise.resolve([]),
    [familyContext?.family.familyId, isCaregiver]
  );
  const isAlone = !!familyMembers && familyMembers.length <= 1;
  const canJoinAnother = isOwner && isAlone;

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await unregisterPush();
      await signOut();
      // The route guard moves us to login once the session ends.
    } catch {
      setLoggingOut(false);
      setConfirmingLogout(false);
      toast.show("Could not log out. Please try again.", "error");
    }
  }

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: "Profile settings" }} />

      <View style={styles.identity}>
        <Avatar 
          id={ownMember?.memberId} 
          name={ownMember?.name ?? "?"} 
          size={80} 
          photoUrl={ownMember?.photoUrl} 
          relationship={ownMember?.relationship}
        />
        <AppText variant="h3" header>
          {ownMember?.name ?? "Your profile"}
        </AppText>
        <AppText color="textSecondary">{user?.email}</AppText>
      </View>

      <Button
        label="Family health history"
        variant="secondary"
        icon="document-text-outline"
        onPress={() =>
          ownMember &&
          router.push({ pathname: "/family-health-history", params: { memberId: ownMember.memberId } })
        }
      />

      {isCaregiver ? (
        <Section title="Family Settings">
          <ListRow
            label="Manage family members"
            onPress={() => router.push("/family-members")}
          />
          <ListRow
            topDivider
            label="Manage family access"
            onPress={() => router.push("/family-access")}
          />
          {canJoinAnother && (
            <ListRow
              topDivider
              label="Join a family"
              onPress={() => router.push("/join-another-family")}
            />
          )}
        </Section>
      ) : (
        <Section title="My Data and Access">
          <ListRow label="View data access" onPress={() => router.push("/family-access")} />
        </Section>
      )}

      <Section title="Preferences">
        <ListRow label="Accessibility settings" onPress={() => router.push("/accessibility-settings")} />
        <ListRow topDivider label="Notification preferences" onPress={() => router.push("/notification-preferences")} />
      </Section>

      <Section title="Account">
        <ListRow
          label="Edit profile"
          onPress={() =>
            ownMember &&
            router.push({ pathname: "/member-form", params: { memberId: ownMember.memberId } })
          }
        />
        <ListRow
          topDivider
          label="Change password"
          onPress={() => router.push("/change-password")}
        />
        <ListRow topDivider label="Delete my account" onPress={() => router.push("/delete-account")} />
        <ListRow topDivider label="Log out" onPress={() => setConfirmingLogout(true)} />
      </Section>

      <ConfirmDialog
        visible={confirmingLogout}
        title="Log out?"
        message="You will need to log in again to see your family's health information."
        confirmLabel="Log out"
        loading={loggingOut}
        onConfirm={handleLogout}
        onCancel={() => setConfirmingLogout(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { alignItems: "center", gap: spacing.xs },
  section: { gap: spacing.sm },
});
