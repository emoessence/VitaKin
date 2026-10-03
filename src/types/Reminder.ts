//Reminder.ts
import { Timestamp } from "firebase/firestore";

export type ReminderEntityType = "medication" | "appointment";
export type ReminderFrequency = "once" | "daily" | "weekly";
export type DeliveryStatus = "pending" | "sent" | "failed" | "cancelled";

export interface Reminder {
  reminderId: string;
  familyId: string; // denormalised for Firestore Security Rules
  memberId: string;
  entityType: ReminderEntityType;
  entityId: string; // medicationId or appointmentId, per entityType
  scheduledTime: Timestamp;
  deliveryStatus: DeliveryStatus;
  frequency: ReminderFrequency;
  offsetBeforeEvent?: number; // minutes before event (appointments only)
  isEnabled: boolean;
  createdAt: Timestamp;
}