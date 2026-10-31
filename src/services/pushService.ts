//src/services/pushService.ts
// npx expo install expo-notifications expo-device expo-constants
// Add "expo-notifications" to the plugins array in app.json, and run `eas init` once
// so the project has an EAS projectId (needed to get an Expo push token).
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { deleteDoc, doc, setDoc, Timestamp } from "firebase/firestore";
import { Platform } from "react-native";
import { db } from "./firebaseConfig";

const PUSH_TOKENS = "pushTokens"; // add to COLLECTIONS in serviceUtils.ts if you prefer

// Show reminders as banners even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

let currentDocId: string | null = null;

/** Asks permission (once) and saves this device's push token for the signed-in user. */
export async function registerForPush(userId: string): Promise<void> {
  if (!Device.isDevice) return; // simulators cannot receive push

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Reminders",
      importance: Notifications.AndroidImportance.HIGH,
    });
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error("Missing EAS projectId. Run `eas init`.");
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;

  const id = `${userId}_${token.replace(/[^A-Za-z0-9]/g, "")}`;
  await setDoc(doc(db, PUSH_TOKENS, id), {
    userId,
    token,
    platform: Platform.OS,
    updatedAt: Timestamp.now(),
  });
  currentDocId = id;
}

/** Call BEFORE signing out so the next person on this phone does not receive this user's alerts. */
export async function unregisterPush(): Promise<void> {
  if (!currentDocId) return;
  await deleteDoc(doc(db, PUSH_TOKENS, currentDocId)).catch(() => undefined);
  currentDocId = null;
}
