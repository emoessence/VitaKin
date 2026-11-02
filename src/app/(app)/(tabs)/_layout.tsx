//src/app/(app)/(tabs)/_layout.tsx
import { iconSize, layout, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { Tabs, useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type IconName = keyof typeof Ionicons.glyphMap;

/** Four destinations from the wireframes: Home, Medication, Appointments, Health Monitoring. */
const TABS: {
  name: string;
  title: string;
  /** Short label under the icon (Figma: Meds, Appts). Defaults to title. */
  label?: string;
  icon: IconName;
  iconActive: IconName;
}[] = [
  { name: "index", title: "Home", icon: "home-outline", iconActive: "home" },
  { name: "medication", title: "Medication", label: "Meds", icon: "medkit-outline", iconActive: "medkit" },
  { name: "appointment", title: "Appointment", label: "Appts", icon: "calendar-outline", iconActive: "calendar" },
  { name: "health", title: "Health", icon: "heart-outline", iconActive: "heart" },
];

export default function TabsLayout() {
  const { colors, type, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const headerButton = (icon: IconName, label: string, href: "/notifications" | "/profile") => (
    <Pressable
      onPress={() => router.push(href)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        width: touchTarget.min,
        height: touchTarget.min,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={icon} size={iconSize.lg} color={colors.textPrimary} />
    </Pressable>
  );

  // Persistent header actions from the wireframes: notifications and profile.
  const headerActions = () => (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {headerButton("notifications-outline", "Notifications", "/notifications")}
      {headerButton("person-circle-outline", "Profile settings", "/profile")}
    </View>
  );

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: colors.background },
        headerTitleStyle: { color: colors.textPrimary, fontSize: type.h3.fontSize, fontWeight: "600" },
        headerShadowVisible: false,
        headerRight: headerActions,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: { fontSize: type.caption.fontSize, fontWeight: "600" },
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopColor: colors.borderStrong,
          height: layout.bottomNavHeight + insets.bottom,
          paddingTop: 4,
        },
        tabBarItemStyle: { minHeight: touchTarget.min },
        animation: reducedMotion ? "none" : "fade",
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarLabel: t.label ?? t.title,
            tabBarAccessibilityLabel: t.title,
            tabBarIcon: ({ focused, color }) => (
              <Ionicons name={focused ? t.iconActive : t.icon} size={iconSize.md} color={color == null ? undefined : String(color)} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
