import { z } from "zod";
import { isValidLocalDate } from "@/lib/policies";

const shiftWeekdays = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;

const shiftNameSchema = z.string().trim().min(2).max(100);
const trainerIdSchema = z.string().cuid();
const shiftTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const scheduledDateSchema = z.string().nullable().refine(
  (date) => date == null || isValidLocalDate(date),
  "Choose a valid shift date.",
);
const weekdaysSchema = z.array(z.enum(shiftWeekdays)).max(7).refine(
  (days) => new Set(days).size === days.length,
  "Each weekday can only be selected once.",
);
const notesSchema = z.string().trim().max(2000);

const shiftScheduleFields = {
  name: shiftNameSchema,
  startTime: shiftTimeSchema,
  endTime: shiftTimeSchema,
  scheduledDate: scheduledDateSchema.optional(),
  weekdays: weekdaysSchema.default([]),
  notes: notesSchema.default(""),
};

const scheduleUpdateFields = {
  name: shiftNameSchema.optional(),
  startTime: shiftTimeSchema.optional(),
  endTime: shiftTimeSchema.optional(),
  scheduledDate: scheduledDateSchema.optional(),
  weekdays: weekdaysSchema.optional(),
  notes: notesSchema.optional(),
};

const validShiftTimeRange = (shift: { startTime: string; endTime: string }) =>
  shift.startTime !== shift.endTime;
const shiftTimeRangeError = {
  message: "Shift start and end times must be different.",
  path: ["endTime"],
};
const hasShiftUpdate = (shift: Record<string, unknown>) =>
  Object.values(shift).some((value) => value !== undefined);
const shiftUpdateError = "Provide at least one shift field to update.";

export type ShiftAssignmentKind = "trainer" | "member";
export type ShiftAssignmentReference = {
  kind: ShiftAssignmentKind;
  shiftId: string;
};

export function hasOtherActiveShiftAssignment(
  assignments: readonly ShiftAssignmentReference[],
  target: ShiftAssignmentReference,
): boolean {
  return assignments.some(
    (assignment) => assignment.kind !== target.kind || assignment.shiftId !== target.shiftId,
  );
}

export const shiftSchema = z.object({
  ...shiftScheduleFields,
  trainerId: trainerIdSchema,
}).refine(validShiftTimeRange, shiftTimeRangeError);

export const memberShiftSchema = z.object(shiftScheduleFields).refine(validShiftTimeRange, shiftTimeRangeError);

export const shiftUpdateSchema = z.object({
  ...scheduleUpdateFields,
  trainerId: trainerIdSchema.optional(),
  active: z.boolean().optional(),
}).refine(hasShiftUpdate, shiftUpdateError);

export const memberShiftUpdateSchema = z.object({
  ...scheduleUpdateFields,
  active: z.boolean().optional(),
}).refine(hasShiftUpdate, shiftUpdateError);

export function shiftListScope(role: string, principalId: string) {
  if (role === "TRAINER") return { trainerId: principalId };
  if (role === "USER") return { assignments: { some: { memberId: principalId } } };
  return {};
}

export function memberShiftListScope(role: string, principalId: string) {
  if (role === "TRAINER") return { createdById: principalId };
  if (role === "USER") return { assignments: { some: { memberId: principalId } } };
  return {};
}

export const shiftInclude = {
  trainer: { select: { id: true, name: true, trainerCode: true, status: true } },
  assignments: {
    include: {
      member: { select: { id: true, name: true, memberCode: true, status: true } },
    },
    orderBy: { assignedAt: "asc" as const },
  },
};

export const memberShiftInclude = {
  createdBy: { select: { id: true, name: true, role: true } },
  assignments: {
    include: {
      member: { select: { id: true, name: true, memberCode: true, status: true } },
    },
    orderBy: { assignedAt: "asc" as const },
  },
};
