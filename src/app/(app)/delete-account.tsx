//src/app/(app)/delete-account.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Screen } from "@/components/Screen";
import { TextField } from "@/components/TextField";
import { borderWidth, iconSize, spacing } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { deleteMyAccount, getDeleteAccountError } from "@/services/accountService";
import { isFamilyCreator } from "@/services/familyService";
import { Ionicons } from "@expo/vector-icons";
import { Stack } from "expo-router";
import { useState } from "react";
import { View } from "react-native";


export default function DeleteAccountScreen() {
  const { familyContext } = useAuth();
  const { colors } = useTheme();
  const isOwner = !!familyContext && isFamilyCreator(familyContext.family, familyContext.access.userId);

  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const deleted = isOwner
    ? [
        "Your family group and every profile in it, including profiles you manage for others",
        "All medications and dose history",
        "All appointments, health readings and family health history",
        "Your login details and notification settings",
      ]
    : [
        "Your profile and all your health records",
        "Your login details and notification settings",
      ];

  const kept = isOwner
    ? []
    : [
        "Other family members' profiles and health records",
        "Appointments you added for others (your name will be removed)",
      ];

  const bullets = (items: string[]) =>
    items.map((text) => (
      <View key={text} style={{ flexDirection: "row", gap: spacing.sm }} accessible accessibilityLabel={text}>
        <AppText accessibilityElementsHidden importantForAccessibility="no">•</AppText>
        <AppText style={{ flex: 1 }}>{text}</AppText>
      </View>
    ));

  function handleContinue() {
    setFormError(null);
    if (!password) {
      setError("Enter your password to continue.");
      return;
    }
    setError(undefined);
    setConfirming(true);
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteMyAccount(password);
      // Success: the session ends and the route guard moves to Login. Nothing more to do here.
    } catch (e) {
      const { wrongPassword, message } = getDeleteAccountError(e);
      if (wrongPassword) setError(message);
      else setFormError(message);
      setConfirming(false);
      setDeleting(false);
    }
  }

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: "Delete my account" }} />

      {formError && <Banner tone="error" message={formError} />}

      {/* <Card style={{ gap: 8 }}>
        <AppText variant="label" header>
          What will be deleted
        </AppText>
        {isOwner ? (
          <>
            <AppText>
              As the family owner, deleting your account will also delete the entire family group, 
              including all profiles, medications, dose history, appointments, health readings and family health history.
            </AppText>
            <AppText color="textSecondary">
              If other family members have their own accounts, remove their access first in Manage family access.
            </AppText>
          </>
        ) : (
          <>
            <AppText>
              Your profile and all your health records will be deleted. Other family members' information will remain.
            </AppText>
            <AppText color="textSecondary">
              Appointments you added for others will remain, but your name will be removed.
            </AppText>
          </>
        )}
        <AppText>
          Your login details and notification settings will also be deleted. This cannot be undone.
        </AppText>
      </Card>
 */}

      <Card
        style={
          isOwner
            ? { gap: spacing.sm, backgroundColor: colors.errorSoft, borderColor: colors.error, borderWidth: borderWidth.medium }
            : { gap: spacing.sm }
        }
      >
        {isOwner && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
            <Ionicons name="warning-outline" size={iconSize.md} color={colors.error} accessibilityElementsHidden importantForAccessibility="no" />
            <AppText variant="label" color="error">You own this family group</AppText>
          </View>
        )}

        <AppText variant="label" header>What will be deleted</AppText>
        {bullets(deleted)}

        {kept.length > 0 && (
          <>
            <AppText variant="label" header>What stays</AppText>
            {bullets(kept)}
          </>
        )}

        {isOwner && (
          <AppText color="textSecondary">
            If other people have their own accounts in your family, unlink them first in Manage family access.
          </AppText>
        )}
        <AppText variant="label">This cannot be undone.</AppText>
      </Card>

      <TextField
        label="Your password"
        placeholder="Enter your password to confirm"
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          setError(undefined);
        }}
        isPassword
        autoComplete="current-password"
        textContentType="password"
        error={error}
      />

      <Button label="Delete my account" variant="secondary" tone="danger" onPress={handleContinue} />

      <ConfirmDialog
        visible={confirming}
        title="Delete your account permanently?"
        message={
          isOwner
            ? "Your family group and all its health information will be permanently deleted. This cannot be undone."
            : "Your profile, health records and login will be permanently deleted. This cannot be undone."
        }
        confirmLabel="Delete permanently"
        destructive
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirming(false)}
      />
    </Screen>
  );
}
