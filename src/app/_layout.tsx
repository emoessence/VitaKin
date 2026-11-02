//src/app/_layout.tsx
import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { SplashScreen } from "@/components/SplashScreen";
import { ToastProvider } from "@/components/Toast";
import { spacing } from "@/constants";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ThemeProvider, useTheme } from "@/context/ThemeContext";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";

/* export const unstable_settings = {
  anchor: "(auth)",
}; */

export default function RootLayout() {
  // AuthProvider sits outside ThemeProvider: the theme reads the user's accessibility preferences.
  // ToastProvider sits inside ThemeProvider (it uses the theme) and outside the navigator
  // so a toast survives router.back().
  return (
    <AuthProvider>
      <ThemeProvider>
        <ToastProvider>
          <RootNavigator />
        </ToastProvider>
        {/* <RootNavigator /> */}
      </ThemeProvider>
    </AuthProvider>
  );
}

function RootNavigator() {
  const { status, needsSetup, loadError, retry, signOut } = useAuth();
  const { colors } = useTheme();

  if (status === "loading") return <SplashScreen />;

  if (status === "error") {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          padding: spacing.lg,
          gap: spacing.md,
          backgroundColor: colors.background,
        }}
      >
        <AppText variant="h2" header>
          Something went wrong
        </AppText>
        <AppText color="textSecondary">{loadError}</AppText>
        <Button label="Try again" onPress={retry} />
        <Button label="Sign out" variant="secondary" onPress={signOut} />
      </View>
    );
  }

  const signedOut = status === "signedOut";
  const signedIn = status === "signedIn";

  /* const pathName = usePathname();
  console.log("[RootNavigator]", {
    pathName,
    status,
    needsSetup,
    signedOut,
    signedIn,
  }); */

  // Route guards: logged out -> (auth), no family/own profile -> (setup), else -> (app).
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={signedOut}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && needsSetup} redirectTo={"/login"}>
          <Stack.Screen name="(setup)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !needsSetup} redirectTo={"/(setup)/setup"}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
