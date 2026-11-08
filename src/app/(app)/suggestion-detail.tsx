//src/app/(app)/suggestion-detail.tsx
import { AppText } from "@/components/AppText";
import { Avatar } from "@/components/Avatar";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { iconSize, spacing } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useFocusLoad } from "@/hooks/useFocusLoad";
import { getFamilyMember } from "@/services/familyService";
import {
  dismissSuggestion,
  fetchSuggestionExplanation,
  type SuggestionExplanation,
} from "@/services/suggestionService";
import { getServiceErrorMessage } from "@/utils/family";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

function InfoRow({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Ionicons
        name={icon}
        size={iconSize.md}
        color={colors.textPrimary}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <AppText style={styles.flex}>{text}</AppText>
    </View>
  );
}

/**
 * Details for one suggestion. Opened from the Appointment tab with the suggestion passed as params
 * (suggestions are computed on the server, so there is no document to load).
 * The explanation is fetched only when the person asks, like "Get information" on a medication.
 */
export default function SuggestionDetailScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const { familyContext } = useAuth();
  const p = useLocalSearchParams<{
    memberId: string;
    guidelineId: string;
    doseNumber?: string;
    title: string;
    when?: string;
    type?: string;
    source?: string;
    reason?: string;
  }>();

  const familyId = familyContext?.family.familyId;
  const ownMember = familyContext?.ownMember;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";
  const doseNumber = Number(p.doseNumber ?? 0);
  const isVaccination = p.type === "vaccination";

  const [info, setInfo] = useState<SuggestionExplanation | null>(null);
  const [infoLoading, setInfoLoading] = useState(false);
  const [busy, setBusy] = useState<"dismiss" | "given" | null>(null);
  const [confirmGiven, setConfirmGiven] = useState(false);

  const { data: member, loading, error, reload } = useFocusLoad(async () => {
    if (!familyId || !p.memberId) return null;
    if (!isCaregiver && p.memberId !== ownMember?.memberId) return null;
    const m = ownMember?.memberId === p.memberId ? ownMember : await getFamilyMember(p.memberId).catch(() => null);
    return m && m.familyId === familyId ? m : null;
  }, [familyId, p.memberId, isCaregiver, ownMember?.memberId]);

  async function handleGetInfo() {
    if (!familyId) return;
    setInfoLoading(true);
    try {
      setInfo(await fetchSuggestionExplanation(familyId, p.guidelineId, doseNumber));
    } catch {
      toast.show("We could not get this information. Please try again.", "error");
    } finally {
      setInfoLoading(false);
    }
  }

  function handleAccept() {
    // replace, so going back from the form returns to the list rather than this screen
    router.replace({
      pathname: "/appointment-form",
      params: {
        memberId: p.memberId,
        title: p.title,
        type: p.type,
        source: "ai_suggested",
        guidelineId: p.guidelineId,
        doseNumber: String(doseNumber),
      },
    });
  }

  async function handleHide(reason: "dismissed" | "already_done") {
    if (!familyId) return;
    setBusy(reason === "dismissed" ? "dismiss" : "given");
    try {
      await dismissSuggestion(familyId, p.memberId, p.guidelineId, doseNumber, reason);
      toast.show(
        reason === "dismissed" ? "Suggestion dismissed." : "Noted. We will suggest the next dose when it is due."
      );
      router.back();
    } catch (e) {
      toast.show(getServiceErrorMessage(e, "We could not save this. Please try again."), "error");
      setBusy(null);
      setConfirmGiven(false);
    }
  }

  const footer = member ? (
    <View style={styles.footer}>
      <View style={styles.flex}>
        <Button label="Accept" onPress={handleAccept} disabled={busy !== null} />
      </View>
      <View style={styles.flex}>
        <Button
          label="Dismiss"
          variant="secondary"
          tone="danger"
          onPress={() => handleHide("dismissed")}
          loading={busy === "dismiss"}
          disabled={busy === "given"}
        />
      </View>
    </View>
  ) : undefined;

  return (
    <Screen edges={["bottom", "left", "right"]} footer={footer}>
      <Stack.Screen options={{ headerShown: true, title: isVaccination ? "Vaccination suggestion" : "Suggestion details" }} />

      {loading ? (
        <ActivityIndicator accessibilityLabel="Loading suggestion" />
      ) : error ? (
        <>
          <Banner tone="error" message={error} />
          <Button label="Try again" variant="secondary" onPress={reload} />
        </>
      ) : !member ? (
        <Banner tone="error" message="This suggestion could not be found." />
      ) : (
        <>
          <View style={styles.heading}>
            <AppText variant="h2" header style={styles.center}>
              {p.title}
            </AppText>
            {isCaregiver && (
              <View style={styles.row}>
                <Avatar id={member.memberId} name={member.name} size={24} photoUrl={member.photoUrl} />
                <AppText variant="label">{member.memberId === ownMember?.memberId ? "You" : member.name}</AppText>
              </View>
            )}
          </View>

          {p.reason ? (
            <Card style={styles.info}>
              <InfoRow icon="person-outline" text={`Why you see this: ${p.reason}`} />
            </Card>
          ) : null}

          {p.source ? (
            <AppText variant="caption" color="textSecondary">{`Source: ${p.source}`}</AppText>
          ) : null}

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <AppText variant="label" header>
                About this suggestion
              </AppText>
              {info?.found && (
                <View style={styles.row}>
                  <Ionicons
                    name="rocket-outline"
                    size={iconSize.sm}
                    color={colors.aiBadge}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                  <AppText variant="caption" color="aiBadge">
                    AI-assisted
                  </AppText>
                </View>
              )}
            </View>

            {info ? (
              <>
                {info.facts.map((f) => (
                  <InfoRow key={f} icon="information-circle-outline" text={f} />
                ))}
                {info.found && info.purpose ? (
                  <>
                    <AppText>{info.purpose}</AppText>
                    {info.whatToExpect && info.whatToExpect.length > 0 && (
                      <>
                        <AppText variant="label">What to expect</AppText>
                        {info.whatToExpect.map((w) => (
                          <AppText key={w}>{`• ${w}`}</AppText>
                        ))}
                      </>
                    )}
                    {info.infoSource ? (
                      <AppText variant="caption" color="textSecondary">{`Information from ${info.infoSource}`}</AppText>
                    ) : null}
                  </>
                ) : (
                  <AppText color="textSecondary">
                    We couldn't find reliable information for this suggestion.
                  </AppText>
                )}
              </>
            ) : (
              <>
                <AppText color="textSecondary">
                  The explanation and schedule details have not been loaded for this suggestion yet.
                </AppText>
                <Button
                  label="Get information"
                  variant="secondary"
                  icon="rocket-outline"
                  onPress={handleGetInfo}
                  loading={infoLoading}
                  accessibilityHint="Looks up general information from a trusted source. AI-assisted."
                />
              </>
            )}
          </View>

          {doseNumber > 0 && (
            <Card style={styles.info}>
              <AppText variant="label">Already had this dose?</AppText>
              <AppText color="textSecondary">
                If it was given before you started using the app, record it so we suggest the next dose instead.
              </AppText>
              <Button
                label="Mark as already given"
                variant="secondary"
                onPress={() => setConfirmGiven(true)}
                disabled={busy !== null}
              />
            </Card>
          )}

          <View style={styles.row}>
            <Ionicons
              name="warning-outline"
              size={iconSize.sm}
              color={colors.warning}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <AppText variant="caption" color="warning" style={styles.flex}>
              This is general information, not medical advice. Consult a doctor for guidance specific to your
              condition.
            </AppText>
          </View>
        </>
      )}

      <ConfirmDialog
        visible={confirmGiven}
        title="Mark as already given?"
        message="This dose and any earlier doses in the series will be recorded as given, and the next dose will be suggested when it is due. This cannot be undone."
        confirmLabel="Mark as already given"
        cancelLabel="Not yet"
        loading={busy === "given"}
        onConfirm={() => handleHide("already_done")}
        onCancel={() => setConfirmGiven(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  heading: { alignItems: "center", gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  info: { gap: spacing.sm },
  section: { gap: spacing.sm },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  footer: { flexDirection: "row", gap: spacing.md },
});
