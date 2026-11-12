//src/app/(app)/accessibility-settings.tsx
import { AppText } from "@/components/AppText";
import { Banner } from "@/components/Banner";
import { Card } from "@/components/Card";
import { Screen } from "@/components/Screen";
import { useToast } from "@/components/Toast";
import { ToggleRow } from "@/components/ToggleRow";
import {
  borderWidth,
  clampTextScale,
  getTypography,
  iconSize,
  resolveTextScale,
  spacing,
  TEXT_SCALE_MAX,
  TEXT_SCALE_MIN,
  TEXT_SCALE_STEP,
  touchTarget,
} from "@/constants";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { updateAccessibilityPreference } from "@/services/authService";
import type { AccessibilityPreference } from "@/types/User";
import { Ionicons } from "@expo/vector-icons";
import Slider from "@react-native-community/slider";
import { Stack } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

/**
 * Smooth text size slider (100% to 200%, 5% steps) with - / + buttons.
 * - The preview updates while dragging, but the setting is saved on release. Restyling the whole
 *   screen mid-drag would move the slider away from the finger.
 * - The buttons are the alternative for people who cannot drag precisely; screen readers can also
 *   adjust the slider itself (swipe up / down).
 * - If an assistive technology moves the slider without a "release", the value is saved after a short pause.
 */
function TextSizeControl({ value, onCommit }: { value: number; onCommit: (scale: number) => void }) {
  const { colors } = useTheme();
  const [live, setLive] = useState(value);
  const sliding = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saved = useRef(value);
  saved.current = value;

  useEffect(() => {
    if (!sliding.current) setLive(value);
  }, [value]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const commit = (v: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const next = clampTextScale(v);
    if (Math.abs(next - saved.current) < 0.001) return;
    onCommit(next);
  };

  const nudge = (direction: 1 | -1) => {
    const next = clampTextScale(live + direction * TEXT_SCALE_STEP);
    setLive(next);
    commit(next);
  };

  const percent = Math.round(live * 100);
  const preview = getTypography(live).body;
  const atMin = live <= TEXT_SCALE_MIN;
  const atMax = live >= TEXT_SCALE_MAX;

  const stepButton = (direction: 1 | -1, disabled: boolean) => (
    <Pressable
      onPress={() => nudge(direction)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={direction === 1 ? "Increase text size" : "Decrease text size"}
      accessibilityState={{ disabled }}
      style={[styles.step, { borderColor: colors.primary, opacity: disabled ? 0.45 : 1 }]}
    >
      <Ionicons name={direction === 1 ? "add" : "remove"} size={iconSize.md} color={colors.primary} />
    </Pressable>
  );

  return (
    <View>
      <View style={styles.sizeControl}>
        <View style={styles.sizeHeader}>
          <AppText variant="label" accessibilityElementsHidden importantForAccessibility="no">
            Text size
          </AppText>
          <AppText variant="label">{`${percent}%`}</AppText>
        </View>
        <View style={styles.sliderRow}>
          {stepButton(-1, atMin)}
          <Slider
            style={styles.slider}
            minimumValue={TEXT_SCALE_MIN}
            maximumValue={TEXT_SCALE_MAX}
            step={TEXT_SCALE_STEP}
            value={live}
            minimumTrackTintColor={colors.primary}
            maximumTrackTintColor={colors.borderStrong}
            thumbTintColor={colors.primary}
            accessibilityLabel="Text size"
            accessibilityValue={{ min: 100, max: 200, now: percent, text: `${percent} percent` }}
            onSlidingStart={() => {
              sliding.current = true;
            }}
            onValueChange={(v) => {
              setLive(v);
              if (!sliding.current) {
                if (timer.current) clearTimeout(timer.current);
                timer.current = setTimeout(() => commit(v), 800);
              }
            }}
            onSlidingComplete={(v) => {
              sliding.current = false;
              setLive(v);
              commit(v);
            }}
          />
          {stepButton(1, atMax)}
        </View>
      </View>
      <View style={[styles.preview, { borderTopColor: colors.border }]}>
        <AppText style={{ fontSize: preview.fontSize, lineHeight: preview.lineHeight }}>
          Preview: Metformin 500mg, 1 tablet after food
        </AppText>
      </View>
    </View>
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
  const { osReducedMotion } = useTheme();
  const { user, refreshUser } = useAuth();

  // Changes show immediately; they are dropped again if saving fails.
  const [pending, setPending] = useState<Partial<AccessibilityPreference>>({});
  const pref = { ...user?.accessibilityPreference, ...pending };
  const scale = resolveTextScale(pref);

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
              <TextSizeControl value={scale} onCommit={(textScale) => change({ textScale })} />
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
                description={
                  osReducedMotion ? "On because Reduce Motion is turned on in your phone's settings." : undefined
                }
                value={!!pref.reducedMotion || osReducedMotion}
                disabled={osReducedMotion}
                onChange={(reducedMotion) => change({ reducedMotion })}
              />
            </Card>
          </Section>

          <Section title="Screen reader">
            <Card padded={false}>
              <ToggleRow
                label="Screen reader optimisation"
                description="Longer messages, full dates and units, and no animations. Enable VoiceOver or TalkBack in your phone settings."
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
  sliderRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  slider: { flex: 1, height: touchTarget.min },
  step: {
    width: touchTarget.min,
    height: touchTarget.min,
    borderRadius: touchTarget.min / 2,
    borderWidth: borderWidth.medium,
    alignItems: "center",
    justifyContent: "center",
  },
  preview: { padding: spacing.md, borderTopWidth: borderWidth.thin },
});
