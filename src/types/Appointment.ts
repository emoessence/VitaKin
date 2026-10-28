//Appointment.ts
import { Timestamp } from "firebase/firestore";

export type AppointmentType = "appointment" | "vaccination";
export type AppointmentStatus = "upcoming" | "completed" | "cancelled";
export type AppointmentSource = "manual" | "ai_suggested";

export interface Appointment {
  appointmentId: string;
  familyId: string; // denormalised for Firestore Security Rules
  memberId: string;
  type: AppointmentType;
  title: string; // e.g. "Dental check-up", "Influenza vaccine"
  scheduledAt: Timestamp;
  location?: string;
  notes?: string;
  status: AppointmentStatus;
  source: AppointmentSource; // "ai_suggested" = accepted AI recommendation (FR10)
  guidelineId?: string; // guideline the suggestion came from (FR10); stops it being suggested again
  doseNumber?: number; // which dose of a vaccine series this is (1, 2, 3 ...)
  createdAt: Timestamp;
  createdBy: String;
  createdByName?: String;
}