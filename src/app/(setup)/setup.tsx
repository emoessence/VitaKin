//src/app/(setup)/setup.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { DateField } from "@/components/DateField";
import { Screen } from "@/components/Screen";
import { Select } from "@/components/Select";
import { StepProgress } from "@/components/StepProgress";
import { TextField } from "@/components/TextField";
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { createFamily, ensureOwnMemberProfile } from "@/services/familyService";
import type { Sex } from "@/types/FamilyMember";
import { firstName, SEX_OPTIONS } from "@/utils/family";
import { validateDateOfBirth, validateName, validateSex } from "@/utils/validation";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

type Path = "create" | "join";

interface ChoiceCardProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  tag: string;
  selected: boolean;
  onPress: () => void;
}

/** Radio card. Selected = lavender fill + dark border + filled radio (not colour alone). */
function ChoiceCard({ icon, title, description, tag, selected, onPress }: ChoiceCardProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={`${title}. ${description} ${tag}.`}
      accessibilityState={{ selected, checked: selected }}
      style={[
        styles.card,
        {
          borderColor: selected ? colors.primary : colors.borderStrong,
          borderWidth: selected ? borderWidth.medium : borderWidth.thin,
          backgroundColor: selected ? colors.field : colors.background,
        },
      ]}
    >
      <View style={styles.cardTop}>
        <Ionicons name={icon} size={iconSize.md} color={colors.textPrimary} />
        <AppText variant="label" style={styles.flex}>
          {title}
        </AppText>
        <Ionicons
          name={selected ? "radio-button-on" : "radio-button-off"}
          size={iconSize.md}
          color={colors.primary}
        />
      </View>
      <AppText color={selected ? "textPrimary" : "textSecondary"}>{description}</AppText>
      <View style={[styles.tag, { borderColor: colors.primary }]}>
        <AppText variant="caption" style={styles.tagText}>
          {tag}
        </AppText>
      </View>
    </Pressable>
  );
}

export default function SetupScreen() {
  const router = useRouter();
  const { user, familyContext, pendingName, refreshFamily, signOut } = useAuth();
  // Family exists but the own-member write never finished: complete it instead of creating a second family.
  const resuming = !!familyContext && !familyContext.ownMember;
  const needsName = !pendingName; // name normally comes from Sign Up

  // Step 1: create a family or join one. Step 2 (create only): your details.
  const [step, setStep] = useState<1 | 2>(1);
  const [path, setPath] = useState<Path | null>(null);
  const [name, setName] = useState(pendingName ?? "");
  const [dob, setDob] = useState<Date | null>(null);
  const [sex, setSex] = useState<Sex | null>(null);
  const [errors, setErrors] = useState<{ name?: string; dob?: string; sex?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  //const firstName = name.trim().split(" ")[0];
  //const title = step === 2 && firstName && !needsName ? `Welcome, ${firstName}!` : "Welcome!";
  const given = firstName(name);
  const title = step === 2 && given && !needsName ? `Welcome, ${given}!` : "Welcome!";

  function handleContinue() {
    if (path === "create") setStep(2);
    else if (path === "join") router.push("/join-family");
  }

  async function handleFinish() {
    if (!user) return;
    const next = {
      name: needsName ? validateName(name) : undefined,
      dob: validateDateOfBirth(dob),
      sex: validateSex(sex),
    };
    setErrors(next);
    setFormError(null);
    if (next.name || next.dob || next.sex || !sex) return;

    setSaving(true);
    try {
      const details = { name: name.trim(), dateOfBirth: dob as Date, sex };
      if (resuming && familyContext) {
        await ensureOwnMemberProfile(familyContext.family.familyId, user.userId, details);
      } else {
        await createFamily(user.userId, details);
      }
      await refreshFamily(); // route guard moves us into the app once ownMember exists
    } catch (e) {
      console.log("setup failed:", (e as any)?.code, (e as any)?.message);
      setFormError("We could not finish setting up your profile. Check your connection and try again.");
      setSaving(false);
    }
  }

  return (
    <Screen
      title={title}
      description={step === 1 ? "How would you like to get started?" : "Let's set up your profile."}
      onBack={step === 2 ? () => setStep(1) : undefined}
      fixedTop
      footer={<StepProgress current={step} total={2} />}
    >
      {formError && <Banner tone="error" message={formError} />}

      {step === 1 ? (
        <>
          <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="How would you like to get started?">
            <ChoiceCard
              icon="people-outline"
              title={resuming ? "Continue setting up my family" : "Create a family"}
              description="Start a new family health group. You will become its owner and a caregiver."
              tag="For family owners"
              selected={path === "create"}
              onPress={() => setPath("create")}
            />
            <ChoiceCard
              icon="key-outline"
              title="Join an existing family"
              description="Have an invite code? Enter it to join with the role the invite gives you."
              tag="For invited users"
              selected={path === "join"}
              onPress={() => setPath("join")}
            />
          </View>
          <Button label="Continue" onPress={handleContinue} disabled={!path} />
        </>
      ) : (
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
          <Select
            variant="pill"
            label="Sex"
            placeholder="Select your sex"
            options={SEX_OPTIONS}
            value={sex}
            onChange={setSex}
            error={errors.sex}
          />
          <AppText variant="caption" color="textSecondary">
            Used only to suggest the right health check-ups, such as cervical or breast screening.
          </AppText>
          <Button label="Finish Setup" onPress={handleFinish} loading={saving} />
        </>
      )}
      <Button label="Log out" variant="text" onPress={signOut} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: spacing.md },
  card: {
    minHeight: touchTarget.min + 4,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  tag: {
    alignSelf: "flex-start",
    borderWidth: borderWidth.thin,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  tagText: { fontWeight: "600" },
});