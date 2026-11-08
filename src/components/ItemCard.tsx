//src/components/ItemCard.tsx
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import type { FamilyMember } from "@/types/FamilyMember";
import { Ionicons } from "@expo/vector-icons";
import { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Avatar } from "./Avatar";
import { Card } from "./Card";

type IconName = keyof typeof Ionicons.glyphMap;

interface Props {
  /** Whose item this is. Used for the avatar, so the initial is always the real name. */
  member?: FamilyMember;
  /** Text next to the avatar, e.g. "You" or a first name. Omit for dependents (no label, no avatar). */
  memberLabel?: string;
  /** Top-right slot: a <CardTag> or a <CardMenuButton>. */
  right?: ReactNode;
  /** alert = red tint (e.g. a missed dose). Always pair it with a text label such as a "Missed" tag. */
  tone?: "default" | "alert" | "warning";
  /** First line next to the clock icon, e.g. "Today, 1:00 PM". Not drawn when `chip` is set. */
  when?: string;
  /** Text chip for medication and appointment cards. */
  chip?: string[];
  /** Icon displayed instead of the text chip for health cards. */
  chipIcon?: IconName;
  /** Main line: the clock-row layout shows it under `when`; the chip layout shows it first. */
  title: string;
  /** Extra rows under the title (<CardDetail> items). */
  meta?: ReactNode;
  /** Full sentence read by VoiceOver / TalkBack for the tappable area. */
  spoken: string;
  accessibilityHint?: string;
  onOpen?: () => void;
  /** Buttons under the card body. */
  footer?: ReactNode;
}

/**
 * Shared layout for list cards (doses, appointments, suggestions):
 * who it is for + a status/menu slot, a tappable clock/title/meta block, and optional buttons.
 * Each screen decides its own status, tags and buttons and passes them in.
 */
export function ItemCard({
  member,
  memberLabel,
  right,
  tone = "default",
  when,
  chip,
  chipIcon,
  title,
  meta,
  spoken,
  accessibilityHint,
  onOpen,
  footer,
}: Props) {
  const { colors, type } = useTheme();
  const chipMinWidth = Math.round((type.label.fontSize ?? 16) * 4.5);
  const tint =
    tone === "alert"
      ? { backgroundColor: colors.errorSoft, borderColor: colors.error, borderWidth: borderWidth.medium }
      : tone === "warning"
        ? { backgroundColor: colors.warningSoft, borderColor: colors.warning, borderWidth: borderWidth.medium }
        : undefined;
  // The tag sits beside the title when there is no member label to share a row with.
  const hasTop = !!memberLabel;
  const inlineRight = !memberLabel && !!right;

  return (
    <Card style={tint}>
      {hasTop && (
        <View style={styles.top}>
          <View style={styles.who}>
            <Avatar 
              id={member?.memberId} 
              name={member?.name ?? memberLabel} 
              size={24} 
              photoUrl={member?.photoUrl} 
              relationship={member?.relationship} 
            />
            <AppText variant="caption">{memberLabel}</AppText>
          </View>
          {right}
        </View>
      )}

      <Pressable
        onPress={onOpen}
        disabled={!onOpen}
        accessible
        accessibilityRole={onOpen ? "button" : undefined}
        accessibilityLabel={spoken}
        accessibilityHint={onOpen ? accessibilityHint : undefined}
        /* style={[
          chip || chipIcon ? styles.infoChip : styles.info,
          !hasTop && styles.infoNoTop,
        ]} */
        style={[
          chip || chipIcon ? styles.infoChip : styles.info,
          !hasTop && styles.infoNoTop,
        ]}
      >

      {chip ||chipIcon ? (
          <>
            <View
              style={[
                styles.chip,
                {
                  minWidth: chipMinWidth,
                  backgroundColor: tone === "alert" || tone === "warning" ? colors.background : colors.surface,
                  borderColor: colors.background,
                },
              ]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
            {chipIcon ? (
              <Ionicons
                name={chipIcon}
                size={iconSize.lg}
                color={colors.textPrimary}
              />
            ) : (
              chip?.map((line, i) => (
                <AppText key={i} variant="label" style={styles.chipText}>
                  {line}
                </AppText>
              ))
            )}
            </View>

            <View style={styles.chipBody}>
              <View style={styles.titleRow}>
                <AppText variant="bodyLarge" style={styles.flex}>{title}</AppText>
                {inlineRight ? right : null}
              </View>
              {meta ? <View style={styles.meta}>{meta}</View> : null}
            </View>
          </>
        ) : (
          <>
            {when ? (
              <View style={styles.row}>
                <Ionicons
                  name="time-outline"
                  size={iconSize.md}
                  color={colors.textPrimary}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
                <AppText variant="bodyLarge" style={styles.flex}>
                  {when}
                </AppText>
                {inlineRight ? right : null}
              </View>
            ) : null}
            <AppText variant={when ? "body" : "bodyLarge"} style={when ? styles.indent : undefined}>
              {title}
            </AppText>
            {meta ? <View style={[styles.meta, when ? styles.indent : null]}>{meta}</View> : null}
          </>
        )}
      </Pressable>

      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </Card>
  );
}

/** Status label with an icon, for the top-right slot ("Missed", "Taken"). */
export function CardTag({
  icon,
  label,
  tone,
}: {
  icon: IconName;
  label: string;
  tone: "error" | "success" | "warning";
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.tag}>
      <Ionicons
        name={icon}
        size={iconSize.sm}
        color={colors[tone]}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <AppText variant="caption" color={tone} style={styles.tagText}>
        {label}
      </AppText>
    </View>
  );
}

/** One detail line for the `meta` slot. Muted by default; tone="success" for positive states. Icon is optional. */
export function CardDetail({
  icon,
  text,
  tone = "textSecondary",
}: {
  icon?: IconName;
  text: string;
  tone?: "textSecondary" | "success";
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      {icon && (
        <Ionicons
          name={icon}
          size={iconSize.sm}
          color={colors[tone]}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      )}
      <AppText
        variant="caption"
        color={tone}
        style={[styles.flex, tone === "success" && styles.tagText]}
      >
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  //top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: spacing.lg },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  infoNoTop: { paddingTop: 0 },
  who: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
  tag: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  tagText: { fontWeight: "600" },
  menu: {
    width: touchTarget.min,
    height: touchTarget.min,
    marginRight: -spacing.sm,
    marginVertical: -spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  info: { gap: spacing.xs, paddingVertical: spacing.sm, minHeight: touchTarget.min },
  infoChip: {
    flexDirection: "row",
    alignItems: "stretch",   // was "flex-start"
    gap: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: touchTarget.min,
  },
  // Grows with the text size instead of wrapping or clipping.
  chip: {
    minWidth: 64,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: borderWidth.thin,
    alignItems: "center",
    justifyContent: "center",
  },
  chipText: { textAlign: "center" },
  chipBody: { flex: 1, gap: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  meta: { gap: spacing.xs },
  indent: { marginLeft: iconSize.md + spacing.sm },
  footer: { marginTop: spacing.xs },
});
