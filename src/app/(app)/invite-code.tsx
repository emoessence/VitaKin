//src/app/(app)/invite-code.tsx
import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { spacing } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { formatInviteCode, getInviteErrorMessage, revokeInvite } from "@/services/inviteService";
import { formatDate, formatTimeOfDay } from "@/utils/date";
import * as Clipboard from "expo-clipboard";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Share, StyleSheet } from "react-native";

/** Shows a freshly created code. Params: code, expiresAt (ms), role, inviteId, name (dependent invites only). */
export default function InviteCodeScreen() {
  const router = useRouter();
  const toast = useToast();
  const { familyContext } = useAuth();
  const { code, expiresAt, name, role, inviteId } = useLocalSearchParams<{
    code: string;
    expiresAt: string;
    name?: string;
    role?: string;
    inviteId?: string;
  }>();
  const [revoking, setRevoking] = useState(false);

  const display = formatInviteCode(code ?? "");
  const spoken = display.replace("-", "").split("").join(" ");
  const expiresDate = new Date(Number(expiresAt));
  const expires = `${formatDate(expiresDate)}, ${formatTimeOfDay(expiresDate)}`;
  const roleLabel = role === "dependent" ? "Dependent" : "Caregiver";
  const familyId = familyContext?.family.familyId;

  async function handleShare() {
    try {
      await Share.share({
        message: `Join my family on VitaKin. Sign up, choose "Join a family", then enter this code: ${display}. It expires on ${expires}.`,
      });
    } catch {
      // The person closed the share sheet; nothing to do.
    }
  }

  async function handleCopy() {
    try {
      await Clipboard.setStringAsync(display);
      toast.show("Code copied.");
    } catch {
      toast.show("We could not copy the code. Press and hold it to select it.", "error");
    }
  }

  async function handleRevoke() {
    if (!familyId || !inviteId) return;
    setRevoking(true);
    try {
      await revokeInvite({ familyId, inviteId });
      toast.show("Code cancelled.");
      router.back();
    } catch (e) {
      toast.show(getInviteErrorMessage(e), "error");
      setRevoking(false);
    }
  }

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: "Invite code" }} />

      <AppText color="textSecondary">
        {name
          ? `Share this code with ${name}. They sign up, choose "Join a family" and enter it to link their account.`
          : `Share this code with the new caregiver. They sign up, choose "Join a family" and enter it.`}
      </AppText>

      <Card style={styles.codeCard}>
        <AppText variant="label">{`Role: ${roleLabel}`}</AppText>
        <AppText variant="display" selectable accessibilityLabel={`Invite code: ${spoken}`} style={styles.code}>
          {display}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {`Single use. Expires ${expires}.`}
        </AppText>
      </Card>

      <Button label="Copy code" variant="secondary" icon="copy-outline" onPress={handleCopy} />
      <Button label="Share code" icon="share-outline" onPress={handleShare} />
      {inviteId ? (
        <Button label="Cancel this code" variant="secondary" tone="danger" onPress={handleRevoke} loading={revoking} />
      ) : null}
      <Button label="Done" variant="text" onPress={() => router.back()} disabled={revoking} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  codeCard: { alignItems: "center", gap: spacing.sm },
  code: { letterSpacing: 4, textAlign: "center" },
});