//src/app/(setup)/join-family.tsx
import { JoinFamilyForm } from "@/components/JoinFamilyForm";
import { Screen } from "@/components/Screen";
import { useRouter } from "expo-router";

/**
 * A new user redeems an invite code instead of creating their own family.
 *  - dependent invite: the member profile is linked, so ownMember exists and the
 *    route guard moves straight into the app.
 *  - caregiver invite: access is granted but no profile yet, so we go to setup,
 *    which already handles "family exists, own profile missing".
 */
export default function JoinFamilyScreen() {
  const router = useRouter();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/setup"));

  return (
    <Screen
      title="Join a family"
      description="Enter the invite code a family caregiver shared with you."
      onBack={goBack}
    >
    <JoinFamilyForm onJoined={() => router.replace("/")} />
    </Screen>
  );
}
