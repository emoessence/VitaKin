//familyHealthHistory.ts
import {
    collection,
    deleteDoc,
    doc,
    getDocs,
    query,
    QueryConstraint,
    setDoc,
    Timestamp,
    updateDoc,
    where,
} from "firebase/firestore";
import {
    FamilyHealthHistory,
    HereditaryCondition,
} from "../types/FamilyHealthHistory";
import { db } from "./firebaseConfig";
import { COLLECTIONS, stripUndefined } from "./serviceUtils";

export interface CreateHistoryInput {
  familyId: string;
  memberId: string;
  condition: HereditaryCondition;
  customConditionName?: string; // required when condition === "other"
  affectedRelative?: string;
  ageAtDiagnosis?: number;
  notes?: string;
}

export interface UpdateHistoryInput {
  condition?: HereditaryCondition;
  customConditionName?: string;
  affectedRelative?: string;
  ageAtDiagnosis?: number;
  notes?: string;
}

/** Display labels for the condition picker; priority conditions (FR14) first. */
export const CONDITION_LABELS: Record<HereditaryCondition, string> = {
  diabetes: "Diabetes",
  heartDisease: "Heart disease",
  hypertension: "Hypertension",
  cancer: "Cancer",
  asthmaRespiratory: "Asthma / respiratory conditions",
  allergies: "Allergies",
  other: "Other",
};

export function getConditionLabel(entry: FamilyHealthHistory): string {
  return entry.condition === "other"
    ? entry.customConditionName ?? CONDITION_LABELS.other
    : CONDITION_LABELS[entry.condition];
}

function validate(
  condition: HereditaryCondition | undefined,
  customName: string | undefined,
  age: number | undefined
): void {
  if (condition === "other" && !customName?.trim()) {
    throw new Error("Please enter the name of the condition.");
  }
  if (age !== undefined && (!Number.isInteger(age) || age < 0 || age > 120)) {
    throw new Error("Age at diagnosis must be a whole number between 0 and 120.");
  }
}

function newestFirst(a: FamilyHealthHistory, b: FamilyHealthHistory): number {
  return b.createdAt.toMillis() - a.createdAt.toMillis();
}

/** FR14: record a hereditary condition for a family member. */
export async function addHistoryEntry(
  input: CreateHistoryInput
): Promise<FamilyHealthHistory> {
  validate(input.condition, input.customConditionName, input.ageAtDiagnosis);

  const ref = doc(collection(db, COLLECTIONS.familyHealthHistory));
  const entry: FamilyHealthHistory = stripUndefined({
    historyId: ref.id,
    familyId: input.familyId,
    memberId: input.memberId,
    condition: input.condition,
    customConditionName:
      input.condition === "other" ? input.customConditionName?.trim() : undefined,
    affectedRelative: input.affectedRelative?.trim() || undefined,
    ageAtDiagnosis: input.ageAtDiagnosis,
    notes: input.notes?.trim() || undefined,
    createdAt: Timestamp.now(),
  });
  await setDoc(ref, entry);
  return entry;
}

// Sorted on the client so no composite index is needed.

/** Caregiver view: every member's history in the family. */
export async function getHistoryForFamily(
  familyId: string
): Promise<FamilyHealthHistory[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.familyHealthHistory),
      where("familyId", "==", familyId)
    )
  );
  return snap.docs.map((d) => d.data() as FamilyHealthHistory).sort(newestFirst);
}

/** Single member. Dependents must use this with their own memberId. */
export async function getHistoryForMember(
  familyId: string,
  memberId: string
): Promise<FamilyHealthHistory[]> {
  const constraints: QueryConstraint[] = [
    where("familyId", "==", familyId),
    where("memberId", "==", memberId),
  ];
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.familyHealthHistory), ...constraints)
  );
  return snap.docs.map((d) => d.data() as FamilyHealthHistory).sort(newestFirst);
}

export async function updateHistoryEntry(
  historyId: string,
  updates: UpdateHistoryInput
): Promise<void> {
  validate(updates.condition, updates.customConditionName, updates.ageAtDiagnosis);

  await updateDoc(
    doc(db, COLLECTIONS.familyHealthHistory, historyId),
    stripUndefined({
      condition: updates.condition,
      customConditionName: updates.customConditionName?.trim(),
      affectedRelative: updates.affectedRelative?.trim(),
      ageAtDiagnosis: updates.ageAtDiagnosis,
      notes: updates.notes?.trim(),
    })
  );
}

export async function deleteHistoryEntry(historyId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.familyHealthHistory, historyId));
}