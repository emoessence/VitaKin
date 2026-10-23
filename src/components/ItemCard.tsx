//src/components/ItemCard.tsx
import { borderWidth, iconSize, spacing, touchTarget } from "@/constants";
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
  /**
   * alert = red tint (e.g. a missed dose); warning = amber tint (e.g. a reading that needs attention).
   * Always pair a tint with a text label such as a "Missed" or "Attention" tag.
   */
  tone?: "default" | "alert" | "warning";
  /** Large first line above the time, e.g. a health reading "128/82 mmHg". Omit for doses and appointments. */
  value?: string;
  /** Line next to the clock icon, e.g. "Today, 1:00 PM". */
  when: string;
  /** Line indented under the clock row, e.g. a medication name. Omit when `value` says it all. */
  title?: string;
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
  value,
  when,
  title,
  meta,
  spoken,
  accessibilityHint,
  onOpen,
  footer,
}: Props) {
  const { colors } = useTheme();
  const tint =
    tone === "alert"
      ? { backgroundColor: colors.errorSoft, borderColor: colors.error, borderWidth: borderWidth.medium }
      : tone === "warning"
        ? { backgroundColor: colors.warningSoft, borderColor: colors.warning, borderWidth: borderWidth.medium }
        : undefined;

  return (
    <Card style={tint}>
      <View style={styles.top}>
        <View style={styles.who}>
          {memberLabel ? (
            <>
              <Avatar id={member?.memberId} name={member?.name ?? memberLabel} size={24} photoUrl={member?.photoUrl} />
              <AppText variant="caption">{memberLabel}</AppText>
            </>
          ) : null}
        </View>
        {right}
      </View>

      <Pressable
        onPress={onOpen}
        disabled={!onOpen}
        accessible
        accessibilityRole={onOpen ? "button" : undefined}
        accessibilityLabel={spoken}
        accessibilityHint={onOpen ? accessibilityHint : undefined}
        hitSlop={touchTarget.hitSlop}
        style={[styles.info, !footer && styles.infoNoFooter]}
      >
        {value ? (
          <AppText variant="h3" style={styles.value}>
            {value}
          </AppText>
        ) : null}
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
        </View>
        {title ? <AppText style={styles.indent}>{title}</AppText> : null}
        {meta ? <View style={[styles.meta, styles.indent]}>{meta}</View> : null}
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

/** "⋮" button for the top-right slot. */
export function CardMenuButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.menu}>
      <Ionicons name="ellipsis-vertical" size={iconSize.md} color={colors.textPrimary} />
    </Pressable>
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
  value: { fontWeight: "700" },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: spacing.lg },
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
  infoNoFooter: { paddingBottom: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  meta: { gap: spacing.xs },
  indent: { marginLeft: iconSize.md + spacing.sm },
  footer: { marginTop: spacing.xs },
});
