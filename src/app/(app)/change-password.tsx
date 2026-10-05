//src/app/(app)/change-password.tsx
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Screen } from "@/components/Screen";
import { TextField } from "@/components/TextField";
import { useToast } from "@/components/Toast";
import { changePassword, getAuthErrorMessage } from "@/services/authService";
import { PASSWORD_MIN_LENGTH, validateNewPassword } from "@/utils/validation";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";

const WRONG_PASSWORD_CODES = ["auth/wrong-password", "auth/invalid-credential"];

export default function ChangePasswordScreen() {
  const router = useRouter();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSave() {
    const found = {
      current: current ? undefined : "Enter your current password.",
      next:
        validateNewPassword(next) ??
        (next === current ? "Choose a password different from your current one." : undefined),
      confirm: !confirm
        ? "Enter your new password again."
        : confirm !== next
          ? "The passwords do not match."
          : undefined,
    };
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) return;

    setLoading(true);
    try {
      await changePassword(current, next);
      toast.show("Your password was changed.");
      router.back();
    } catch (error) {
      const code = (error as { code?: string })?.code ?? "";
      if (WRONG_PASSWORD_CODES.includes(code)) {
        setErrors({ current: "Your current password is incorrect." });
      } else if (error instanceof Error && !("code" in error)) {
        setFormError(error.message);
      } else {
        setFormError(getAuthErrorMessage(error));
      }
      setLoading(false);
    }
  }

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: "Change password" }} />
      {formError && <Banner tone="error" message={formError} />}
      <TextField
        label="Current password"
        placeholder="Enter your current password"
        value={current}
        onChangeText={setCurrent}
        isPassword
        autoComplete="current-password"
        textContentType="password"
        error={errors.current}
      />
      <TextField
        label="New password"
        placeholder="Enter a new password"
        value={next}
        onChangeText={setNext}
        isPassword
        autoComplete="new-password"
        textContentType="newPassword"
        helper={`At least ${PASSWORD_MIN_LENGTH} characters.`}
        error={errors.next}
      />
      <TextField
        label="Confirm new password"
        placeholder="Enter the new password again"
        value={confirm}
        onChangeText={setConfirm}
        isPassword
        autoComplete="new-password"
        textContentType="newPassword"
        error={errors.confirm}
      />
      <Button label="Save Password" onPress={handleSave} loading={loading} />
    </Screen>
  );
}
