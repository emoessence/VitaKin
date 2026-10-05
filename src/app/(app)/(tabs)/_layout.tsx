//src/app/(app)/(tabs)/_layout.tsx
import { iconSize, layout, touchTarget } from "@/constants";
import { useTheme } from "@/context/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { Tabs, useRouter } from "expo-router";
import { Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type IconName = keyof typeof Ionicons.glyphMap;

/** Four destinations from the wireframes: Home, Medication, Appointments, Health Monitoring. */
const TABS: { name: string; title: string; icon: IconName; iconActive: IconName }[] = [
  { name: "index", title: "Home", icon: "home-outline", iconActive: "home" },
  { name: "medication", title: "Medication", icon: "medkit-outline", iconActive: "medkit" },
  { name: "appointments", title: "Appointments", icon: "calendar-outline", iconActive: "calendar" },
  { name: "health", title: "Health", icon: "heart-outline", iconActive: "heart" },
];

export default function TabsLayout() {
  console.log("TabsLayout mounted");
  
  const { colors, type, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // Persistent header action from the wireframes. Notifications icon is added with that screen.
  const profileButton = () => (
    <Pressable
      onPress={() => router.push("/profile")}
      accessibilityRole="button"
      accessibilityLabel="Profile settings"
      style={{
        width: touchTarget.min,
        height: touchTarget.min,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name="person-circle-outline" size={iconSize.lg} color={colors.textPrimary} />
    </Pressable>
  );

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: colors.background },
        headerTitleStyle: { color: colors.textPrimary, fontSize: type.h3.fontSize, fontWeight: "600" },
        headerShadowVisible: false,
        headerRight: profileButton,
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
            tabBarIcon: ({ focused, color }) => (
              <Ionicons name={focused ? t.iconActive : t.icon} size={iconSize.md} color={color} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
