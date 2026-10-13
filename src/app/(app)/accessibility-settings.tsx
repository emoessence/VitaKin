//src/app/(app)/accessibility-settings.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Card } from "@/components/Card";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { borderWidth, getTypography, spacing, TextSizePreference, touchTarget } from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { updateAccessibilityPreference } from "@/services/authService";
import type { AccessibilityPreference } from "@/types/User";
import { Stack } from "expo-router";
import { Fragment, useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";

const SIZES: { value: TextSizePreference; label: string }[] = [
  { value: "default", label: "Default" },
  { value: "large", label: "Large" },
  { value: "extraLarge", label: "Extra large" },
];

/**
 * Figma's text-size slider as three tappable stops. Dragging a thumb is hard with limited
 * dexterity or a screen reader; each stop here is a 48dp radio with a spoken name.
 */
function TextSizeControl({
  value,
  onChange,
}: {
  value: TextSizePreference;
  onChange: (size: TextSizePreference) => void;
}) {
  const { colors } = useTheme();
  const index = Math.max(
    SIZES.findIndex((s) => s.value === value),
    0
  );

  return (
    <View style={styles.sizeControl} accessibilityRole="radiogroup" accessibilityLabel="Text size">
      <View style={styles.sizeHeader} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <AppText variant="caption">A</AppText>
        <AppText variant="label">{SIZES[index].label}</AppText>
        <AppText variant="h2">A</AppText>
      </View>
      <View style={styles.track}>
        {SIZES.map((s, i) => {
          const selected = i === index;
          return (
            <Fragment key={s.value}>
              {i > 0 && (
                <View
                  style={[styles.segment, { backgroundColor: i <= index ? colors.primary : colors.border }]}
                />
              )}
              <Pressable
                onPress={() => onChange(s.value)}
                accessibilityRole="radio"
                accessibilityLabel={s.label}
                accessibilityState={{ selected, checked: selected }}
                style={styles.stopHit}
              >
                <View
                  style={[
                    styles.stop,
                    selected
                      ? {
                          width: 28,
                          height: 28,
                          borderRadius: 14,
                          borderWidth: borderWidth.medium,
                          borderColor: colors.primary,
                          backgroundColor: colors.background,
                        }
                      : { backgroundColor: i < index ? colors.primary : colors.borderStrong },
                  ]}
                />
              </Pressable>
            </Fragment>
          );
        })}
      </View>
    </View>
  );
}

interface ToggleRowProps {
  label: string;
  description?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  topDivider?: boolean;
}

/** The whole row is the switch, so the touch target is the full width, not just the thumb. */
function ToggleRow({ label, description, value, onChange, topDivider }: ToggleRowProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value }}
      style={[
        styles.row,
        topDivider && { borderTopWidth: borderWidth.thin, borderTopColor: colors.border },
      ]}
    >
      <View style={styles.rowText}>
        <AppText>{label}</AppText>
        {description ? (
          <AppText variant="caption" color="textSecondary">
            {description}
          </AppText>
        ) : null}
      </View>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Switch
          value={value}
          trackColor={{ false: colors.borderStrong, true: colors.primary }}
          ios_backgroundColor={colors.borderStrong}
          thumbColor={colors.background}
        />
      </View>
    </Pressable>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="label" header>
        {title}
      </AppText>
      {children}
    </View>
  );
}

/** FR15 / FR16. Every change saves straight away and the whole app restyles (see ThemeContext). */
export default function AccessibilitySettingsScreen() {
  const toast = useToast();
  const { colors } = useTheme();
  const { user, refreshUser } = useAuth();

  // Changes show immediately; they are dropped again if saving fails.
  const [pending, setPending] = useState<Partial<AccessibilityPreference>>({});
  const pref = { ...user?.accessibilityPreference, ...pending };
  const size: TextSizePreference = pref.textSize ?? (pref.largeText ? "large" : "default");
  const preview = getTypography(size).body;

  async function change(changes: Partial<AccessibilityPreference>) {
    if (!user) return;
    setPending((p) => ({ ...p, ...changes }));
    try {
      await updateAccessibilityPreference(user.userId, changes);
      await refreshUser();
    } catch {
      toast.show("We could not save this setting. Please try again.", "error");
    } finally {
      setPending((p) => {
        const next = { ...p };
        (Object.keys(changes) as (keyof AccessibilityPreference)[]).forEach((k) => delete next[k]);
        return next;
      });
    }
  }

  return (
    <Screen edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ headerShown: true, title: "Accessibility" }} />

      {!user ? (
        <Banner tone="error" message="Your settings could not be loaded." />
      ) : (
        <>
          <Section title="Text Size">
            <Card padded={false}>
              <TextSizeControl value={size} onChange={(textSize) => change({ textSize })} />
              <View style={[styles.preview, { borderTopColor: colors.border }]}>
                <AppText style={{ fontSize: preview.fontSize, lineHeight: preview.lineHeight }}>
                  Preview: Metformin 500mg, 1 tablet after food
                </AppText>
              </View>
            </Card>
          </Section>

          <Section title="Display">
            <Card padded={false}>
              <ToggleRow
                label="High contrast mode"
                value={!!pref.highContrast}
                onChange={(highContrast) => change({ highContrast })}
              />
              <ToggleRow
                topDivider
                label="Reduce motion"
                value={!!pref.reducedMotion}
                onChange={(reducedMotion) => change({ reducedMotion })}
              />
            </Card>
          </Section>

          <Section title="Voice Assistance">
            <Card padded={false}>
              <ToggleRow
                label="Screen reader optimisation"
                description="Improves VoiceOver/TalkBack labels"
                value={!!pref.screenReaderOptimized}
                onChange={(screenReaderOptimized) => change({ screenReaderOptimized })}
              />
            </Card>
          </Section>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  sizeControl: { padding: spacing.md, gap: spacing.xs },
  sizeHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  track: { flexDirection: "row", alignItems: "center" },
  segment: { flex: 1, height: 4 },
  stopHit: {
    width: touchTarget.min,
    height: touchTarget.min,
    alignItems: "center",
    justifyContent: "center",
  },
  stop: { width: 16, height: 16, borderRadius: 8 },
  preview: { padding: spacing.md, borderTopWidth: borderWidth.thin },
  row: {
    minHeight: touchTarget.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  rowText: { flex: 1 },
});
