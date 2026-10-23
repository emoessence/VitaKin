//src/app/(auth)/login.tsx
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { InlineLink } from "@/components/InlineLink";
import { Screen } from "@/components/Screen";
import { TextField } from "@/components/TextField";
import { getAuthErrorMessage, loginUser } from "@/services/authService";
import { validateEmail } from "@/utils/validation";
import { useRouter } from "expo-router";
import { useState } from "react";

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    const next = { email: validateEmail(email), password: password ? undefined : "Enter your password." };
    setErrors(next);
    setFormError(null);
    if (next.email || next.password) return;

    setLoading(true);
    try {
      await loginUser(email.trim(), password);
      // No navigation: AuthContext picks up the session and the route guard moves us on.
    } catch (error) {
      setFormError(getAuthErrorMessage(error));
      setLoading(false);
    }
  }

  return (
    <Screen title="Login" titleAlign="center">
      {formError && <Banner tone="error" message={formError} />}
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
        error={errors.email}
      />
      <TextField
        variant="pill"
        label="Password"
        placeholder="Enter your password"
        icon="lock-closed-outline"
        value={password}
        onChangeText={setPassword}
        isPassword
        autoComplete="password"
        textContentType="password"
        error={errors.password}
      />
      <InlineLink align="right" linkLabel="Forgot Password?" onPress={() => router.push("/forgot-password")} />
      <Button label="Login" onPress={handleLogin} loading={loading} />
      <InlineLink prefix="Don't have an account?" linkLabel="Sign Up" onPress={() => router.push("/register")} />
    </Screen>
  );
}
