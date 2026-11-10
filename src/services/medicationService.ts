//medicationService.ts
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  QueryConstraint,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  DoseStatus,
  Medication,
  MedicationDoseLog,
  MedicationForm,
  MedicationSchedule,
  MedicationStatus,
} from "../types/Medication";
import { db } from "./firebaseConfig";
import { COLLECTIONS, DOSE_LOGS, stripUndefined } from "./serviceUtils";

export interface CreateMedicationInput {
  familyId: string;
  memberId: string;
  name: string;
  dosage: string; // amount per dose, e.g. "1 tablet"
  strength?: string; // optional label strength, e.g. "500 mg"
  instructions?: string;
  form?: MedicationForm;
  notes?: string;
  schedule: MedicationSchedule;
  startDate: Date;
  endDate?: Date;
}

export interface UpdateMedicationInput {
  name?: string;
  dosage?: string;
  strength?: string; // empty string clears it
  instructions?: string;
  form?: MedicationForm;
  notes?: string;
  schedule?: MedicationSchedule;
  startDate?: Date;
  endDate?: Date;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function validateSchedule(schedule: MedicationSchedule): void {
  if (schedule.times.length === 0) {
    throw new Error("Please add at least one time to take this medication.");
  }
  if (!schedule.times.every((t) => TIME_PATTERN.test(t))) {
    throw new Error("Medication times must be in HH:mm format.");
  }
}

function byName(a: Medication, b: Medication): number {
  return a.name.localeCompare(b.name);
}

/**
 * Deterministic dose log ID. The same scheduled dose always maps to the same
 * document, so marking a missed dose as taken updates the existing log instead
 * of creating a duplicate. Cloud Functions that auto-create "missed" logs
 * must use the same ID format.
 */
export function doseLogId(medicationId: string, scheduledTime: Date): string {
  return `${medicationId}_${scheduledTime.getTime()}`;
}

/** FR4: create a medication schedule for a family member. */
export async function createMedication(
  input: CreateMedicationInput
): Promise<Medication> {
  if (!input.name.trim()) throw new Error("Medication name is required.");
  if (!input.dosage.trim()) throw new Error("Dosage is required.");
  validateSchedule(input.schedule);

  const ref = doc(collection(db, COLLECTIONS.medications));
  const medication: Medication = stripUndefined({
    medicationId: ref.id,
    familyId: input.familyId,
    memberId: input.memberId,
    name: input.name.trim(),
    dosage: input.dosage.trim(),
    strength: input.strength?.trim() || undefined,
    instructions: input.instructions?.trim() || undefined,
    form: input.form,
    notes: input.notes?.trim() || undefined,
    schedule: input.schedule,
    startDate: Timestamp.fromDate(input.startDate),
    endDate: input.endDate ? Timestamp.fromDate(input.endDate) : undefined,
    status: "active" as MedicationStatus,
    hasDoseHistory: false,
    createdAt: Timestamp.now(),
  });
  await setDoc(ref, medication);
  return medication;
}

export async function getMedication(
  medicationId: string
): Promise<Medication | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.medications, medicationId));
  return snap.exists() ? (snap.data() as Medication) : null;
}

/** Caregiver view (FR6): every member's medications in the family. */
export async function getMedicationsForFamily(
  familyId: string,
  status?: MedicationStatus
): Promise<Medication[]> {
  const constraints: QueryConstraint[] = [where("familyId", "==", familyId)];
  if (status) constraints.push(where("status", "==", status));
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.medications), ...constraints)
  );
  return snap.docs.map((d) => d.data() as Medication).sort(byName);
}

/**
 * Single-member view. Dependents MUST use this (not the family query), and
 * must pass their own memberId, or the security rules will deny the read.
 */
export async function getMedicationsForMember(
  familyId: string,
  memberId: string,
  status?: MedicationStatus
): Promise<Medication[]> {
  const constraints: QueryConstraint[] = [
    where("familyId", "==", familyId),
    where("memberId", "==", memberId),
  ];
  if (status) constraints.push(where("status", "==", status));
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.medications), ...constraints)
  );
  return snap.docs.map((d) => d.data() as Medication).sort(byName);
}

export async function updateMedication(
  medicationId: string,
  updates: UpdateMedicationInput
): Promise<void> {
  if (updates.name !== undefined && !updates.name.trim()) {
    throw new Error("Medication name is required.");
  }
  if (updates.dosage !== undefined && !updates.dosage.trim()) {
    throw new Error("Dosage is required.");
  }
  if (updates.schedule) validateSchedule(updates.schedule);

  // AI info (FR5) describes one medicine. If the name changes, it no longer applies.
  let clearAiInfo = false;
  if (updates.name !== undefined) {
    const current = await getMedication(medicationId);
    clearAiInfo =
      !!current &&
      current.name.trim().toLowerCase() !== updates.name.trim().toLowerCase() &&
      !!(current.purpose || current.sideEffects || current.aiSource);
  }

  await updateDoc(
    doc(db, COLLECTIONS.medications, medicationId),
    stripUndefined({
      name: updates.name?.trim(),
      dosage: updates.dosage?.trim(),
      strength: updates.strength?.trim(),
      instructions: updates.instructions?.trim(),
      form: updates.form,
      notes: updates.notes?.trim(),
      schedule: updates.schedule,
      startDate: updates.startDate
        ? Timestamp.fromDate(updates.startDate)
        : undefined,
      endDate: updates.endDate ? Timestamp.fromDate(updates.endDate) : undefined,
    })
  );
  if (clearAiInfo) {
    await updateDoc(doc(db, COLLECTIONS.medications, medicationId), {
      purpose: deleteField(),
      sideEffects: deleteField(),
      aiSource: deleteField(),
      aiInfoGeneratedAt: deleteField(),
    });
  }
}

/** Stops a medication and records today as its end date. History is kept. */
export async function stopMedication(medicationId: string): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.medications, medicationId), {
    status: "stopped" as MedicationStatus,
    endDate: Timestamp.now(),
  });
}

/** Only medications without dose history can be deleted; otherwise stop them. */
export async function deleteMedication(medicationId: string): Promise<void> {
  const medication = await getMedication(medicationId);
  if (!medication) return;
  if (medication.hasDoseHistory) {
    throw new Error(
      "This medication has dose history, so it can only be stopped, not deleted."
    );
  }
  await deleteDoc(doc(db, COLLECTIONS.medications, medicationId));
}

/**
 * Records (or updates) a dose. The dose log and the parent's hasDoseHistory
 * flag are written in ONE batch, which the security rules require.
 */
export async function recordDose(params: {
  medication: Pick<
    Medication,
    "medicationId" | "familyId" | "memberId" | "hasDoseHistory"
  >;
  scheduledTime: Date;
  status: DoseStatus;
  takenAt?: Date;
}): Promise<MedicationDoseLog> {
  const { medication, scheduledTime, status } = params;
  const logId = doseLogId(medication.medicationId, scheduledTime);

  const log: MedicationDoseLog = stripUndefined({
    logId,
    medicationId: medication.medicationId,
    familyId: medication.familyId,
    memberId: medication.memberId,
    scheduledTime: Timestamp.fromDate(scheduledTime),
    takenAt:
      status === "taken"
        ? Timestamp.fromDate(params.takenAt ?? new Date())
        : undefined,
    status,
  });

  const batch = writeBatch(db);
  batch.set(
    doc(db, COLLECTIONS.medications, medication.medicationId, DOSE_LOGS, logId),
    log
  );
  if (!medication.hasDoseHistory) {
    batch.update(doc(db, COLLECTIONS.medications, medication.medicationId), {
      hasDoseHistory: true,
    });
  }
  await batch.commit();
  return log;
}

/** Recent dose history for one medication, newest first. */
export async function getDoseLogs(
  medicationId: string,
  familyId: string,
  memberId: string,
  maxResults = 30
): Promise<MedicationDoseLog[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.medications, medicationId, DOSE_LOGS),
      where("familyId", "==", familyId),
      where("memberId", "==", memberId),
      orderBy("scheduledTime", "desc"),
      limit(maxResults)
    )
  );
  return snap.docs.map((d) => d.data() as MedicationDoseLog);
}

/** Caches AI-generated purpose and side-effect info on the medication (FR5). */
export async function saveMedicationAiInfo(
  medicationId: string,
  info: { purpose: string; sideEffects: string[]; source?: string }
): Promise<void> {
  await updateDoc(
    doc(db, COLLECTIONS.medications, medicationId),
    stripUndefined({
      purpose: info.purpose,
      sideEffects: info.sideEffects,
      aiSource: info.source,
      aiInfoGeneratedAt: Timestamp.now(),
    })
  );
}