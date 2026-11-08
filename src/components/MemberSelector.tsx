//src/components/MemberSelector.tsx
import { borderWidth, iconSize, radius, spacing, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import type { FamilyMember } from "@/types/FamilyMember";
import { firstName } from "@/utils/family";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Avatar } from "./Avatar";

interface Props {
  members: FamilyMember[];
  /** null = "Everyone" (only when showAll is set). */
  selectedId: string | null;
  onSelect: (memberId: string | null) => void;
  /** Adds an "Everyone" tile first (family-wide caregiver view). */
  showAll?: boolean;
  /** Member to mark with "(you)". */
  ownMemberId?: string;
}

const AVATAR = 48;
const RING = 2;

/**
 * Horizontal avatar strip for caregiver screens (medication, appointments, health).
 * Selected = thick ring + check badge + bold name + screen-reader state (not colour alone).
 */
export function MemberSelector({ members, selectedId, onSelect, showAll, ownMemberId }: Props) {
  const { colors } = useTheme();

  const renderTile = (
    key: string,
    label: string,
    spoken: string,
    selected: boolean,
    onPress: () => void,
    avatar: React.ReactNode
  ) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={spoken}
      accessibilityState={{ selected, checked: selected }}
      style={styles.tile}
    >
      <View
        style={[
          styles.ring,
          { borderColor: selected ? colors.primary : "transparent", borderWidth: borderWidth.medium },
        ]}
      >
        {avatar}
        {selected && (
          <View style={[styles.badge, { backgroundColor: colors.background }]}>
            <Ionicons name="checkmark-circle" size={iconSize.sm} color={colors.primary} />
          </View>
        )}
      </View>
      <AppText variant="caption" numberOfLines={1} style={{ fontWeight: selected ? "700" : "400" }}>
        {label}
      </AppText>
    </Pressable>
  );

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityRole="radiogroup"
      accessibilityLabel="Family member"
    >
      {showAll &&
        renderTile(
          "all",
          "Everyone",
          "Everyone",
          selectedId === null,
          () => onSelect(null),
          <View style={[styles.allCircle, { backgroundColor: colors.field }]}>
            <Ionicons name="people" size={iconSize.md} color={colors.textPrimary} />
          </View>
        )}
      {members.map((m) => {
        const you = m.memberId === ownMemberId;
        const name = firstName(m.name);
        return renderTile(
          m.memberId,
          you ? "You" : name,
          you ? `${name}, you` : name,
          m.memberId === selectedId,
          () => onSelect(m.memberId),
          <Avatar 
            id={m.memberId} 
            name={m.name} 
            size={AVATAR} 
            photoUrl={m.photoUrl} 
            relationship={m.relationship}
          />
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm, paddingVertical: spacing.xs },
  tile: {
    minWidth: touchTarget.min + spacing.md,
    minHeight: touchTarget.min,
    alignItems: "center",
    gap: spacing.xs,
  },
  ring: { padding: RING, borderRadius: radius.pill },
  badge: { position: "absolute", right: -2, bottom: -2, borderRadius: radius.pill },
  allCircle: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
