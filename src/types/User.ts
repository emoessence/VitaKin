//User.ts
import { Timestamp } from "firebase/firestore";

export interface User {
  userId: string;
  email: string;
  notificationPreference: boolean;
  accessibilityPreference: AccessibilityPreference;
  createdAt: Timestamp;
}

export interface AccessibilityPreference {
  largeText: boolean;
  highContrast: boolean;
  reducedMotion: boolean;
  screenReaderOptimized: boolean;
}