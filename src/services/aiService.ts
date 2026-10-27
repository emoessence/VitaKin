// src/services/aiService.ts
import { httpsCallable } from "firebase/functions";
import { functions } from "./firebaseConfig";

export async function fetchMedicationInfo(name: string) {
  const fn = httpsCallable<{ name: string }, { found: boolean; purpose?: string; sideEffects?: string[]; source?: string }>(
    functions, "getMedicationInfo");
  return (await fn({ name })).data;
}