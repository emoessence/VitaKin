//src/app/(setup)/setup.tsx
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { DateField } from "@/components/DateField";
import { InlineLink } from "@/components/InlineLink";
import { OptionGroup } from "@/components/OptionGroup";
import { Screen } from "@/components/Screen";
import { StepProgress } from "@/components/StepProgress";
import { TextField } from "@/components/TextField";
import { useAuth } from "@/context/AuthContext";
import { createFamily, ensureOwnMemberProfile } from "@/services/familyService";
import { validateDateOfBirth, validateName } from "@/utils/validation";
import { useRouter } from "expo-router";
import { useState } from "react";

type CareMode = "caregiver" | "self" | "both";

const CARE_OPTIONS = [
  { value: "caregiver", label: "Yes, I'm a caregiver" },
  { value: "self", label: "I'm managing my own health" },
  { value: "both", label: "Both" },
] as const;

export default function SetupScreen() {
  const router = useRouter();
  const { user, familyContext, pendingName, refreshFamily, signOut } = useAuth();
  // Family exists but the own-member write never finished: complete it instead of creating a second family.
  const resuming = !!familyContext && !familyContext.ownMember;
  const needsName = !pendingName; // name normally comes from Sign Up

  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState(pendingName ?? "");
  const [dob, setDob] = useState<Date | null>(null);
  // TODO: no field stores this yet. Use it to decide where to land after setup (e.g. prompt caregivers to add a member).
  const [careMode, setCareMode] = useState<CareMode>("caregiver");
  const [errors, setErrors] = useState<{ name?: string; dob?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const firstName = name.trim().split(" ")[0];
  const title = firstName && !needsName ? `Welcome, ${firstName}!` : "Welcome!";

  function handleContinue() {
    const next = { name: needsName ? validateName(name) : undefined, dob: validateDateOfBirth(dob) };
    setErrors(next);
    if (next.name || next.dob) return;
    setStep(2);
  }

  async function handleFinish() {
    if (!user) return;
    setFormError(null);
    setSaving(true);
    try {
      const details = { name: name.trim(), dateOfBirth: dob as Date };
      if (resuming && familyContext) {
        await ensureOwnMemberProfile(familyContext.family.familyId, user.userId, details, "caregiver");
      } else {
        await createFamily(user.userId, details);
      }
      await refreshFamily(); // route guard moves us into the app once ownMember exists
    } catch {
      setFormError("We could not finish setting up your profile. Check your connection and try again.");
      setSaving(false);
    }
  }

  return (
    <Screen
      title={title}
      description={step === 1 ? "Let's set up your profile." : "Are you managing care for family members?"}
      onBack={step === 2 ? () => setStep(1) : undefined}
      footer={<StepProgress current={step} total={2} />}
    >
      {formError && <Banner tone="error" message={formError} />}

      {step === 1 ? (
        <>
          {needsName && (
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
          )}
          <DateField
            variant="pill"
            label="Date of birth"
            placeholder="Enter your date of birth"
            value={dob}
            onChange={setDob}
            error={errors.dob}
          />
          <Button label="Continue" onPress={handleContinue} />
          {!familyContext && (
            <InlineLink
              prefix="Have an invite code?"
              linkLabel="Join a family"
              onPress={() => router.push("/join-family")}
            />
          )}
        </>
      ) : (
        <>
          <OptionGroup
            label="Are you managing care for family members?"
            showLabel={false}
            options={[...CARE_OPTIONS]}
            value={careMode}
            onChange={setCareMode}
          />
          <Button label="Finish Setup" onPress={handleFinish} loading={saving} />
        </>
      )}
      <Button label="Sign out" variant="text" onPress={signOut} />
    </Screen>
  );
}
