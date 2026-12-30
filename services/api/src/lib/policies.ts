import type { TicketStatus } from "@clieto-fit/shared/ticket-types";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import { attendanceGpsDistanceMeters } from "@/lib/attendance";

export function localDateForTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function isValidLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export { attendanceGpsDistanceMeters };

export function isPaymentFullyPaid(
  status: string,
  amountCents: number,
  expectedCents: number,
): boolean {
  return status === "PAID" && amountCents >= expectedCents;
}

export function currentBillingMonth(date = new Date()): string {
  return billingMonthForTimeZone(date, DEFAULT_TIME_ZONE);
}

export function billingMonthForTimeZone(date: Date, timeZone: string): string {
  return localDateForTimeZone(date, timeZone).slice(0, 7);
}

export type TrainerAttendanceRecord = {
  id: string;
  localDate: string;
  checkedInAt: Date;
  checkedOutAt: Date | null;
};

export type TrainerAttendanceMonthSummary = {
  month: string;
  daysPresent: number;
  totalMinutes: number;
};

export function summarizeTrainerAttendance(
  records: TrainerAttendanceRecord[],
  activeAttendanceId: string | null,
  now: Date,
): TrainerAttendanceMonthSummary[] {
  const summaries = new Map<string, { days: Set<string>; totalMilliseconds: number }>();
  for (const record of records) {
    const month = record.localDate.slice(0, 7);
    const summary = summaries.get(month) ?? { days: new Set<string>(), totalMilliseconds: 0 };
    const endTime = record.checkedOutAt
      ?? (record.id === activeAttendanceId ? now : record.checkedInAt);
    summary.days.add(record.localDate);
    summary.totalMilliseconds += Math.max(0, endTime.getTime() - record.checkedInAt.getTime());
    summaries.set(month, summary);
  }
  return [...summaries.entries()]
    .map(([month, summary]) => ({
      month,
      daysPresent: summary.days.size,
      totalMinutes: Math.round(summary.totalMilliseconds / 60_000),
    }))
    .sort((left, right) => right.month.localeCompare(left.month));
}

export function canTransitionTicketStatus(
  current: TicketStatus,
  next: TicketStatus,
): boolean {
  if (current === next) return true;
  const allowed: Record<TicketStatus, readonly TicketStatus[]> = {
    NEW: ["IN_PROGRESS", "ON_HOLD", "RESOLVED"],
    IN_PROGRESS: ["ON_HOLD", "RESOLVED"],
    ON_HOLD: ["IN_PROGRESS", "RESOLVED"],
    RESOLVED: ["IN_PROGRESS", "CLOSED"],
    CLOSED: [],
  };
  return allowed[current].includes(next);
}

export function ticketNotificationWhere(
  principal: { id: string; role: string },
  since: Date,
) {
  return {
    updatedAt: { gt: since },
    ...(principal.role === "PLATFORM_ADMIN" ? {} : { reporterId: principal.id }),
  };
}
