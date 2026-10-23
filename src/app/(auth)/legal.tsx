//src/app/(auth)/legal.tsx
import { AppText } from "@/components/AppText";
import { Screen } from "@/components/Screen";
import { useLocalSearchParams, useRouter } from "expo-router";

const DOCS = {
  terms: {
    title: "Terms of Service",
    points: [
      "VitaKin helps families organise health information. It does not diagnose, treat or give medical advice.",
      "AI-assisted information is general and for education only. Always consult a doctor for guidance specific to your condition.",
      "You are responsible for the accuracy of the information you enter for yourself and your family members.",
    ],
  },
  privacy: {
    title: "Privacy Policy",
    points: [
      "We collect only the data needed for the app to work: your email, profile details, and the health information you choose to record.",
      "Access to a family's health information is limited to authorised members of that family group.",
      "Data is sent over HTTPS and handled in line with Malaysia's Personal Data Protection Act (PDPA).",
    ],
  },
} as const;

/** DRAFT wording summarised from the proposal (sections 3.3.2 and 3.6). Replace with your final legal text. */
export default function LegalScreen() {
  const router = useRouter();
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const content = DOCS[doc === "privacy" ? "privacy" : "terms"];

  return (
    <Screen title={content.title} onBack={() => (router.canGoBack() ? router.back() : router.replace("/login"))}>
      <AppText color="textSecondary" variant="caption">
        Draft summary. Final text to be confirmed before release.
      </AppText>
      {content.points.map((p) => (
        <AppText key={p}>{p}</AppText>
      ))}
    </Screen>
  );
}
