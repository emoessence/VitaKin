//src/app/(auth)/forgot-password.tsx
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Screen } from "@/components/Screen";
import { TextField } from "@/components/TextField";
import { getAuthErrorMessage, sendPasswordReset } from "@/services/authService";
import { validateEmail } from "@/utils/validation";
import { useRouter } from "expo-router";
import { useState } from "react";

/**
 * Figma shows a 3-screen flow (email -> 4-digit code -> new password). Firebase's client SDK only supports
 * an emailed reset LINK, so this is one screen. The code flow needs Cloud Functions (see the summary).
 */
export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSend() {
    const emailError = validateEmail(email);
    setError(emailError);
    setFormError(null);
    if (emailError) return;

    setLoading(true);
    try {
      await sendPasswordReset(email.trim());
      setSentTo(email.trim());
    } catch (err) {
      setFormError(getAuthErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/login"));

  return (
    <Screen
      title="Forgot Your Password?"
      description="Enter your email and we will send you a link to reset your password."
      onBack={goBack}
    >
      {formError && <Banner tone="error" message={formError} />}
      {sentTo && (
        <Banner
          tone="success"
          message={`If an account exists for ${sentTo}, a reset link is on its way. Check your spam folder if you do not see it.`}
        />
      )}
      <TextField
        variant="pill"
        label="Email"
        placeholder="Enter your email"
        icon="mail-outline"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        error={error}
      />
      <Button label={sentTo ? "Send Again" : "Send Reset Link"} onPress={handleSend} loading={loading} />
    </Screen>
  );
}
