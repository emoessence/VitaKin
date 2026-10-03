import { useRouter } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Checkbox } from "@/components/Checkbox";
import { InlineLink } from "@/components/InlineLink";
import { Screen } from "@/components/Screen";
import { TextField } from "@/components/TextField";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { getAuthErrorMessage, registerUser } from "@/services/authService";
import { PASSWORD_MIN_LENGTH, validateEmail, validateName, validateNewPassword } from "@/utils/validation";

export default function RegisterScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { setPendingName } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const openLegal = (doc: "terms" | "privacy") => router.push({ pathname: "/legal", params: { doc } });

  async function handleRegister() {
    const next = {
      name: validateName(name),
      email: validateEmail(email),
      password: validateNewPassword(password),
      terms: agreed ? undefined : "Agree to the Terms of Service and Privacy Policy to continue.",
    };
    setErrors(next);
    setFormError(null);
    if (Object.values(next).some(Boolean)) return;

    setLoading(true);
    setPendingName(name.trim()); // carried to profile setup; User documents have no name field
    try {
      await registerUser(email.trim(), password);
      // Route guard sends new accounts to profile setup once AuthContext has loaded.
    } catch (error) {
      setPendingName(null);
      setFormError(getAuthErrorMessage(error));
      setLoading(false);
    }
  }

  const goToLogin = () => (router.canGoBack() ? router.back() : router.replace("/login"));
  const linkStyle = { color: colors.link, textDecorationLine: "underline" as const, fontWeight: "600" as const };

  return (
    <Screen title="Sign Up" titleAlign="center">
      {formError && <Banner tone="error" message={formError} />}
      <TextField
        variant="pill"
        label="Name"
        placeholder="Enter your name"
        icon="person-outline"
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        error={errors.name}
      />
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
        autoComplete="new-password"
        textContentType="newPassword"
        helper={`At least ${PASSWORD_MIN_LENGTH} characters.`}
        error={errors.password}
      />
      <Checkbox
        checked={agreed}
        onChange={setAgreed}
        label="I agree to the VitaKin Terms of Service and Privacy Policy"
        error={errors.terms}
        actions={[
          { name: "terms", label: "Read Terms of Service" },
          { name: "privacy", label: "Read Privacy Policy" },
        ]}
        onAction={(a) => openLegal(a === "privacy" ? "privacy" : "terms")}
      >
        <AppText variant="caption">
          I agree to the VitaKin{" "}
          <Text style={linkStyle} onPress={() => openLegal("terms")}>
            Terms of Service
          </Text>{" "}
          and{" "}
          <Text style={linkStyle} onPress={() => openLegal("privacy")}>
            Privacy Policy
          </Text>
          .
        </AppText>
      </Checkbox>
      <Button label="Sign Up" onPress={handleRegister} loading={loading} />
      <InlineLink prefix="Already have an account?" linkLabel="Log In" onPress={goToLogin} />
    </Screen>
  );
}
