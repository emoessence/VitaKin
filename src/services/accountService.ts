//src/services/accountService.ts
import { EmailAuthProvider, reauthenticateWithCredential } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { logoutUser } from "./authService";
import { auth, functions } from "./firebaseConfig";
import { unregisterPush } from "./pushService";

/**
 * Permanently deletes the signed-in account and its data (see functions/src/accountDeletion.ts).
 * The password is checked first, and the ID token is refreshed so the server sees a recent login.
 */
export async function deleteMyAccount(password: string): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.email) throw new Error("Please log in again.");
  await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, password));
  await current.getIdToken(true);

  await httpsCallable<{ confirm: true }, { ok: boolean }>(functions, "deleteAccount")({ confirm: true });

  // The server already removed the Auth user and push tokens; clear local state.
  await unregisterPush().catch(() => undefined);
  await logoutUser().catch(() => undefined);
}

export function getDeleteAccountError(error: unknown): { wrongPassword?: boolean; message: string } {
  const code = (error as { code?: string })?.code ?? "";
  const message = (error as { message?: string })?.message ?? "";
  if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
    return { wrongPassword: true, message: "That password is incorrect." };
  }
  if (code === "auth/too-many-requests") return { message: "Too many attempts. Please wait a moment and try again." };
  if (code === "auth/network-request-failed" || code === "functions/unavailable" || code === "functions/deadline-exceeded") {
    return { message: "Cannot connect. Check your internet connection and try again. Nothing is lost if deletion did not finish." };
  }
  if (code === "functions/failed-precondition" || code === "functions/permission-denied") {
    return { message: message || "We could not delete your account." };
  }
  if (error instanceof Error && !("code" in error)) return { message: error.message };
  return { message: "We could not delete your account. Please try again." };
}
