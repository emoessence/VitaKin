//src/components/InviteRoleDialog.tsx
import { radius, spacing } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import type { AccessRole } from "@/types/FamilyAccess";
import { useEffect, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { OptionGroup, type Option } from "./OptionGroup";

const OPTIONS: Option<AccessRole>[] = [
  { value: "dependent", label: "Dependent", description: "Sees and manages only their own health information." },
  { value: "caregiver", label: "Caregiver", description: "Can view and manage health information for the whole family." },
];

interface Props {
  visible: boolean;
  title: string;
  message?: string;
  loading?: boolean;
  onConfirm: (role: AccessRole) => void;
  onCancel: () => void;
}

/** Owner picks which role an invite gives. */
export function InviteRoleDialog({ visible, title, message, loading = false, onConfirm, onCancel }: Props) {
  const { colors, reducedMotion } = useTheme();
  const [role, setRole] = useState<AccessRole>("dependent");

  useEffect(() => {
    if (visible) setRole("dependent");
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType={reducedMotion ? "none" : "fade"} onRequestClose={onCancel}>
      <View style={[styles.scrim, { backgroundColor: colors.overlay }]}>
        <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: colors.background }]}>
          <AppText variant="h3" header>
            {title}
          </AppText>
          {message ? <AppText color="textSecondary">{message}</AppText> : null}
          <OptionGroup label="Role" showLabel={false} options={OPTIONS} value={role} onChange={setRole} />
          <Button label="Create invite code" onPress={() => onConfirm(role)} loading={loading} />
          <Button label="Cancel" variant="secondary" onPress={onCancel} disabled={loading} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: "center", padding: spacing.lg },
  dialog: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
});