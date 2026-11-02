//src/app/(app)/join-another-family.tsx
import { AppText } from "@/components/AppText";
import { JoinFamilyForm } from "@/components/JoinFamilyForm";
import { Screen } from "@/components/Screen";
import { Stack, useRouter } from "expo-router";

/**
 * Join a family from Profile settings. The server only allows this when the user's
 * current family is an empty one of their own (see acceptInvite); otherwise it explains why not.
 */
export default function JoinAnotherFamilyScreen() {
  const router = useRouter();

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: "Join a family" }} />
      {/* <AppText color="textSecondary">
        Enter the invite code a family caregiver shared with you. 
        You can only join another family if your current one has no other members and no health records. 
        Joining replaces your current family.
      </AppText> */}
      {/* Dependents are linked straight away. Caregivers are sent to setup by the route guard. */}
      {/* <JoinFamilyForm onJoined={(role) => {
        if (role === "dependent") {
          router.replace("/");
        }
      }}/> */}
      <AppText color="textSecondary">
        Enter the invite code a family owner or caregiver shared with you. You can only join another family if you
        are the only person in your current one. If the code is not tied to an existing profile, your profile and
        health records move into the new family and your current family group is removed.
      </AppText>
      <JoinFamilyForm onJoined={() => router.replace("/")} />
    </Screen>
  );
}
