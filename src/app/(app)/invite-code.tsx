//src/app/(app)/invite-code.tsx
import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Screen } from "@/components/Screen";
import { spacing } from "@/constants";
import { formatInviteCode } from "@/services/inviteService";
import { formatDate } from "@/utils/date";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Share, StyleSheet } from "react-native";

/** Shows a freshly created invite code. Params: code, expiresAt (ms), name (dependent invites only). */
export default function InviteCodeScreen() {
  const router = useRouter();
  const { code, expiresAt, name } = useLocalSearchParams<{
    code: string;
    expiresAt: string;
    name?: string;
  }>();

  const display = formatInviteCode(code ?? "");
  const spoken = display.replace("-", "").split("").join(" ");
  const expires = formatDate(new Date(Number(expiresAt)));

  async function handleShare() {
    try {
      await Share.share({
        message: `Join my family on VitaKin. Sign up, choose "Join a family", then enter this code: ${display}. It expires on ${expires}.`,
      });
    } catch {
      // The person closed the share sheet; nothing to do.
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
        <AppText
          variant="display"
          selectable
          accessibilityLabel={`Invite code: ${spoken}`}
          style={styles.code}
        >
          {display}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {`Single use. Expires ${expires}.`}
        </AppText>
      </Card>

      <Button label="Share code" icon="share-outline" onPress={handleShare} />
      <Button label="Done" variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  codeCard: { alignItems: "center", gap: spacing.sm },
  code: { letterSpacing: 4, textAlign: "center" },
});
