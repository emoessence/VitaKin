//src/app/(setup)/join-family.tsx
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Screen } from "@/components/Screen";
import { TextField } from "@/components/TextField";
import { useToast } from "@/components/Toast";
import { useAuth } from "@/context/AuthContext";
import {
  acceptInvite,
  formatInviteCode,
  getInviteErrorMessage,
  normaliseInviteCode,
} from "@/services/inviteService";
import { useRouter } from "expo-router";
import { useState } from "react";

/**
 * A new user redeems an invite code instead of creating their own family.
 *  - dependent invite: the member profile is linked, so ownMember exists and the
 *    route guard moves straight into the app.
 *  - caregiver invite: access is granted but no profile yet, so we go to setup,
 *    which already handles "family exists, own profile missing".
 */
export default function JoinFamilyScreen() {
  const router = useRouter();
  const toast = useToast();
  const { refreshFamily } = useAuth();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleJoin() {
    const clean = normaliseInviteCode(code);
    setFormError(null);
    if (clean.length !== 8) {
      setError("Enter the 8-character code you were given.");
      return;
    }
    setError(undefined);

    setLoading(true);
    try {
      const { role } = await acceptInvite(clean);
      await refreshFamily();
      toast.show("You have joined the family.");
      // Caregivers still need their own profile; dependents are already linked.
      if (role === "caregiver") router.replace("/setup");
    } catch (e) {
      setFormError(getInviteErrorMessage(e));
      setLoading(false);
    }
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/setup"));

  return (
    <Screen
      title="Join a family"
      description="Enter the invite code a family caregiver shared with you."
      onBack={goBack}
    >
      {formError && <Banner tone="error" message={formError} />}
      <TextField
        label="Invite code"
        placeholder="ABCD-1234"
        value={code}
        onChangeText={(t) => setCode(formatInviteCode(t))}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={9}
        error={error}
      />
      <Button label="Join Family" onPress={handleJoin} loading={loading} />
    </Screen>
  );
}
