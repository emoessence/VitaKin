//authService.ts
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  User as FirebaseUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  Unsubscribe,
  updatePassword,
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { FamilyAccess } from "../types/FamilyAccess";
import { AccessibilityPreference, User } from "../types/User";
import { auth, db } from "./firebaseConfig";
import { COLLECTIONS } from "./serviceUtils";

export const DEFAULT_ACCESSIBILITY_PREFERENCE: AccessibilityPreference = {
  //largeText: false,
  textSize: "default",
  highContrast: false,
  reducedMotion: false,
  screenReaderOptimized: false,
};

export type NotificationPreferenceChanges = Partial<
  Pick<User, "notificationPreference" | "familyMissedDoseAlerts">
>;

function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function createUserDocument(firebaseUser: FirebaseUser): Promise<User> {
  const user: User = {
    userId: firebaseUser.uid,
    email: firebaseUser.email ?? "",
    notificationPreference: true,
    accessibilityPreference: { ...DEFAULT_ACCESSIBILITY_PREFERENCE },
    createdAt: Timestamp.now(),
  };
  await setDoc(doc(db, COLLECTIONS.users, user.userId), user);
  return user;
}

/** Registers a Firebase Auth account and creates the matching users/{uid} document (FR1). */
export async function registerUser(email: string, password: string): Promise<User> {
  const credential = await createUserWithEmailAndPassword(
    auth,
    normaliseEmail(email),
    password
  );
  return createUserDocument(credential.user);
}

/**
 * Signs in. If the account exists in Auth but its profile document is missing
 * (e.g. registration was interrupted), the profile is created.
 */
export async function loginUser(email: string, password: string): Promise<User> {
  const credential = await signInWithEmailAndPassword(
    auth,
    normaliseEmail(email),
    password
  );
  const existing = await getUserProfile(credential.user.uid);
  return existing ?? createUserDocument(credential.user);
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

/** Password reset (FR1). */
export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, normaliseEmail(email));
}

/**
 * Change password (profile settings). Firebase requires a recent login, so the
 * current password is verified first. A wrong current password rejects with
 * auth/wrong-password or auth/invalid-credential.
 */
export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.email) throw new Error("Please log in again.");
  await reauthenticateWithCredential(
    current,
    EmailAuthProvider.credential(current.email, currentPassword)
  );
  await updatePassword(current, newPassword);
}

/** Subscribe to sign-in / sign-out changes. Returns the unsubscribe function. */
export function subscribeToAuthState(
  callback: (firebaseUser: FirebaseUser | null) => void
): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function getUserProfile(userId: string): Promise<User | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.users, userId));
  return snap.exists() ? (snap.data() as User) : null;
}

/** FR16: notification preference. */
export async function updateNotificationPreference(
  userId: string,
  enabled: boolean
): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.users, userId), {
    notificationPreference: enabled,
  });
}

/** FR15/FR16: update one or more accessibility settings without overwriting the rest. */
export async function updateAccessibilityPreference(
  userId: string,
  changes: Partial<AccessibilityPreference>
): Promise<void> {
  const updates: Record<string, boolean | string> = {};
  for (const [key, value] of Object.entries(changes)) {
    if (value !== undefined) {
      updates[`accessibilityPreference.${key}`] = value;
    }
  }
  if (Object.keys(updates).length === 0) return;
  await updateDoc(doc(db, COLLECTIONS.users, userId), updates);
}

/** FR16: update notification settings without overwriting the rest of the user document. */
export async function updateNotificationPreferences(
  userId: string,
  changes: NotificationPreferenceChanges
): Promise<void> {
  const updates = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
  if (Object.keys(updates).length === 0) return;
  await updateDoc(doc(db, COLLECTIONS.users, userId), updates);
}

/**
 * Returns the user's FamilyAccess record (one family per user in this project),
 * or null if they haven't joined or created a family yet.
 */
export async function getUserFamilyAccess(
  userId: string
): Promise<FamilyAccess | null> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.familyAccess),
      where("userId", "==", userId),
      limit(1)
    )
  );
  return snap.empty ? null : (snap.docs[0].data() as FamilyAccess);
}

/** Plain-language messages for Firebase Auth errors (NFR2: varying digital literacy). */
export function getAuthErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code ?? "";
  switch (code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "The email or password is incorrect.";
    case "auth/email-already-in-use":
      return "An account with this email already exists.";
    case "auth/weak-password":
      return "Please choose a stronger password (at least 8 characters).";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Cannot connect. Please check your internet connection.";
    default:
      return "Something went wrong. Please try again.";
  }
}

export async function markNotificationsSeen(userId: string): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.users, userId), { notificationsSeenAt: Timestamp.now() });
}