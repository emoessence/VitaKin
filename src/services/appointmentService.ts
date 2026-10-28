//appointmentService.ts
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  QueryConstraint,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  Appointment,
  AppointmentSource,
  AppointmentStatus,
  AppointmentType,
} from "../types/Appointment";
import { db } from "./firebaseConfig";
import { COLLECTIONS, stripUndefined } from "./serviceUtils";

export interface CreateAppointmentInput {
  familyId: string;
  memberId: string;
  type: AppointmentType;
  title: string;
  scheduledAt: Date;
  location?: string;
  notes?: string;
  source?: AppointmentSource; // "ai_suggested" when accepted from an AI recommendation
  guidelineId?: string; // set when accepted from an AI suggestion
  doseNumber?: number; // vaccine series dose (1, 2, 3 ...)
  createdBy: string; // userId of the signed-in user
  createdByName: string; // their display name, stored so others can see who added it
}

export interface UpdateAppointmentInput {
  type?: AppointmentType;
  title?: string;
  scheduledAt?: Date;
  location?: string;
  notes?: string;
}

function baseConstraints(
  familyId: string,
  memberId: string | undefined,
  status: AppointmentStatus
): QueryConstraint[] {
  const constraints: QueryConstraint[] = [where("familyId", "==", familyId)];
  if (memberId) constraints.push(where("memberId", "==", memberId));
  constraints.push(where("status", "==", status));
  return constraints;
}

/** FR9: create an appointment or vaccination for a family member. */
export async function createAppointment(
  input: CreateAppointmentInput
): Promise<Appointment> {
  if (!input.title.trim()) throw new Error("Please enter a title.");

  const ref = doc(collection(db, COLLECTIONS.appointments));
  const appointment: Appointment = stripUndefined({
    appointmentId: ref.id,
    familyId: input.familyId,
    memberId: input.memberId,
    type: input.type,
    title: input.title.trim(),
    scheduledAt: Timestamp.fromDate(input.scheduledAt),
    location: input.location?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    status: "upcoming" as AppointmentStatus,
    source: input.source ?? "manual",
    guidelineId: input.guidelineId,
    doseNumber: input.doseNumber,
    createdAt: Timestamp.now(),
    createdBy: input.createdBy,
    createdByName: input.createdByName.trim() || undefined,
  });
  await setDoc(ref, appointment);
  return appointment;
}

export async function getAppointment(
  appointmentId: string
): Promise<Appointment | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.appointments, appointmentId));
  return snap.exists() ? (snap.data() as Appointment) : null;
}

/** Caregiver view: every member's appointments, soonest first. */
export async function getAppointmentsForFamily(
  familyId: string,
  status: AppointmentStatus = "upcoming"
): Promise<Appointment[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.appointments),
      ...baseConstraints(familyId, undefined, status),
      orderBy("scheduledAt", "asc")
    )
  );
  return snap.docs.map((d) => d.data() as Appointment);
}

/**
 * Single-member view. Dependents MUST use this with their own memberId,
 * or the security rules will deny the read.
 */
export async function getAppointmentsForMember(
  familyId: string,
  memberId: string,
  status: AppointmentStatus = "upcoming"
): Promise<Appointment[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.appointments),
      ...baseConstraints(familyId, memberId, status),
      orderBy("scheduledAt", "asc")
    )
  );
  return snap.docs.map((d) => d.data() as Appointment);
}

/** Today's upcoming appointments (device local day). Omit memberId for caregivers' family-wide view. */
export async function getTodaysAppointments(
  familyId: string,
  memberId?: string
): Promise<Appointment[]> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.appointments),
      ...baseConstraints(familyId, memberId, "upcoming"),
      where("scheduledAt", ">=", Timestamp.fromDate(start)),
      where("scheduledAt", "<", Timestamp.fromDate(end)),
      orderBy("scheduledAt", "asc")
    )
  );
  return snap.docs.map((d) => d.data() as Appointment);
}

export async function updateAppointment(
  appointmentId: string,
  updates: UpdateAppointmentInput
): Promise<void> {
  if (updates.title !== undefined && !updates.title.trim()) {
    throw new Error("Please enter a title.");
  }
  await updateDoc(
    doc(db, COLLECTIONS.appointments, appointmentId),
    stripUndefined({
      type: updates.type,
      title: updates.title?.trim(),
      scheduledAt: updates.scheduledAt
        ? Timestamp.fromDate(updates.scheduledAt)
        : undefined,
      location: updates.location?.trim(),
      notes: updates.notes?.trim(),
    })
  );
}

export async function cancelAppointment(appointmentId: string): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.appointments, appointmentId), {
    status: "cancelled" as AppointmentStatus,
  });
}

export async function completeAppointment(appointmentId: string): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.appointments, appointmentId), {
    status: "completed" as AppointmentStatus,
  });
}

export async function deleteAppointment(appointmentId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.appointments, appointmentId));
}