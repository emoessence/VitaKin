//src/components/JoinFamilyForm.tsx
import { useAuth } from "@/context/AuthContext";
import { useAvatarColors } from "@/context/AvatarColorContext";
import {
  acceptInvite,
  formatInviteCode,
  getInviteErrorMessage,
  normaliseInviteCode,
  validateInvite,
  type InvitePreview,
  type JoinProfile,
} from "@/services/inviteService";
import type { AccessRole } from "@/types/FamilyAccess";
import type { Sex } from "@/types/FamilyMember";
import { formatDate, formatTimeOfDay } from "@/utils/date";
import { SEX_OPTIONS } from "@/utils/family";
import { validateDateOfBirth, validateName, validateSex } from "@/utils/validation";
import { useState } from "react";
import { AppText } from "./AppText";
import { Banner } from "./Banner";
import { Button } from "./Button";
import { Card } from "./Card";
import { DateField } from "./DateField";
import { Select } from "./Select";
import { TextField } from "./TextField";
import { useToast } from "./Toast";

interface Props {
  /** Called after the invite is redeemed and the family context has been refreshed. */
  onJoined: (role: AccessRole) => void | Promise<void>;
}

function describe(invite: InvitePreview): string {
  const who = invite.memberName
    ? `You will be linked to the existing profile ${invite.memberName} in ${invite.familyName} as a ${invite.role}.`
    : `You will join ${invite.familyName} as a ${invite.role} with your own profile.`;
  const what =
    invite.role === "caregiver"
      ? "You will be able to view and manage health information for the family."
      : "You will see only your own medications, appointments, health readings and family health history, not other family members' information.";
  const move = !invite.moving
    ? ""
    : invite.newProfile
      ? " Your profile and all your health records will move into this family, and your current family group will be removed."
      : " Your current family group will be removed. This only works if it has no health records.";
  return `${who} ${what}${move}`;
}

/** Step 1: enter the code. Step 2: check who/what you are joining. Step 3: confirm. */
export function JoinFamilyForm({ onJoined }: Props) {
  const toast = useToast();
  const { familyContext, pendingName, refreshFamily } = useAuth();
  const { refresh: refreshAvatarColors } = useAvatarColors();
  
  const [code, setCode] = useState("");
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [name, setName] = useState(pendingName ?? "");
  const [dob, setDob] = useState<Date | null>(null);
  const [sex, setSex] = useState<Sex | null>(null);
  const [profileErrors, setProfileErrors] = useState<{ name?: string; dob?: string; sex?: string }>({});
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // A code without a profile needs a name and date of birth, unless the user already has a profile to bring.
  const needsProfile = !!invite?.newProfile && !familyContext?.ownMember;

  async function handleCheck() {
    const clean = normaliseInviteCode(code);
    setFormError(null);
    if (clean.length !== 8) {
      setError("Enter the 8-character code you were given.");
      return;
    }
    setError(undefined);
    setLoading(true);
    try {
      setInvite(await validateInvite(clean));
    } catch (e) {
      setFormError(getInviteErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  async function handleJoin() {
    if (!invite) return;
    let profile: JoinProfile | undefined;
    if (needsProfile) {
      const next = { name: validateName(name), dob: validateDateOfBirth(dob), sex: validateSex(sex) };
      setProfileErrors(next);
      if (next.name || next.dob || next.sex || !dob || !sex) return;
      profile = { name: name.trim(), dateOfBirth: dob.getTime(), sex };
    }

    setFormError(null);
    setLoading(true);
    try {
      const { role } = await acceptInvite(normaliseInviteCode(code), profile);
      await refreshFamily();
      toast.show("You have joined the family.");
      void refreshAvatarColors();
      await onJoined(role);
    } catch (e) {
      setFormError(getInviteErrorMessage(e));
      setInvite(null); // the code may no longer be usable; start again
    } finally {
      setLoading(false);
    }
  }

  if (invite) {
    const expires = new Date(invite.expiresAt);
    return (
      <>
        {formError && <Banner tone="error" message={formError} />}
        <Card style={{ gap: 8 }}>
          <AppText variant="h3" header>
            {invite.familyName}
          </AppText>
          <AppText variant="label">
            {invite.memberName
              ? `Role: ${invite.role === "caregiver" ? "Caregiver" : "Dependent"} (${invite.memberName})`
              : `Role: ${invite.role === "caregiver" ? "Caregiver" : "Dependent"}`}
          </AppText>
          <AppText>{describe(invite)}</AppText>
          <AppText variant="caption" color="textSecondary">
            {`Code valid until ${formatDate(expires)}, ${formatTimeOfDay(expires)}.`}
          </AppText>
        </Card>

        {needsProfile && (
          <>
            <TextField
              label="Your name"
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              error={profileErrors.name}
            />
            <DateField label="Date of birth" value={dob} onChange={setDob} error={profileErrors.dob} />
            <Select
              label="Sex"
              placeholder="Select sex"
              options={SEX_OPTIONS}
              value={sex}
              onChange={setSex}
              error={profileErrors.sex}
            />
          </>
        )}

        <Button label="Join family" onPress={handleJoin} loading={loading} />
        <Button label="Use a different code" variant="secondary" onPress={() => setInvite(null)} disabled={loading} />
      </>
    );
  }

  return (
    <>
      {formError && <Banner tone="error" message={formError} />}
      <TextField
        label="Invite code"
        value={code}
        onChangeText={(t) => setCode(formatInviteCode(t))}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={9}
        error={error}
      />
      <Button label="Continue" shape="pill" onPress={handleCheck} loading={loading} />
    </>
  );
}