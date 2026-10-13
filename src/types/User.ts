//User.ts
import type { TextSizePreference } from "@/constants";
import { Timestamp } from "firebase/firestore";

export interface User {
  userId: string;
  email: string;
  notificationPreference: boolean;
  accessibilityPreference: AccessibilityPreference;
  createdAt: Timestamp;
  notificationsSeenAt?: Timestamp; // notifications newer than this show as unread
}

export interface AccessibilityPreference {
  //largeText: boolean;
  textSize?: TextSizePreference; // replaces largeText; largeText is still read as "large" if textSize is missing
  highContrast: boolean;
  reducedMotion: boolean;
  screenReaderOptimized: boolean;
}