"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { Principal, Role } from "@clieto-fit/shared/auth-types";
import { ROLE_MENUS, roleMenuKey, type ManagedRole } from "@clieto-fit/shared/role-menus";
import {
  DOCTOR_CLEARANCE_STATUSES,
  FITNESS_GOALS,
  isAdultDateOfBirth,
  latestAdultDateOfBirth,
  type GymAdminProfileResponse,
  MEMBER_PROFILE_DECLARATION_STEP_INDEX,
  MEMBER_PROFILE_ONBOARDING_SECTIONS,
  PROFILE_SCREENING_STATUSES,
  type FitnessGoal,
  type MemberProfileOnboardingFields,
  type MemberProfile,
  type MemberProfileResponse,
} from "@clieto-fit/shared/member-profile";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import { readApiJson } from "@/lib/api-response";
import { apiUrl } from "@/lib/api-url";
import { ThemeToggle } from "../theme-provider";

function ModuleChunkLoading() {
  return (
    <div className="module-chunk-loading" role="status" aria-live="polite">
      <span className="spinner" />
      Loading section...
    </div>
  );
}

const TicketPanel = dynamic(() => import("./ticket-panel"), { loading: ModuleChunkLoading });
const SmartMuscleExplorer = dynamic(() => import("./smart-muscle-explorer"), { loading: ModuleChunkLoading });
const AttendanceQrManagement = dynamic(() => import("./attendance-qr-management"), { loading: ModuleChunkLoading });
const AttendanceQrScanner = dynamic(() => import("./attendance-qr-scanner"), { loading: ModuleChunkLoading });

type Module =
  | "overview"
  | "members"
  | "trainer-management"
  | "shift-management"
  | "member-shift-management"
  | "trainer-attendance"
  | "training"
  | "diets"
  | "smart-explorer"
  | "attendance"
  | "attendance-qr"
  | "fees"
  | "payments"
  | "offers"
  | "equipment"
  | "gym-settings"
  | "platform"
  | "menu-management"
  | "system-settings"
  | "activity"
  | "tickets"
  | "profile"
  | "admin-profile"
  | "platform-subscriptions"
  | "membership-plans"
  | "client-subscriptions"
  | "monthly-revenue"
  | "gym-platform-plan"
  | "available-memberships"
  | "expenditure-management"
  | "my-subscription";
const trainingTitleOptions = [
  "Weight Loss & Fat Burning",
  "Muscle Building",
  "Strength Training",
  "Beginner Fitness Program",
  "Full Body Workout",
  "Upper Body Training",
  "Lower Body Training",
  "Chest & Triceps",
  "Back & Biceps",
  "Shoulder Development",
  "Legs & Glutes",
  "Core & Abs Training",
  "Cardio & Endurance",
  "Flexibility & Mobility",
  "Body Toning",
  "Advanced Bodybuilding",
  "Functional Fitness",
  "General Fitness & Conditioning",
];
const dietTitleOptions = [
  "Weight Loss Diet Plan",
  "Muscle Gain Diet Plan",
  "Weight Maintenance Diet",
  "Fat Loss & Muscle Preservation",
  "Lean Muscle Building Diet",
  "High Protein Diet",
  "Balanced Nutrition Diet",
  "Beginner Fitness Diet",
  "Strength Training Diet",
  "Cardio & Endurance Diet",
  "Vegetarian Diet Plan",
  "Non-Vegetarian Diet Plan",
  "Vegan Diet Plan",
  "Low-Carbohydrate Diet",
  "Healthy Lifestyle Diet",
  "Workout Recovery Nutrition",
  "General Fitness Nutrition",
  "Flexible Diet Plan",
];
const shiftWeekdays = [
  { value: "MONDAY", label: "Monday" },
  { value: "TUESDAY", label: "Tuesday" },
  { value: "WEDNESDAY", label: "Wednesday" },
  { value: "THURSDAY", label: "Thursday" },
  { value: "FRIDAY", label: "Friday" },
  { value: "SATURDAY", label: "Saturday" },
  { value: "SUNDAY", label: "Sunday" },
];
type GymInfo = {
  id: string;
  name: string;
  code: string;
  slug: string;
  timezone: string;
  logoUrl: string | null;
};
type Metrics = {
  gyms?: number;
  admins?: number;
  members?: number;
  assignedMembers?: number;
  trainers?: number;
  activeGyms?: number;
  attendanceToday?: number;
  billingMonth?: string;
  paidMembers?: number;
  unpaidMembers?: number;
  unassignedFees?: number;
  paymentStatus?: string;
  amountPaidCents?: number;
  dueAt?: string | null;
  trainingPlans?: number;
  dietPlans?: number;
  attendanceCount?: number;
};
type SubscriptionSummary = { status: string; planName: string; expiresAt: string | null };
type GymSubscriptionRequest = { id: string; status: string; createdAt: string } | null;
type PlatformSubscriptionRequest = {
  id: string;
  createdAt: string;
  gym: { id: string; name: string; code: string; timezone: string };
  requestedBy: { id: string; name: string; email: string };
};
type PortalData = {
  user: Principal;
  gym?: GymInfo;
  subscription?: SubscriptionSummary | null;
  metrics: Metrics;
  disabledMenus: string[];
};
type AttendanceSessionRecord = {
  id: string;
  localDate: string;
  checkedInAt: string;
  checkedOutAt: string | null;
  attendanceMethod?: string;
};
type PersonalAttendanceData = {
  from: string;
  to: string;
  today: string;
  todayAttendance: AttendanceSessionRecord | null;
  openAttendance: AttendanceSessionRecord | null;
  records: AttendanceSessionRecord[];
  manualAttendanceEnabled: boolean;
  staticQrEnabled: boolean;
  checkoutEnabled: boolean;
};
type AdminTrainerAttendanceRecord = AttendanceSessionRecord & {
  attendanceMethod: string;
  trainer: { id: string; name: string; email: string; trainerCode: string };
};
type AdminTrainerAttendanceData = {
  from: string;
  to: string;
  today: string;
  records: AdminTrainerAttendanceRecord[];
  hasMore: boolean;
  manualAttendanceEnabled: boolean;
};
type ShiftRecord = {
  id: string;
  name: string;
  trainerId: string;
  startTime: string;
  endTime: string;
  scheduledDate: string | null;
  weekdays: string[];
  notes: string;
  active: boolean;
  trainer: { id: string; name: string; trainerCode: string | null; status: string };
  assignments: Array<{
    id: string;
    memberId: string;
    assignedAt: string;
    member: { id: string; name: string; memberCode: string | null; status: string };
  }>;
};
type ShiftScheduleRecord = Pick<
  ShiftRecord,
  "id" | "name" | "startTime" | "endTime" | "scheduledDate" | "weekdays" | "notes" | "active"
>;
type MemberShiftRecord = ShiftScheduleRecord & {
  createdBy: { id: string; name: string; role: string };
  assignments: ShiftRecord["assignments"];
};
type MemberShiftPortalRecord = ShiftScheduleRecord & {
  createdBy: { id: string; name: string; role: string };
  assignments: Array<{ id: string; assignedAt: string }>;
};
type ShiftDraft = {
  name: string;
  trainerId: string;
  startTime: string;
  endTime: string;
  scheduledDate: string;
  weekdays: string[];
  notes: string;
};
type MemberShiftDraft = Omit<ShiftDraft, "trainerId">;
const emptyMemberShiftDraft: MemberShiftDraft = {
  name: "",
  startTime: "09:00",
  endTime: "10:00",
  scheduledDate: "",
  weekdays: [],
  notes: "",
};
type AttendanceDateRange = { from: string; to: string };
type AttendanceRangeControls = {
  fromDate: string;
  toDate: string;
  maxDate: string;
  loading: boolean;
  onFromDateChange: (value: string) => void;
  onToDateChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onRefresh: () => void;
};
type Row = {
  id: string;
  name?: string;
  memberCode?: string | null;
  trainerCode?: string | null;
  email?: string;
  role?: string;
  phone?: string | null;
  status?: string;
  feeId?: string | null;
  fee?: { id: string; name: string; amountCents: number } | null;
  clientSubscriptions?: Array<{
    id: string;
    status: string;
    expectedAmountMinor: number;
    plan: {
      id: string;
      name: string;
      amountMinor: number;
      promotionalAmountMinor: number | null;
      joiningFeeMinor: number;
      personalTrainingIncluded: boolean;
      personalTrainingFeeMinor: number;
      taxPercentMinor: number;
      currency: string;
    };
  }>;
  title?: string;
  details?: string;
  memberId?: string;
  trainerId?: string | null;
  schedule?: string;
  member?: { id: string; name: string; memberCode?: string | null; email?: string; phone?: string | null };
  trainer?: { id: string; name: string; trainerCode?: string } | null;
  assignedTrainerId?: string | null;
  assignedTrainer?: { id: string; name: string; trainerCode?: string | null; status?: string } | null;
  user?: { id: string; name: string; memberCode?: string };
  localDate?: string;
  checkedAt?: string;
  checkedOutAt?: string | null;
  attendanceMethod?: string;
  durationMinutes?: number | null;
  locationVerified?: boolean | null;
  amountCents?: number;
  expectedCents?: number;
  pendingBalanceCents?: number;
  paymentType?: "FULL" | "PARTIAL";
  currency?: string;
  clientSubscriptionId?: string | null;
  clientSubscription?: {
    expectedAmountMinor: number;
    plan: { id: string; name: string };
  } | null;
  billingMonth?: string;
  dueAt?: string | null;
  recordedAt?: string;
  paymentMethod?: string | null;
  transactionRef?: string | null;
  active?: boolean;
  description?: string;
  enabled?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
};
type PlatformData = {
  gyms: Array<{
    id: string;
    name: string;
    code: string;
    slug: string;
    timezone: string;
    status: string;
    createdAt: string;
    _count: { users: number };
  }>;
  accounts: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    status: string;
    gymId: string | null;
    memberCode: string | null;
    trainerCode: string | null;
    gym: { name: string; code: string; timezone: string } | null;
    createdAt: string;
  }>;
  settings: Array<{ key: string; value: string }>;
  disabledMenus: string[];
  audits: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    createdAt: string;
    actor: { name: string; email: string } | null;
  }>;
};

class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

const navigation: Record<Role, Array<{ id: Module; label: string; icon: string }>> = {
  PLATFORM_ADMIN: [
    { id: "overview", label: "Platform Overview", icon: "⌂" },
    { id: "platform", label: "Gyms & accounts", icon: "▦" },
    { id: "platform-subscriptions", label: "Subscriptions & billing", icon: "▤" },
    { id: "menu-management", label: "Menu management", icon: "☷" },
    { id: "system-settings", label: "System settings", icon: "⚙" },
    { id: "activity", label: "Audit activity", icon: "◷" },
    { id: "tickets", label: "Incident tickets", icon: "▣" },
  ],
  ADMIN: [...ROLE_MENUS.ADMIN],
  USER: [...ROLE_MENUS.USER],
  TRAINER: [...ROLE_MENUS.TRAINER],
};

const roleNavigationGroups: Partial<
  Record<Role, Array<{ id: string; label: string; moduleIds: Module[] }>>
> = {
  ADMIN: [
    { id: "dashboard", label: "Dashboard", moduleIds: ["overview"] },
    {
      id: "people",
      label: "People",
      moduleIds: ["members", "trainer-management", "shift-management", "member-shift-management"],
    },
    {
      id: "operations",
      label: "Operations",
      moduleIds: ["attendance", "attendance-qr", "training", "diets", "offers", "equipment"],
    },
    {
      id: "finance",
      label: "Finance",
      moduleIds: [
        "gym-platform-plan",
        "membership-plans",
        "client-subscriptions",
        "payments",
        "monthly-revenue",
        "expenditure-management",
      ],
    },
    { id: "settings", label: "Settings", moduleIds: ["gym-settings", "admin-profile"] },
    { id: "support", label: "Support", moduleIds: ["tickets"] },
  ],
  TRAINER: [
    { id: "dashboard", label: "Dashboard", moduleIds: ["overview"] },
    {
      id: "people-scheduling",
      label: "Members & assignments",
      moduleIds: ["members", "shift-management", "member-shift-management"],
    },
    { id: "coaching", label: "Coaching", moduleIds: ["training", "diets"] },
    { id: "attendance", label: "Attendance", moduleIds: ["trainer-attendance"] },
    { id: "account", label: "Account", moduleIds: ["admin-profile"] },
    { id: "support", label: "Support", moduleIds: ["tickets"] },
  ],
  USER: [
    { id: "dashboard", label: "Dashboard", moduleIds: ["overview"] },
    {
      id: "membership-billing",
      label: "Membership & billing",
      moduleIds: ["available-memberships", "my-subscription", "payments"],
    },
    {
      id: "training-wellness",
      label: "Training & wellness",
      moduleIds: ["training", "smart-explorer", "diets", "attendance"],
    },
    { id: "gym", label: "At the gym", moduleIds: ["offers", "equipment"] },
    { id: "account", label: "Account", moduleIds: ["profile"] },
    { id: "support", label: "Support", moduleIds: ["tickets"] },
  ],
};

const titles: Record<Module, string> = {
  overview: "Your overview",
  members: "Member management",
  "trainer-management": "Trainer Management",
  "shift-management": "Assign Trainer",
  "member-shift-management": "Member Shift Management",
  "trainer-attendance": "My Attendance",
  training: "Training plans",
  "smart-explorer": "Smart Muscle Explorer",
  diets: "Diet guidance",
  attendance: "Attendance",
  "attendance-qr": "Attendance QR & settings",
  fees: "Fee structures",
  payments: "Payment records",
  offers: "Offers",
  equipment: "Equipment",
  "gym-settings": "Gym settings",
  platform: "Gyms & accounts",
  "menu-management": "Menu management",
  "system-settings": "System settings",
  activity: "Audit activity",
  tickets: "Incident tickets",
  profile: "My account",
  "admin-profile": "My profile",
  "platform-subscriptions": "Subscription plans & gym billing",
  "membership-plans": "Gym membership plans",
  "client-subscriptions": "Membership subscriptions",
  "monthly-revenue": "Monthly Revenue",
  "gym-platform-plan": "Gym platform subscription",
  "available-memberships": "Available memberships",
  "expenditure-management": "Expenditure Management",
  "my-subscription": "My subscription",
};

const roleLabels: Record<Role, string> = {
  PLATFORM_ADMIN: "Platform Administrator",
  ADMIN: "Gym administrator",
  USER: "Member",
  TRAINER: "Trainer",
};

async function apiRequest<T>(
  url: string,
  method = "GET",
  body?: unknown,
  additionalHeaders?: HeadersInit,
): Promise<T> {
  const headers = new Headers(additionalHeaders);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const response = await fetch(apiUrl(url), {
    method,
    cache: "no-store",
    credentials: "include",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await readApiJson<
    T & {
      error?: string;
      details?: Array<{ path: string; message: string }>;
    }
  >(response);
  if (!response.ok) {
    const details = result.details
      ?.map(({ path, message }) => `${path ? `${path}: ` : ""}${message}`)
      .join("; ");
    throw new ApiRequestError(
      [result.error ?? "The request could not be completed.", details]
        .filter(Boolean)
        .join(" "),
      response.status,
    );
  }
  return result;
}

function money(cents?: number | null): string {
  if (typeof cents !== "number") return "—";
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(cents / 100);
}

function moneyInr(amountMinor?: number | null): string {
  if (typeof amountMinor !== "number") return "—";
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "INR" }).format(amountMinor / 100);
}

function paymentAmount(amountMinor?: number | null, currency = "INR", display: "symbol" | "code" = "symbol"): string {
  if (typeof amountMinor !== "number") return "—";
  const normalizedCurrency = currency === "USD" ? "USD" : "INR";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: normalizedCurrency,
    currencyDisplay: display,
  }).format(amountMinor / 100);
}

function calendarDateForTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatDate(value?: string | null, timeZone = DEFAULT_TIME_ZONE): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone }).format(date);
}

function compareDateValues(
  left?: string | null,
  right?: string | null,
  direction: "asc" | "desc" = "asc",
): number {
  const leftTime = Date.parse(left ?? "");
  const rightTime = Date.parse(right ?? "");
  const leftValid = Number.isFinite(leftTime);
  const rightValid = Number.isFinite(rightTime);
  if (!leftValid) return rightValid ? 1 : 0;
  if (!rightValid) return -1;
  const difference = leftTime - rightTime;
  return direction === "asc" ? difference : -difference;
}

function subscriptionRemainingLabel(expiresAt: string | null | undefined, now: Date): string {
  if (!expiresAt) return "No expiry date";
  const expiryTime = new Date(expiresAt).getTime();
  if (Number.isNaN(expiryTime)) return "Expiry date unavailable";
  const remainingMilliseconds = expiryTime - now.getTime();
  if (remainingMilliseconds <= 0) return "Expired";
  const daysRemaining = Math.ceil(remainingMilliseconds / 86_400_000);
  return `${daysRemaining} day${daysRemaining === 1 ? "" : "s"} left`;
}

function formatAttendanceDate(value: string): string {
  const date = new Date(`${value}T12:00:00.000Z`);
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

function formatDateTimeForTimeZone(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}

function dateTimeInput(value?: string | null, timeZone = DEFAULT_TIME_ZONE): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

function dateTimeLocalToISOString(value: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error("Enter a valid local date and time.");
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wallTime = Date.UTC(year, month - 1, day, hour, minute);
  let instant = wallTime;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(instant));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const representedTime = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
      Number(values.second),
    );
    const adjusted = wallTime - (representedTime - instant);
    if (adjusted === instant) break;
    instant = adjusted;
  }

  return new Date(instant).toISOString();
}

type MonthlyRevenueData = {
  month: string;
  comparisonMonth: string;
  summary: {
    totalMinor: number;
    memberFeeMinor: number;
    subscriptionMinor: number;
    refundsMinor: number;
    growthPercent: number;
  };
  monthly: Array<{
    month: string;
    memberFeeMinor: number;
    subscriptionMinor: number;
    refundsMinor: number;
    totalMinor: number;
  }>;
  paymentMethods: Array<{ method: string; amountMinor: number }>;
  transactions: Array<{
    id: string;
    date: string;
    source: string;
    memberName: string;
    description: string;
    amountMinor: number;
    status: string;
    paymentMethod: string | null;
    reference: string | null;
  }>;
};

function MonthlyRevenuePanel({ onError }: { onError: (message: string) => void }) {
  const [data, setData] = useState<MonthlyRevenueData | null>(null);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    setBusy(true);
    try {
      setData(await apiRequest<MonthlyRevenueData>(`/api/gym/revenue?month=${encodeURIComponent(month)}`));
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to load monthly revenue.");
    } finally {
      setBusy(false);
    }
  }, [month, onError]);

  useEffect(() => {
    const timer = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(timer);
  }, [reload]);

  function exportCsv() {
    if (!data) return;
    const rows = data.transactions.map((transaction) => [
      transaction.date,
      transaction.source,
      transaction.memberName,
      transaction.description,
      transaction.amountMinor,
      transaction.status,
      transaction.paymentMethod ?? "",
      transaction.reference ?? "",
    ]);
    const csv = [
      ["Date", "Source", "Member", "Description", "Amount (minor)", "Status", "Payment Method", "Reference"],
      ...rows,
    ].map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `monthly-revenue-${data.month}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!data) return <div className="empty-state">{busy ? "Loading monthly revenue..." : "Monthly revenue information is unavailable."}</div>;

  const maxRevenue = Math.max(...data.monthly.map((item) => item.totalMinor), 1);
  return (
    <div className="revenue-layout">
      <section className="section-card revenue-filter-card">
        <div className="panel-title-row">
          <div><span className="card-kicker">MONTHLY REPORT</span><h2>Gym revenue</h2></div>
          <div className="revenue-actions">
            <label className="field revenue-month"><span>Report month</span><input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label>
            <button type="button" className="button button-outline" onClick={exportCsv}>Download CSV</button>
          </div>
        </div>
      </section>

      <div className="stat-grid stat-grid-five revenue-summary">
        <StatCard label="Total revenue" value={moneyInr(data.summary.totalMinor)} note={data.month} icon="＄" tone="green" />
        <StatCard label="Member fee revenue" value={moneyInr(data.summary.memberFeeMinor)} note="Recorded fee payments" icon="◎" tone="blue" />
        <StatCard label="Membership revenue" value={moneyInr(data.summary.subscriptionMinor)} note="Paid membership plans" icon="▤" tone="purple" />
        <StatCard label="Refunds" value={moneyInr(data.summary.refundsMinor)} note="Refunded or reversed" icon="↺" tone="orange" />
        <StatCard label="Month growth" value={`${data.summary.growthPercent > 0 ? "+" : ""}${data.summary.growthPercent}%`} note={`vs ${data.comparisonMonth}`} icon="↗" tone={data.summary.growthPercent >= 0 ? "green" : "orange"} />
      </div>

      <div className="revenue-analytics">
        <section className="section-card revenue-chart">
          <div className="panel-title-row"><div><span className="card-kicker">12-MONTH TREND</span><h3>Monthly revenue</h3></div></div>
          <div className="revenue-bars">
            {data.monthly.map((item) => (
              <div className="revenue-bar-row" key={item.month}>
                <span>{item.month}</span>
                <div><i style={{ width: `${Math.max(3, (item.totalMinor / maxRevenue) * 100)}%` }} /></div>
                <strong>{moneyInr(item.totalMinor)}</strong>
              </div>
            ))}
          </div>
        </section>
        <section className="section-card revenue-chart">
          <div className="panel-title-row"><div><span className="card-kicker">PAYMENT METHODS</span><h3>Revenue mix</h3></div></div>
          {data.paymentMethods.length ? (
            <div className="revenue-method-list">
              {data.paymentMethods.map((item) => (
                <div key={item.method}><span>{humanize(item.method)}</span><strong>{moneyInr(item.amountMinor)}</strong></div>
              ))}
            </div>
          ) : <div className="empty-state">No subscription payments for this month.</div>}
        </section>
      </div>

      <section className="section-card records-card">
        <div className="panel-title-row"><div><span className="card-kicker">TRANSACTION DETAILS</span><h2>{data.month} revenue transactions</h2></div></div>
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Date</th><th>Member</th><th>Source</th><th>Description</th><th>Method</th><th>Reference</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {data.transactions.map((transaction) => (
                <tr key={transaction.id}>
                  <td>{formatDate(transaction.date, "Asia/Kolkata")}</td>
                  <td><strong className="cell-title">{transaction.memberName}</strong></td>
                  <td>{humanize(transaction.source)}</td>
                  <td>{transaction.description}</td>
                  <td>{transaction.paymentMethod ? humanize(transaction.paymentMethod) : "—"}</td>
                  <td>{transaction.reference ?? "—"}</td>
                  <td className="amount-cell">{moneyInr(transaction.amountMinor)}</td>
                  <td><span className={`status-pill ${transaction.status === "PAID" ? "status-good" : "status-muted"}`}><i />{humanize(transaction.status)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.transactions.length && <div className="empty-state">No revenue transactions for this month.</div>}
        </div>
      </section>
    </div>
  );
}

function moduleForResource(module: Module): string | null {
  if (module === "trainer-management") return "trainers";
  return ["members", "training", "diets", "attendance", "fees", "payments", "offers", "equipment"].includes(module) ? module : null;
}

function SubscriptionPanel({
  module,
  role,
  timeZone,
  onNotice,
  onError,
}: {
  module: Module;
  role: Role;
  timeZone: string;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [membershipPlanDialogOpen, setMembershipPlanDialogOpen] = useState(false);
  const [editingMembershipPlanId, setEditingMembershipPlanId] = useState<string | null>(null);
  const membershipPlanDialogRef = useRef<HTMLDialogElement>(null);
  const platformPlanFormRef = useRef<HTMLFormElement>(null);
  const [editingPlatformPlanId, setEditingPlatformPlanId] = useState<string | null>(null);
  const [platformSubscriptionDateSort, setPlatformSubscriptionDateSort] = useState<"asc" | "desc" | null>(null);
  const [platformPlanDateSort, setPlatformPlanDateSort] = useState<"asc" | "desc" | null>(null);
  const [membershipPlanDateSort, setMembershipPlanDateSort] = useState<"asc" | "desc" | null>(null);
  const [membershipSubscriptionDateSort, setMembershipSubscriptionDateSort] = useState<"asc" | "desc" | null>(null);
  const [planDraft, setPlanDraft] = useState({
    name: "",
    description: "",
    billingCycle: "MONTHLY",
    durationDays: "30",
    amount: "",
    trialDays: "0",
    gracePeriodDays: "7",
    clientLimit: "",
    active: true,
  });
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>(["gym.membership_plans"]);
  const [assignment, setAssignment] = useState({ gymId: "", planId: "" });
  const [membershipPlanDraft, setMembershipPlanDraft] = useState({
    name: "",
    description: "",
    billingCycle: "MONTHLY",
    durationDays: "30",
    amount: "",
    joiningFee: "0",
    personalTrainingFee: "",
    services: "",
    accessType: "FULL_ACCESS",
    gymAccessTiming: "ALL_DAY",
    weeklyAccess: "ALL_DAYS",
    accessDays: [] as string[],
    personalTrainingIncluded: false,
    groupClassesIncluded: false,
    lockerAccessIncluded: false,
    renewalPolicy: "MANUAL",
    active: true,
  });
  const [clientAssignment, setClientAssignment] = useState({
    memberId: "",
    planId: "",
    recordOfflinePayment: false,
    paymentMethod: "UPI",
    reference: "",
  });
  const clientAssignmentInProgress = useRef(false);

  useEffect(() => {
    const dialog = membershipPlanDialogRef.current;
    if (!dialog) return;
    if (membershipPlanDialogOpen && !dialog.open) dialog.showModal();
    else if (!membershipPlanDialogOpen && dialog.open) dialog.close();
  }, [membershipPlanDialogOpen]);

  const endpoint = module === "platform-subscriptions"
    ? "/api/platform/subscriptions"
    : module === "membership-plans"
      ? "/api/gym/membership-plans"
      : module === "client-subscriptions"
        ? "/api/gym/client-subscriptions"
        : module === "gym-platform-plan"
          ? "/api/gym/subscription"
          : module === "available-memberships"
            ? "/api/member/subscriptions?discovery=true"
            : "/api/member/subscriptions";

  const reload = useCallback(async () => {
    setBusy(true);
    try {
      const result = await apiRequest<Record<string, unknown>>(endpoint);
      if (module === "client-subscriptions") {
        const [planResult, memberResult] = await Promise.all([
          apiRequest<{ plans: Array<Record<string, unknown>> }>("/api/gym/membership-plans"),
          apiRequest<{ records: Array<Record<string, unknown>> }>("/api/records/members"),
        ]);
        setData({ ...result, plans: planResult.plans, members: memberResult.records });
      } else {
        setData(result);
      }
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 402) {
        onError("A platform subscription is required before this gym can manage membership billing.");
      } else {
        onError(error instanceof Error ? error.message : "Unable to load subscriptions.");
      }
    } finally {
      setBusy(false);
    }
  }, [endpoint, module, onError]);

  useEffect(() => {
    const timer = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(timer);
  }, [reload]);

  async function checkout(planId: string) {
    setBusy(true);
    onError("");
    try {
      const result = await apiRequest<{ checkout: { amountMinor: number; currency: string } }>(
        "/api/member/subscriptions",
        "POST",
        { planId },
      );
      onNotice(`Checkout prepared: ${moneyInr(result.checkout.amountMinor)} ${result.checkout.currency}. Complete gateway verification to activate.`);
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to prepare checkout.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel(subscriptionId: string) {
    if (!cancelReason.trim()) {
      onError("A cancellation reason is required.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/api/member/subscriptions/${subscriptionId}`, "POST", { reason: cancelReason });
      onNotice("Cancellation request submitted.");
      setCancelReason("");
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to submit cancellation.");
    } finally {
      setBusy(false);
    }
  }

  function resetPlatformPlanForm() {
    setEditingPlatformPlanId(null);
    setPlanDraft({
      name: "",
      description: "",
      billingCycle: "MONTHLY",
      durationDays: "30",
      amount: "",
      trialDays: "0",
      gracePeriodDays: "7",
      clientLimit: "",
      active: true,
    });
    setSelectedFeatures(["gym.membership_plans"]);
  }

  function openEditPlatformPlan(plan: Record<string, unknown>) {
    const planId = typeof plan.id === "string" ? plan.id : "";
    if (!planId) {
      onError("Unable to identify this platform plan.");
      return;
    }
    const entitlements = Array.isArray(plan.entitlements)
      ? plan.entitlements as Array<Record<string, unknown>>
      : [];
    setEditingPlatformPlanId(planId);
    setPlanDraft({
      name: String(plan.name ?? ""),
      description: String(plan.description ?? ""),
      billingCycle: String(plan.billingCycle ?? "MONTHLY"),
      durationDays: String(plan.durationDays ?? 30),
      amount: (Number(plan.amountMinor ?? 0) / 100).toFixed(2),
      trialDays: String(plan.trialDays ?? 0),
      gracePeriodDays: String(plan.gracePeriodDays ?? 0),
      clientLimit: plan.clientLimit === null || plan.clientLimit === undefined ? "" : String(plan.clientLimit),
      active: plan.active !== false,
    });
    setSelectedFeatures(entitlements
      .filter((entitlement) => entitlement.enabled !== false && typeof entitlement.featureCode === "string")
      .map((entitlement) => String(entitlement.featureCode)));
    onError("");
    platformPlanFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function savePlatformPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    onError("");
    try {
      const payload = {
        name: planDraft.name,
        description: planDraft.description,
        billingCycle: planDraft.billingCycle,
        durationDays: Number(planDraft.durationDays),
        amountMinor: Math.round(Number(planDraft.amount) * 100),
        currency: "INR",
        trialDays: Number(planDraft.trialDays),
        gracePeriodDays: Number(planDraft.gracePeriodDays),
        clientLimit: planDraft.clientLimit ? Number(planDraft.clientLimit) : null,
        active: editingPlatformPlanId ? planDraft.active : true,
        entitlements: selectedFeatures.map((featureCode) => ({
          featureCode,
          enabled: true,
          ...(featureCode === "gym.member_limit" && planDraft.clientLimit
            ? { limitValue: Number(planDraft.clientLimit) }
            : {}),
        })),
      };
      if (editingPlatformPlanId) {
        await apiRequest(`/api/platform/subscriptions/${encodeURIComponent(editingPlatformPlanId)}`, "PATCH", payload);
      } else {
        await apiRequest("/api/platform/subscriptions", "POST", payload);
      }
      const wasEditing = editingPlatformPlanId !== null;
      resetPlatformPlanForm();
      onNotice(wasEditing ? "Platform subscription plan updated." : "Active platform subscription plan created.");
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to save subscription plan.");
    } finally {
      setBusy(false);
    }
  }

  async function deletePlatformPlan(plan: Record<string, unknown>) {
    const planId = typeof plan.id === "string" ? plan.id : "";
    if (!planId) {
      onError("Unable to identify this platform plan.");
      return;
    }
    if (!window.confirm(`Permanently delete "${String(plan.name ?? "this plan")}"? Plans assigned to gyms cannot be deleted.`)) return;

    setBusy(true);
    onError("");
    try {
      await apiRequest(`/api/platform/subscriptions/${encodeURIComponent(planId)}`, "DELETE");
      if (editingPlatformPlanId === planId) resetPlatformPlanForm();
      setAssignment((current) => current.planId === planId ? { ...current, planId: "" } : current);
      onNotice("Platform subscription plan deleted.");
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to delete subscription plan.");
    } finally {
      setBusy(false);
    }
  }

  async function assignPlatformPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!assignment.gymId || !assignment.planId) {
      onError("Choose both a gym and an active plan.");
      return;
    }
    setBusy(true);
    onError("");
    try {
      await apiRequest("/api/platform/subscriptions", "POST", {
        action: "assign",
        gymId: assignment.gymId,
        planId: assignment.planId,
      });
      onNotice("Plan assigned. If it has no trial, activate the pending subscription from the subscriptions table.");
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to assign subscription plan.");
    } finally {
      setBusy(false);
    }
  }

  async function updatePlatformSubscription(action: string, subscriptionId: string) {
    setBusy(true);
    onError("");
    try {
      await apiRequest("/api/platform/subscriptions", "POST", { action, subscriptionId });
      onNotice(action === "reactivate" ? "Gym subscription activated." : "Gym subscription updated.");
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to update gym subscription.");
    } finally {
      setBusy(false);
    }
  }

  async function createMembershipPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (membershipPlanDraft.weeklyAccess === "SELECTED_DAYS" && membershipPlanDraft.accessDays.length === 0) {
      onError("Select at least one day for weekly access.");
      return;
    }
    if (membershipPlanDraft.personalTrainingIncluded && !membershipPlanDraft.personalTrainingFee.trim()) {
      onError("Enter the Personal Training (PT) charges.");
      return;
    }
    setBusy(true);
    onError("");
    const updating = editingMembershipPlanId !== null;
    try {
      await apiRequest(
        updating ? `/api/gym/membership-plans/${encodeURIComponent(editingMembershipPlanId)}` : "/api/gym/membership-plans",
        updating ? "PATCH" : "POST",
        {
          name: membershipPlanDraft.name,
          description: membershipPlanDraft.description,
          billingCycle: membershipPlanDraft.billingCycle,
          durationDays: Number(membershipPlanDraft.durationDays),
          amountMinor: Math.round(Number(membershipPlanDraft.amount) * 100),
          joiningFeeMinor: Math.round(Number(membershipPlanDraft.joiningFee) * 100),
          personalTrainingIncluded: membershipPlanDraft.personalTrainingIncluded,
          personalTrainingFeeMinor: membershipPlanDraft.personalTrainingIncluded
            ? Math.round(Number(membershipPlanDraft.personalTrainingFee) * 100)
            : 0,
          currency: "INR",
          includedServices: membershipPlanDraft.services
            .split(/\r?\n|,/)
            .map((service) => service.trim())
            .filter(Boolean),
          accessType: membershipPlanDraft.accessType,
          gymAccessTiming: membershipPlanDraft.gymAccessTiming,
          weeklyAccess: membershipPlanDraft.weeklyAccess,
          accessDays: membershipPlanDraft.weeklyAccess === "SELECTED_DAYS" ? membershipPlanDraft.accessDays : [],
          groupClassesIncluded: membershipPlanDraft.groupClassesIncluded,
          lockerAccessIncluded: membershipPlanDraft.lockerAccessIncluded,
          renewalPolicy: membershipPlanDraft.renewalPolicy,
          active: membershipPlanDraft.active,
        },
      );
      setMembershipPlanDraft({
        name: "",
        description: "",
        billingCycle: "MONTHLY",
        durationDays: "30",
        amount: "",
        joiningFee: "0",
        personalTrainingFee: "",
        services: "",
        accessType: "FULL_ACCESS",
        gymAccessTiming: "ALL_DAY",
        weeklyAccess: "ALL_DAYS",
        accessDays: [],
        personalTrainingIncluded: false,
        groupClassesIncluded: false,
        lockerAccessIncluded: false,
        renewalPolicy: "MANUAL",
        active: true,
      });
      setEditingMembershipPlanId(null);
      setMembershipPlanDialogOpen(false);
      onNotice(updating ? "Membership plan updated." : "Membership plan created and made available to your members.");
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : updating ? "Unable to update membership plan." : "Unable to create membership plan.");
    } finally {
      setBusy(false);
    }
  }

  function closeMembershipPlanDialog() {
    if (busy) return;
    setMembershipPlanDialogOpen(false);
    setEditingMembershipPlanId(null);
  }

  function openNewMembershipPlanDialog() {
    setEditingMembershipPlanId(null);
    setMembershipPlanDraft({
      name: "",
      description: "",
      billingCycle: "MONTHLY",
      durationDays: "30",
      amount: "",
      joiningFee: "0",
      personalTrainingFee: "",
      services: "",
      accessType: "FULL_ACCESS",
      gymAccessTiming: "ALL_DAY",
      weeklyAccess: "ALL_DAYS",
      accessDays: [],
      personalTrainingIncluded: false,
      groupClassesIncluded: false,
      lockerAccessIncluded: false,
      renewalPolicy: "MANUAL",
      active: true,
    });
    onError("");
    setMembershipPlanDialogOpen(true);
  }

  function openEditMembershipPlanDialog(plan: Record<string, unknown>) {
    setEditingMembershipPlanId(String(plan.id));
    setMembershipPlanDraft({
      name: String(plan.name ?? ""),
      description: String(plan.description ?? ""),
      billingCycle: String(plan.billingCycle ?? "MONTHLY"),
      durationDays: String(plan.durationDays ?? 30),
      amount: (Number(plan.amountMinor ?? 0) / 100).toFixed(2),
      joiningFee: (Number(plan.joiningFeeMinor ?? 0) / 100).toFixed(2),
      personalTrainingFee: (Number(plan.personalTrainingFeeMinor ?? 0) / 100).toFixed(2),
      services: Array.isArray(plan.includedServices)
        ? plan.includedServices.filter((service): service is string => typeof service === "string").join("\n")
        : "",
      accessType: String(plan.accessType ?? "FULL_ACCESS"),
      gymAccessTiming: String(plan.gymAccessTiming ?? "ALL_DAY"),
      weeklyAccess: String(plan.weeklyAccess ?? "ALL_DAYS"),
      accessDays: Array.isArray(plan.accessDays)
        ? plan.accessDays.filter((day): day is string => typeof day === "string")
        : [],
      personalTrainingIncluded: plan.personalTrainingIncluded === true,
      groupClassesIncluded: plan.groupClassesIncluded === true,
      lockerAccessIncluded: plan.lockerAccessIncluded === true,
      renewalPolicy: String(plan.renewalPolicy ?? "MANUAL"),
      active: plan.active !== false,
    });
    onError("");
    setMembershipPlanDialogOpen(true);
  }

  async function deleteMembershipPlan(plan: Record<string, unknown>) {
    const planId = typeof plan.id === "string" ? plan.id : "";
    if (!planId) {
      onError("Unable to identify this membership plan.");
      return;
    }
    if (!window.confirm(`Permanently delete "${String(plan.name ?? "this plan")}"? Plans with existing memberships cannot be deleted.`)) return;

    setBusy(true);
    onError("");
    try {
      await apiRequest(`/api/gym/membership-plans/${encodeURIComponent(planId)}`, "DELETE");
      onNotice("Membership plan deleted.");
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to delete membership plan.");
    } finally {
      setBusy(false);
    }
  }

  async function assignClientMembership(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (clientAssignmentInProgress.current) return;
    const plans = Array.isArray(data?.plans) ? data.plans as Array<Record<string, unknown>> : [];
    const plan = plans.find((item) => item.id === clientAssignment.planId);
    if (!clientAssignment.memberId || !plan) {
      onError("Choose a member and an active membership plan.");
      return;
    }
    if (clientAssignment.recordOfflinePayment && !clientAssignment.reference.trim()) {
      onError("Enter the offline payment transaction reference.");
      return;
    }
    clientAssignmentInProgress.current = true;
    setBusy(true);
    onError("");
    try {
      const response = await apiRequest<{ reused?: boolean }>("/api/gym/client-subscriptions", "POST", {
        memberId: clientAssignment.memberId,
        planId: clientAssignment.planId,
        autoRenew: false,
        ...(clientAssignment.recordOfflinePayment
          ? {
              offlinePayment: {
                amountMinor: Number(plan.promotionalAmountMinor ?? plan.amountMinor)
                  + Number(plan.joiningFeeMinor ?? 0)
                  + (plan.personalTrainingIncluded === true ? Number(plan.personalTrainingFeeMinor ?? 0) : 0),
                paymentMethod: clientAssignment.paymentMethod,
                reference: clientAssignment.reference.trim(),
              },
            }
          : {}),
      });
      setClientAssignment({
        memberId: "",
        planId: "",
        recordOfflinePayment: false,
        paymentMethod: "UPI",
        reference: "",
      });
      onNotice(response.reused
        ? "This member already has this plan; no duplicate assignment was created."
        : clientAssignment.recordOfflinePayment
        ? "Membership assigned and offline payment recorded."
        : "Membership assigned. It remains Pending until payment is confirmed.");
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to assign membership.");
    } finally {
      clientAssignmentInProgress.current = false;
      setBusy(false);
    }
  }

  const recordKey = module === "platform-subscriptions"
    ? "plans"
    : module === "membership-plans"
      ? "plans"
      : module === "client-subscriptions"
        ? "subscriptions"
        : module === "available-memberships"
          ? "plans"
          : null;
  const records = recordKey && Array.isArray(data?.[recordKey])
    ? data[recordKey] as Array<Record<string, unknown>>
    : module === "my-subscription" && data?.currentSubscription && typeof data.currentSubscription === "object"
      ? [data.currentSubscription as Record<string, unknown>]
      : [];
  const createdDateSort = module === "platform-subscriptions"
    ? platformPlanDateSort
    : module === "membership-plans"
      ? membershipPlanDateSort
      : module === "client-subscriptions"
        ? membershipSubscriptionDateSort
        : null;
  const displayedRecords = createdDateSort
    ? [...records].sort((left, right) =>
        compareDateValues(
          typeof left.createdAt === "string" ? left.createdAt : null,
          typeof right.createdAt === "string" ? right.createdAt : null,
          createdDateSort,
        ),
      )
    : records;
  const amountToMinor = (value: string) => {
    const amount = Number(value);
    return Number.isFinite(amount) ? Math.max(0, Math.round(amount * 100)) : 0;
  };
  const membershipPlanTotalMinor = amountToMinor(membershipPlanDraft.amount)
    + amountToMinor(membershipPlanDraft.joiningFee)
    + (membershipPlanDraft.personalTrainingIncluded
      ? amountToMinor(membershipPlanDraft.personalTrainingFee)
      : 0);
  const gymSubscription = data?.subscription && typeof data.subscription === "object"
    ? data.subscription as Record<string, unknown>
    : null;
  const gymPlan = gymSubscription?.plan && typeof gymSubscription.plan === "object"
    ? gymSubscription.plan as Record<string, unknown>
    : null;
  const gymEntitlements = Array.isArray(gymPlan?.entitlements)
    ? gymPlan.entitlements as Array<Record<string, unknown>>
    : [];
  const gymHistory = Array.isArray(gymSubscription?.histories)
    ? gymSubscription.histories as Array<Record<string, unknown>>
    : [];
  const platformSubscriptions = Array.isArray(data?.subscriptions)
    ? data.subscriptions as Array<Record<string, unknown>>
    : [];
  const sortedPlatformSubscriptions = platformSubscriptionDateSort
    ? [...platformSubscriptions].sort((left, right) =>
        compareDateValues(
          typeof left.createdAt === "string" ? left.createdAt : null,
          typeof right.createdAt === "string" ? right.createdAt : null,
          platformSubscriptionDateSort,
        ),
      )
    : platformSubscriptions;

  return (
    <div className="resource-layout">
      {module === "gym-platform-plan" && role === "ADMIN" && (
        <>
          <section className="section-card editor-card">
            <div className="panel-title-row">
              <div><span className="card-kicker">PLATFORM BILLING</span><h2>{gymPlan ? String(gymPlan.name) : "No platform plan assigned"}</h2></div>
              {gymSubscription && <span className={`status-pill ${["ACTIVE", "TRIAL", "GRACE_PERIOD"].includes(String(gymSubscription.status)) ? "status-good" : "status-muted"}`}><i />{humanize(String(gymSubscription.status))}</span>}
            </div>
            {!gymSubscription ? (
              <div className="empty-state"><strong>Your gym does not have a platform subscription yet.</strong><p>Contact the ClietoFit Platform Administrator to assign a plan.</p></div>
            ) : (
              <>
                <p>{String(gymPlan?.description ?? "Your gym workspace subscription.")}</p>
                <div className="stat-grid">
                  <StatCard label="Plan price" value={moneyInr(Number(gymSubscription.amountMinor ?? 0))} note={String(gymSubscription.currency ?? "INR")} icon="＄" tone="green" />
                  <StatCard label="Billing cycle" value={humanize(String(gymSubscription.billingCycle ?? "—"))} note={`${String(gymPlan?.durationDays ?? "—")} days`} icon="◷" tone="blue" />
                  <StatCard label="Current period ends" value={formatDate(typeof gymSubscription.currentPeriodEnd === "string" ? gymSubscription.currentPeriodEnd : null, timeZone)} note={gymSubscription.trialEndsAt ? `Trial ends ${formatDate(String(gymSubscription.trialEndsAt), timeZone)}` : "Subscription period"} icon="▤" tone="orange" />
                  <StatCard label="Client limit" value={gymPlan?.clientLimit ? String(gymPlan.clientLimit) : "No limit"} note="Configured by platform plan" icon="◎" tone="green" />
                </div>
                {gymSubscription.status === "PENDING" && <div className="policy-callout"><span>i</span><p>Your plan is assigned but not activated. Contact the Platform Administrator to activate it. Membership plan management remains unavailable until activation.</p></div>}
                {gymSubscription.status === "SUSPENDED" && <div className="policy-callout"><span>i</span><p>This subscription is suspended. Contact the Platform Administrator to reactivate it.</p></div>}
                {gymSubscription.status === "EXPIRED" && <div className="policy-callout"><span>i</span><p>This subscription has expired. Contact the Platform Administrator to renew or assign a plan.</p></div>}
                <div className="settings-card">
                  <span className="card-kicker">INCLUDED FEATURES</span>
                  {gymEntitlements.length === 0
                    ? <p className="field-hint">No feature entitlements are configured for this plan.</p>
                    : <ul>{gymEntitlements.map((entitlement) => {
                      const feature = entitlement.feature as Record<string, unknown> | undefined;
                      return <li key={String(entitlement.featureCode)}>{String(feature?.name ?? entitlement.featureCode)}{entitlement.limitValue ? ` · limit ${String(entitlement.limitValue)}` : ""}</li>;
                    })}</ul>}
                </div>
              </>
            )}
          </section>
          {gymHistory.length > 0 && (
            <section className="section-card records-card">
              <div className="panel-title-row"><div><span className="card-kicker">SUBSCRIPTION HISTORY</span><h2>Recent changes</h2></div></div>
              <div className="table-scroll"><table className="data-table">
                <thead><tr><th>Event</th><th>Status</th><th>Date</th><th>Details</th></tr></thead>
                <tbody>{gymHistory.map((event) => <tr key={String(event.id)}>
                  <td>{humanize(String(event.eventType))}</td>
                  <td>{event.fromStatus ? `${humanize(String(event.fromStatus))} → ` : ""}{humanize(String(event.toStatus))}</td>
                  <td>{formatDate(String(event.createdAt), timeZone)}</td>
                  <td>{String(event.reason ?? "—")}</td>
                </tr>)}</tbody>
              </table></div>
            </section>
          )}
        </>
      )}
      {module === "platform-subscriptions" && role === "PLATFORM_ADMIN" && (
        <>
          <section className="section-card editor-card">
            <div className="panel-title-row"><div><span className="card-kicker">PLAN MANAGEMENT</span><h2>{editingPlatformPlanId ? "Edit platform plan" : "Create a platform plan"}</h2></div></div>
            <form ref={platformPlanFormRef} className="editor-form" onSubmit={(event) => void savePlatformPlan(event)}>
              <label className="field"><span>Plan name</span><input value={planDraft.name} onChange={(event) => setPlanDraft({ ...planDraft, name: event.target.value })} minLength={2} maxLength={100} required /></label>
              <label className="field"><span>Billing cycle</span><select value={planDraft.billingCycle} onChange={(event) => setPlanDraft({ ...planDraft, billingCycle: event.target.value })}><option value="MONTHLY">Monthly</option><option value="QUARTERLY">Quarterly</option><option value="HALF_YEARLY">Half-yearly</option><option value="YEARLY">Yearly</option><option value="CUSTOM">Custom</option></select></label>
              <label className="field"><span>Duration (days)</span><input type="number" min="1" max="3650" value={planDraft.durationDays} onChange={(event) => setPlanDraft({ ...planDraft, durationDays: event.target.value })} required /></label>
              <label className="field"><span>Price (INR)</span><input type="number" min="0" step="0.01" value={planDraft.amount} onChange={(event) => setPlanDraft({ ...planDraft, amount: event.target.value })} required /></label>
              <label className="field"><span>Trial days</span><input type="number" min="0" max="365" value={planDraft.trialDays} onChange={(event) => setPlanDraft({ ...planDraft, trialDays: event.target.value })} required /></label>
              <label className="field"><span>Grace period (days)</span><input type="number" min="0" max="365" value={planDraft.gracePeriodDays} onChange={(event) => setPlanDraft({ ...planDraft, gracePeriodDays: event.target.value })} required /></label>
              <label className="field"><span>Maximum gym clients (optional)</span><input type="number" min="1" value={planDraft.clientLimit} onChange={(event) => setPlanDraft({ ...planDraft, clientLimit: event.target.value })} /></label>
              <label className="field field-span"><span>Description</span><textarea value={planDraft.description} onChange={(event) => setPlanDraft({ ...planDraft, description: event.target.value })} maxLength={4000} /></label>
              <fieldset className="feature-entitlements field-span">
                <legend>Feature entitlements</legend>
                <p className="feature-entitlements-help">Select the features included in this subscription plan.</p>
                <div className="feature-entitlement-grid">
                  {(Array.isArray(data?.features) ? data.features as Array<{ code: string; name: string; description?: string }> : []).map((feature) => (
                    <label className={`feature-entitlement-option ${selectedFeatures.includes(feature.code) ? "selected" : ""}`} key={feature.code}>
                      <input
                        type="checkbox"
                        checked={selectedFeatures.includes(feature.code)}
                        onChange={(event) => setSelectedFeatures((current) =>
                          event.target.checked
                            ? [...current, feature.code]
                            : current.filter((value) => value !== feature.code),
                        )}
                      />
                      <span><strong>{feature.name}</strong><small>{feature.description || "Included subscription feature."}</small></span>
                    </label>
                  ))}
                  {!Array.isArray(data?.features) && (
                    <small className="field-hint">Feature entitlements are loading.</small>
                  )}
                </div>
              </fieldset>
              {editingPlatformPlanId && (
                <label className="check-field field-span">
                  <input type="checkbox" checked={planDraft.active} onChange={(event) => setPlanDraft({ ...planDraft, active: event.target.checked })} />
                  <span>Make this plan available for new gym subscriptions</span>
                </label>
              )}
              <div className="resource-create-actions field-span">
                {editingPlatformPlanId && <button className="button button-outline" type="button" disabled={busy} onClick={resetPlatformPlanForm}>Cancel edit</button>}
                <button className="button button-primary" disabled={busy}>{busy ? (editingPlatformPlanId ? "Saving…" : "Creating…") : (editingPlatformPlanId ? "Save changes" : "Create active plan")}</button>
              </div>
            </form>
          </section>
          <section className="section-card editor-card">
            <div className="panel-title-row"><div><span className="card-kicker">GYM BILLING</span><h2>Assign a plan to a gym</h2></div></div>
            <form className="editor-form" onSubmit={(event) => void assignPlatformPlan(event)}>
              <label className="field"><span>Gym workspace</span><select value={assignment.gymId} onChange={(event) => setAssignment({ ...assignment, gymId: event.target.value })} required><option value="">Select a gym</option>{(Array.isArray(data?.gyms) ? data.gyms as Array<Record<string, unknown>> : []).map((gym) => <option key={String(gym.id)} value={String(gym.id)}>{String(gym.name)}{gym.status !== "ACTIVE" ? " (suspended)" : ""}</option>)}</select></label>
              <label className="field"><span>Active plan</span><select value={assignment.planId} onChange={(event) => setAssignment({ ...assignment, planId: event.target.value })} required><option value="">Select a plan</option>{(Array.isArray(data?.plans) ? data.plans as Array<Record<string, unknown>> : []).filter((plan) => plan.active).map((plan) => <option key={String(plan.id)} value={String(plan.id)}>{String(plan.name)} · {moneyInr(Number(plan.promotionalAmountMinor ?? plan.amountMinor))} / {String(plan.billingCycle).toLowerCase().replace("_", " ")}</option>)}</select></label>
              <button className="button button-primary" disabled={busy}>{busy ? "Assigning…" : "Assign plan"}</button>
            </form>
            <p className="field-hint">Plans with a trial start in Trial status. Plans without a trial are assigned as Pending; activate them in the subscription list below.</p>
          </section>

          <section className="section-card records-card">
            <div className="panel-title-row"><div><span className="card-kicker">GYM SUBSCRIPTIONS</span><h2>Assigned subscriptions</h2></div></div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Gym</th>
                    <th>Plan</th>
                    <th>Status</th>
                    <th>Price</th>
                    <th
                      aria-sort={
                        platformSubscriptionDateSort === "asc"
                          ? "ascending"
                          : platformSubscriptionDateSort === "desc"
                            ? "descending"
                            : "none"
                      }
                    >
                      <button
                        className="date-sort-button"
                        type="button"
                        aria-label="Sort assigned subscriptions by Created Date"
                        onClick={() => setPlatformSubscriptionDateSort((current) => current === "asc" ? "desc" : "asc")}
                      >
                        Created Date
                        <span aria-hidden="true">{platformSubscriptionDateSort === "asc" ? " ↑" : platformSubscriptionDateSort === "desc" ? " ↓" : " ↕"}</span>
                      </button>
                    </th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedPlatformSubscriptions.map((subscription) => {
                    const gym = subscription.gym as Record<string, unknown> | undefined;
                    const plan = subscription.plan as Record<string, unknown> | undefined;
                    const status = String(subscription.status ?? "UNKNOWN");
                    const subscriptionTimeZone = typeof gym?.timezone === "string" ? gym.timezone : timeZone;
                    return <tr key={String(subscription.id)}>
                      <td><strong className="cell-title">{String(gym?.name ?? "Gym")}</strong></td>
                      <td>{String(plan?.name ?? "Plan")}</td>
                      <td><span className={`status-pill ${["ACTIVE", "TRIAL"].includes(status) ? "status-good" : "status-muted"}`}><i />{humanize(status)}</span></td>
                      <td className="amount-cell">{moneyInr(Number(subscription.amountMinor ?? 0))}</td>
                      <td>{formatDate(typeof subscription.createdAt === "string" ? subscription.createdAt : null, subscriptionTimeZone)}</td>
                      <td className="row-actions">
                        {status !== "ACTIVE" && status !== "TRIAL" && <button className="action-button" disabled={busy} onClick={() => void updatePlatformSubscription("reactivate", String(subscription.id))}>{status === "PENDING" ? "Activate" : "Reactivate"}</button>}
                        {status === "ACTIVE" && <button className="action-button action-warn" disabled={busy} onClick={() => void updatePlatformSubscription("suspend", String(subscription.id))}>Suspend</button>}
                      </td>
                    </tr>;
                  })}
                  {platformSubscriptions.length === 0 && <tr><td colSpan={6}>No gym subscriptions assigned yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      {module === "membership-plans" && role === "ADMIN" && (
        <>
          <section className="section-card editor-card">
            <div className="panel-title-row">
              <div><span className="card-kicker">GYM MEMBERSHIPS</span><h2>Membership plans</h2></div>
              <button className="button button-primary" type="button" disabled={busy} onClick={openNewMembershipPlanDialog}>＋ Create membership plan</button>
            </div>
          </section>
          <dialog
            ref={membershipPlanDialogRef}
            className="platform-modal-card resource-create-dialog membership-plan-dialog"
            aria-labelledby="membership-plan-dialog-title"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeMembershipPlanDialog();
            }}
            onCancel={(event) => {
              event.preventDefault();
              closeMembershipPlanDialog();
            }}
          >
            <header className="platform-modal-heading">
              <div>
                <span className="card-kicker">GYM MEMBERSHIPS</span>
                <h2 id="membership-plan-dialog-title">{editingMembershipPlanId ? "Edit membership plan" : "Create a membership plan"}</h2>
                <p className="muted">{editingMembershipPlanId ? "Update the plan details and member availability." : "Enter the details below to make this plan available to your members."}</p>
              </div>
              <button className="platform-modal-close" type="button" onClick={closeMembershipPlanDialog} disabled={busy} aria-label="Close membership plan form">×</button>
            </header>
            <form className="editor-form membership-plan-dialog-form" onSubmit={(event) => void createMembershipPlan(event)}>
              <label className="field membership-plan-main-field"><span>Plan name</span><input value={membershipPlanDraft.name} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, name: event.target.value })} minLength={2} maxLength={100} required /></label>
              <label className="field membership-plan-main-field"><span>Billing cycle</span><select value={membershipPlanDraft.billingCycle} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, billingCycle: event.target.value })}><option value="MONTHLY">Monthly</option><option value="QUARTERLY">Quarterly</option><option value="HALF_YEARLY">Half-yearly</option><option value="YEARLY">Yearly</option><option value="CUSTOM">Custom</option></select></label>
              <label className="field membership-plan-compact-field"><span>Duration (days)</span><input type="number" min="1" max="3650" value={membershipPlanDraft.durationDays} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, durationDays: event.target.value })} required /></label>
              <label className="field membership-plan-compact-field"><span>Membership price (₹) *</span><input type="number" min="0" step="0.01" value={membershipPlanDraft.amount} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, amount: event.target.value })} required /></label>
              <label className="field membership-plan-compact-field"><span>Joining fee (₹)</span><input type="number" min="0" step="0.01" value={membershipPlanDraft.joiningFee} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, joiningFee: event.target.value })} /></label>
              <div className="membership-plan-pt-row field-span">
                <label className="check-field membership-plan-pt-checkbox">
                  <input type="checkbox" checked={membershipPlanDraft.personalTrainingIncluded} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, personalTrainingIncluded: event.target.checked })} />
                  <span>Personal Training (PT)</span>
                </label>
                {membershipPlanDraft.personalTrainingIncluded && (
                  <label className="field membership-plan-pt-fee">
                    <span>PT charges (₹)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={membershipPlanDraft.personalTrainingFee}
                      onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, personalTrainingFee: event.target.value })}
                      required
                    />
                  </label>
                )}
              </div>
              <div className="membership-plan-total-preview field-span" aria-live="polite">
                <span>Total membership amount</span>
                <strong>{moneyInr(membershipPlanTotalMinor)}</strong>
              </div>
              <label className="field membership-plan-compact-field"><span>Renewal policy</span><select value={membershipPlanDraft.renewalPolicy} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, renewalPolicy: event.target.value })}><option value="MANUAL">Manual renewal</option><option value="AUTO">Automatic renewal</option></select></label>
              <label className="field field-span"><span>Description</span><textarea value={membershipPlanDraft.description} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, description: event.target.value })} maxLength={4000} /></label>
              <label className="field field-span"><span>Other included services (comma or newline separated)</span><textarea value={membershipPlanDraft.services} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, services: event.target.value })} maxLength={4000} placeholder="Sauna access, nutrition consultation" /></label>
              <fieldset className="membership-plan-options">
                <legend>Access and included benefits</legend>
                <div className="membership-plan-options-grid">
                  <label className="field">
                    <span>Access type</span>
                    <select value={membershipPlanDraft.accessType} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, accessType: event.target.value })}>
                      <option value="FULL_ACCESS">Full access</option>
                      <option value="LIMITED_ACCESS">Limited access</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Gym access timing</span>
                    <select value={membershipPlanDraft.gymAccessTiming} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, gymAccessTiming: event.target.value })}>
                      <option value="ALL_DAY">All day</option>
                      <option value="MORNING">Morning</option>
                      <option value="EVENING">Evening</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Weekly access</span>
                    <select value={membershipPlanDraft.weeklyAccess} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, weeklyAccess: event.target.value, accessDays: event.target.value === "SELECTED_DAYS" ? membershipPlanDraft.accessDays : [] })}>
                      <option value="ALL_DAYS">All days</option>
                      <option value="WEEKDAYS">Weekdays</option>
                      <option value="SELECTED_DAYS">Selected days</option>
                    </select>
                  </label>
                  {membershipPlanDraft.weeklyAccess === "SELECTED_DAYS" && (
                    <fieldset className="membership-plan-day-picker">
                      <legend>Select access days</legend>
                      <div className="membership-plan-days-grid">
                        {shiftWeekdays.map((day) => (
                          <label className="check-field" key={day.value}>
                            <input
                              type="checkbox"
                              checked={membershipPlanDraft.accessDays.includes(day.value)}
                              onChange={(event) => setMembershipPlanDraft({
                                ...membershipPlanDraft,
                                accessDays: event.target.checked
                                  ? [...membershipPlanDraft.accessDays, day.value]
                                  : membershipPlanDraft.accessDays.filter((value) => value !== day.value),
                              })}
                            />
                            <span>{day.label}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <fieldset className="membership-plan-benefits">
                    <legend>Included benefits</legend>
                    <div className="membership-plan-benefits-grid">
                      <label className="check-field">
                        <input type="checkbox" checked={membershipPlanDraft.groupClassesIncluded} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, groupClassesIncluded: event.target.checked })} />
                        <span>Group classes</span>
                      </label>
                      <label className="check-field">
                        <input type="checkbox" checked={membershipPlanDraft.lockerAccessIncluded} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, lockerAccessIncluded: event.target.checked })} />
                        <span>Locker access</span>
                      </label>
                    </div>
                  </fieldset>
                </div>
              </fieldset>
              {editingMembershipPlanId && (
                <label className="check-field membership-plan-active-toggle">
                  <input type="checkbox" checked={membershipPlanDraft.active} onChange={(event) => setMembershipPlanDraft({ ...membershipPlanDraft, active: event.target.checked })} />
                  <span>Make this plan available to members</span>
                </label>
              )}
              <div className="resource-create-actions">
                <button className="button button-outline" type="button" onClick={closeMembershipPlanDialog} disabled={busy}>Cancel</button>
                <button className="button button-primary" disabled={busy}>{busy ? (editingMembershipPlanId ? "Saving…" : "Creating…") : (editingMembershipPlanId ? "Save changes" : "Create membership plan")}</button>
              </div>
            </form>
          </dialog>
        </>
      )}
      {module === "client-subscriptions" && role === "ADMIN" && (
        <section className="section-card editor-card">
          <div className="panel-title-row"><div><span className="card-kicker">MEMBERSHIP SUBSCRIPTIONS</span><h2>Assign a plan to a member</h2></div></div>
          <form className="editor-form" onSubmit={(event) => void assignClientMembership(event)}>
            <label className="field"><span>Member</span><select value={clientAssignment.memberId} onChange={(event) => setClientAssignment({ ...clientAssignment, memberId: event.target.value })} required>
              <option value="">Select a member</option>
              {(Array.isArray(data?.members) ? data.members as Array<Record<string, unknown>> : []).filter((member) => member.status === "ACTIVE").map((member) => <option key={String(member.id)} value={String(member.id)}>{String(member.name)} · {String(member.email)}</option>)}
            </select></label>
            <label className="field"><span>Membership plan</span><select value={clientAssignment.planId} onChange={(event) => setClientAssignment({ ...clientAssignment, planId: event.target.value })} required>
              <option value="">Select an active plan</option>
              {(Array.isArray(data?.plans) ? data.plans as Array<Record<string, unknown>> : []).filter((plan) => plan.active).map((plan) => <option key={String(plan.id)} value={String(plan.id)}>{String(plan.name)} · {moneyInr(Number(plan.promotionalAmountMinor ?? plan.amountMinor))} membership + {moneyInr(Number(plan.joiningFeeMinor ?? 0))} joining{plan.personalTrainingIncluded === true ? ` + ${moneyInr(Number(plan.personalTrainingFeeMinor ?? 0))} PT` : ""}</option>)}
            </select></label>
            <label className="check-field field-span"><input type="checkbox" checked={clientAssignment.recordOfflinePayment} onChange={(event) => setClientAssignment({ ...clientAssignment, recordOfflinePayment: event.target.checked })} /><span>Record an offline payment now (activates this membership)</span></label>
            {clientAssignment.recordOfflinePayment && (
              <>
                <label className="field"><span>Payment method</span><select value={clientAssignment.paymentMethod} onChange={(event) => setClientAssignment({ ...clientAssignment, paymentMethod: event.target.value })}><option value="UPI">UPI</option><option value="CASH">Cash</option><option value="CARD">Card</option><option value="NET_BANKING">Net banking</option><option value="WALLET">Wallet</option><option value="BANK_TRANSFER">Bank transfer</option></select></label>
                <label className="field"><span>Transaction reference</span><input value={clientAssignment.reference} onChange={(event) => setClientAssignment({ ...clientAssignment, reference: event.target.value })} maxLength={200} required /></label>
              </>
            )}
            <button className="button button-primary" disabled={busy}>{busy ? "Assigning…" : "Assign membership"}</button>
          </form>
          <p className="field-hint">Without an offline payment, assignment is Pending until payment is confirmed. Eligible plans with a trial start in Trial status.</p>
        </section>
      )}
      {module === "my-subscription" && (
        <section className="section-card editor-card">
          <div className="panel-title-row"><div><span className="card-kicker">CANCELLATION REQUEST</span><h2>Request a membership change</h2></div></div>
          <form className="editor-form" onSubmit={(event) => {
            event.preventDefault();
            const subscription = data?.currentSubscription && typeof data.currentSubscription === "object"
              ? data.currentSubscription as Record<string, unknown>
              : undefined;
            if (subscription?.id) void cancel(String(subscription.id));
          }}>
            <label className="field"><span>Reason</span><textarea value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} maxLength={2000} required /></label>
            <button className="button button-outline" disabled={busy}>Submit request</button>
          </form>
        </section>
      )}
      {module !== "gym-platform-plan" && <section className="section-card records-card">
        <div className="panel-title-row">
          <div>
            <span className="card-kicker">{module === "available-memberships" ? "MEMBERSHIPS" : "SUBSCRIPTION DATA"}</span>
            <h2>{busy ? "Loading…" : module === "available-memberships" ? "Choose Your Membership" : `${records.length} ${records.length === 1 ? "record" : "records"}`}</h2>
            {module === "available-memberships" && <p className="member-membership-intro">Select a plan that matches your fitness goals.</p>}
          </div>
          <button className="text-button" type="button" disabled={busy} onClick={() => void reload()}>Refresh</button>
        </div>
        {records.length === 0 ? (
          <div className="empty-state">
            <span className="empty-mark">▤</span>
            <strong>{module === "available-memberships" ? "No membership plans available" : "No subscription records yet"}</strong>
            <p>{module === "available-memberships" ? "Check back later for membership options from your gym." : "Records will appear after plans or subscriptions are created."}</p>
          </div>
        ) : module === "available-memberships" ? (
          <div className="member-membership-grid">
            {records.map((plan, index) => {
              const planId = String(plan.id ?? index);
              const planName = String(plan.name ?? "Membership plan");
              const pricing = membershipPlanPricing(plan);
              const access = membershipPlanAccessSummary(plan);
              const benefits = membershipPlanBenefitItems(plan);
              const durationDays = Number(plan.durationDays);
              const validity = durationDays > 0 ? `${durationDays} days` : humanize(String(plan.billingCycle ?? "CUSTOM"));
              const renewal = plan.renewalPolicy === "AUTO" ? "Automatic renewal" : "Manual renewal";
              return (
                <article className="member-membership-card" key={planId}>
                  <header className="member-membership-card-header">
                    <h3>{planName}</h3>
                    <strong className="member-membership-price">{moneyInr(pricing.membershipPriceMinor)}</strong>
                    <small>Membership price</small>
                    <span className="member-membership-validity">{validity} · {humanize(String(plan.billingCycle ?? "CUSTOM"))}</span>
                  </header>
                  <div className="member-membership-divider" />
                  <section className="member-membership-details" aria-label="Plan access and benefits">
                    <h4>Access and included benefits</h4>
                    <ul>
                      <li className="member-membership-benefit-included"><span aria-hidden="true">✓</span><span>{access.access}</span></li>
                      <li className="member-membership-benefit-included"><span aria-hidden="true">✓</span><span>Weekly access · {access.schedule}</span></li>
                      {benefits.map((benefit) => (
                        <li className={benefit.included ? "member-membership-benefit-included" : "member-membership-benefit-excluded"} key={benefit.label}>
                          <span aria-hidden="true">{benefit.included ? "✓" : "×"}</span>
                          <span>{benefit.label} · {benefit.included ? "Included" : "Not included"}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="member-membership-renewal"><span>Renewal</span><strong>{renewal}</strong></div>
                  </section>
                  <dl className="member-membership-total">
                    <div><dt>Membership price</dt><dd>{moneyInr(pricing.membershipPriceMinor)}</dd></div>
                    {pricing.joiningFeeMinor > 0 && <div><dt>Joining fee (one-time)</dt><dd>{moneyInr(pricing.joiningFeeMinor)}</dd></div>}
                    {pricing.personalTrainingIncluded && <div><dt>Personal Training (PT)</dt><dd>{moneyInr(pricing.personalTrainingFeeMinor)}</dd></div>}
                    {pricing.taxMinor > 0 && <div><dt>Tax</dt><dd>{moneyInr(pricing.taxMinor)}</dd></div>}
                    <div className="member-membership-total-due"><dt>Total payable</dt><dd>{moneyInr(pricing.totalMinor)}</dd></div>
                  </dl>
                  <button className="button button-primary member-membership-choose" type="button" disabled={busy} onClick={() => void checkout(planId)}>Choose plan</button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="table-scroll">
            <table className={`data-table${module === "membership-plans" ? " membership-plans-table" : ""}`}>
              <thead>
                <tr>
                  <th>{module === "client-subscriptions" ? "Member / plan" : "Name"}</th>
                  <th>Status</th>
                  <th>{module === "membership-plans" ? "Pricing" : "Amount"}</th>
                  <th>Period</th>
                  {(module === "platform-subscriptions"
                    || (role === "ADMIN" && (module === "membership-plans" || module === "client-subscriptions"))) && (
                    <th
                      aria-sort={
                        createdDateSort === "asc"
                          ? "ascending"
                          : createdDateSort === "desc"
                            ? "descending"
                            : "none"
                      }
                    >
                      <button
                        className="date-sort-button"
                        type="button"
                        aria-label={`Sort ${module === "membership-plans" ? "membership plans" : module === "client-subscriptions" ? "membership subscriptions" : "subscription plans"} by Created Date`}
                        onClick={() => {
                          const updateSort = (current: "asc" | "desc" | null) => current === "asc" ? "desc" : "asc";
                          if (module === "platform-subscriptions") setPlatformPlanDateSort(updateSort);
                          else if (module === "membership-plans") setMembershipPlanDateSort(updateSort);
                          else setMembershipSubscriptionDateSort(updateSort);
                        }}
                      >
                        Created Date
                        <span aria-hidden="true">{createdDateSort === "asc" ? " ↑" : createdDateSort === "desc" ? " ↓" : " ↕"}</span>
                      </button>
                    </th>
                  )}
                  {module === "membership-plans" && <th>Access and benefits</th>}
                  {(module === "membership-plans" || module === "platform-subscriptions") && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {displayedRecords.map((row, index) => {
                  const plan = row.plan as Record<string, unknown> | undefined;
                  const member = row.member as Record<string, unknown> | undefined;
                  const name = String(row.name ?? plan?.name ?? row.title ?? member?.name ?? "Subscription");
                  const status = String(row.status ?? (row.active === false ? "INACTIVE" : "ACTIVE"));
                  const membershipPricing = module === "membership-plans" ? membershipPlanPricing(row) : null;
                  const amountMinor = membershipPricing?.membershipPriceMinor ?? Number(row.amountMinor ?? row.amountCents ?? plan?.amountMinor ?? 0);
                  const period = row.endAt ? formatDate(String(row.endAt), timeZone) : row.durationDays ? `${String(row.durationDays)} days` : row.billingCycle ? String(row.billingCycle) : "—";
                  const planAccess = module === "membership-plans"
                    ? membershipPlanAccessSummary(row)
                    : null;
                  const planCountKey = module === "platform-subscriptions" ? "gymSubscriptions" : "clientSubscriptions";
                  const planSubscriptionCount = row._count && typeof row._count === "object"
                    ? Number((row._count as Record<string, unknown>)[planCountKey] ?? 0)
                    : 0;
                  return (
                    <tr key={String(row.id ?? index)}>
                      <td>
                        {module === "client-subscriptions" ? (
                          <>
                            <strong className="cell-title">{String(member?.name ?? "Member")}</strong>
                            <small className="cell-subtitle">{String(plan?.name ?? "Membership plan")}</small>
                          </>
                        ) : <strong className="cell-title">{name}</strong>}
                      </td>
                      <td><span className={`status-pill ${["ACTIVE", "TRIAL", "PAID"].includes(status) ? "status-good" : "status-muted"}`}><i />{humanize(status)}</span></td>
                      {membershipPricing ? (
                        <td className="amount-cell membership-plan-price-cell">
                          <strong className="cell-title">{moneyInr(amountMinor)}</strong>
                          <small>Membership price</small>
                          <small>Joining fee (one-time): {moneyInr(membershipPricing?.joiningFeeMinor ?? Number(row.joiningFeeMinor ?? 0))}</small>
                          {membershipPricing?.personalTrainingIncluded && <small>Personal Training (PT): {moneyInr(membershipPricing.personalTrainingFeeMinor)}</small>}
                          <small>Total before tax: {moneyInr(membershipPricing?.subtotalMinor ?? amountMinor)}</small>
                        </td>
                      ) : (
                        <td className="amount-cell">{amountMinor > 0 ? moneyInr(amountMinor) : "—"}</td>
                      )}
                      <td>{period}</td>
                      {(module === "platform-subscriptions"
                        || (role === "ADMIN" && (module === "membership-plans" || module === "client-subscriptions"))) && (
                        <td>{formatDate(typeof row.createdAt === "string" ? row.createdAt : null, timeZone)}</td>
                      )}
                      {planAccess && (
                        <td className="membership-plan-summary-cell">
                          <strong className="cell-title">{planAccess.access}</strong>
                          <small className="cell-subtitle">{planAccess.schedule}</small>
                          <small className="cell-subtitle">{planAccess.benefits}</small>
                        </td>
                      )}
                      {module === "membership-plans" && (
                        <td className="row-actions membership-plan-actions">
                          <div>
                            <button className="action-button" disabled={busy} onClick={() => openEditMembershipPlanDialog(row)}>Edit</button>
                            <button
                              className="action-button action-danger"
                              disabled={busy || planSubscriptionCount > 0}
                              title={planSubscriptionCount > 0 ? "Plans with existing memberships cannot be deleted." : "Delete membership plan"}
                              onClick={() => void deleteMembershipPlan(row)}
                            >
                              Delete
                            </button>
                          </div>
                          {planSubscriptionCount > 0 && <small className="cell-subtitle">In use by {planSubscriptionCount} {planSubscriptionCount === 1 ? "membership" : "memberships"}</small>}
                        </td>
                      )}
                      {module === "platform-subscriptions" && (
                        <td className="row-actions">
                          <div>
                            <button className="action-button" disabled={busy} onClick={() => openEditPlatformPlan(row)}>Edit</button>
                            <button
                              className="action-button action-danger"
                              disabled={busy || planSubscriptionCount > 0}
                              title={planSubscriptionCount > 0 ? "Plans assigned to gyms cannot be deleted." : "Delete platform subscription plan"}
                              onClick={() => void deletePlatformPlan(row)}
                            >
                              Delete
                            </button>
                          </div>
                          {planSubscriptionCount > 0 && <small className="cell-subtitle">Assigned to {planSubscriptionCount} {planSubscriptionCount === 1 ? "gym" : "gyms"}</small>}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>}
    </div>
  );
}

function PortalLoadingScreen({
  title = "Getting your gym ready",
  detail = "Preparing your training workspace...",
  error,
}: {
  title?: string;
  detail?: string;
  error?: string;
}) {
  const hasError = Boolean(error);
  const backgroundVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (hasError) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function syncVideoPlayback() {
      const video = backgroundVideoRef.current;
      if (!video) return;
      if (reducedMotion.matches) {
        video.pause();
        return;
      }

      void video.play().catch((playbackError: unknown) => {
        console.warn("Clieto Fit loading background video could not start.", playbackError);
      });
    }

    syncVideoPlayback();
    reducedMotion.addEventListener("change", syncVideoPlayback);
    return () => reducedMotion.removeEventListener("change", syncVideoPlayback);
  }, [hasError]);

  return (
    <main
      className={`portal-loading-screen${hasError ? " portal-loading-error" : ""}`}
      role={hasError ? "alert" : "status"}
      aria-live={hasError ? undefined : "polite"}
      aria-busy={!hasError}
    >
      {!hasError && (
        <video
          ref={backgroundVideoRef}
          className="portal-loading-video"
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
          tabIndex={-1}
        >
          <source src="/videos/login-gym-background.mp4" type="video/mp4" />
        </video>
      )}
      <div className="portal-loading-overlay" aria-hidden="true" />
      <section className="portal-loading-card">
        <div className="brand portal-loading-brand">
          <span className="brand-mark">C</span>
          <span>clieto<span className="brand-accent">fit</span></span>
        </div>
        <div className="portal-loading-orbit" aria-hidden="true">
          <svg viewBox="0 0 120 64">
            <rect x="10" y="22" width="12" height="20" rx="4" />
            <rect x="26" y="14" width="10" height="36" rx="4" />
            <rect x="36" y="29" width="48" height="6" rx="3" />
            <rect x="84" y="14" width="10" height="36" rx="4" />
            <rect x="98" y="22" width="12" height="20" rx="4" />
          </svg>
        </div>
        <p className="portal-loading-kicker">YOUR FITNESS WORKSPACE</p>
        <h1>{hasError ? "We couldn't load your portal" : title}</h1>
        <p className="portal-loading-detail">{error || detail}</p>
        {!hasError && (
          <div className="portal-loading-progress">
            <div className="portal-loading-track" aria-hidden="true">
              <span />
            </div>
            <span className="portal-loading-progress-label">Preparing your workspace</span>
          </div>
        )}
      </section>
    </main>
  );
}

export default function DashboardClient({ platformAdminRoute = false }: { platformAdminRoute?: boolean }) {
  const router = useRouter();
  const [initialPortal, setInitialPortal] = useState<PortalData | null>(null);
  const [initialMemberProfile, setInitialMemberProfile] = useState<MemberProfileResponse | null>(null);
  const [initialAdminProfile, setInitialAdminProfile] = useState<GymAdminProfileResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const data = await apiRequest<PortalData>("/api/portal");
        if (!active) return;
        if ((data.user.role === "PLATFORM_ADMIN") !== platformAdminRoute) {
          router.replace(data.user.role === "PLATFORM_ADMIN" ? "/platform-admin" : "/dashboard");
          return;
        }
        const memberProfile = data.user.role === "USER"
          ? await apiRequest<MemberProfileResponse>("/api/member-profile")
          : null;
        const adminProfile = ["ADMIN", "TRAINER"].includes(data.user.role)
          ? await apiRequest<GymAdminProfileResponse>("/api/admin-profile")
          : null;
        if (!active) return;
        setInitialPortal(data);
        setInitialMemberProfile(memberProfile);
        setInitialAdminProfile(adminProfile);
      } catch (requestError) {
        if (!active) return;
        if (requestError instanceof ApiRequestError && requestError.status === 401) {
          window.location.replace("/login");
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to verify your session.",
        );
      }
    }
    void checkSession();
    return () => {
      active = false;
    };
  }, [platformAdminRoute, router]);

  if (!initialPortal) {
    return (
      <PortalLoadingScreen
        detail="Checking your sign-in and preparing your workspace..."
        error={error || undefined}
      />
    );
  }

  return (
    <DashboardWorkspace
      key={initialPortal.user.id}
      principal={initialPortal.user}
      initialPortal={initialPortal}
      initialMemberProfile={initialMemberProfile}
      initialAdminProfile={initialAdminProfile}
    />
  );
}

function DashboardWorkspace({
  principal,
  initialPortal,
  initialMemberProfile,
  initialAdminProfile,
}: {
  principal: Principal;
  initialPortal: PortalData;
  initialMemberProfile: MemberProfileResponse | null;
  initialAdminProfile: GymAdminProfileResponse | null;
}) {
  const router = useRouter();
  const [active, setActive] = useState<Module>(() => {
    const defaultModule =
      principal.role === "USER" && !initialMemberProfile?.onboardingComplete ? "profile" : "overview";
    if (!initialPortal.disabledMenus.includes(`${principal.role}:${defaultModule}`)) {
      return defaultModule;
    }
    return navigation[principal.role].find(
      (item) => !initialPortal.disabledMenus.includes(`${principal.role}:${item.id}`),
    )?.id ?? defaultModule;
  });
  const [expandedNavigationGroups, setExpandedNavigationGroups] = useState(
    () => {
      const activeGroup = roleNavigationGroups[principal.role]?.find((group) =>
        group.moduleIds.includes(active),
      );
      return new Set(activeGroup ? [activeGroup.id] : []);
    },
  );
  const [adminAttendanceView, setAdminAttendanceView] = useState<"members" | "trainers">("members");
  const [memberProfile, setMemberProfile] = useState(initialMemberProfile);
  const [onboardingComplete, setOnboardingComplete] = useState(
    principal.role !== "USER" || initialMemberProfile?.onboardingComplete === true,
  );
  const [adminOnboardingComplete, setAdminOnboardingComplete] = useState(
    !["ADMIN", "TRAINER"].includes(principal.role) || initialAdminProfile?.onboardingComplete === true,
  );
  const [adminProfile, setAdminProfile] = useState(initialAdminProfile);
  const [portal, setPortal] = useState<PortalData | null>(initialPortal);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [profilePhotoPreviewUrl, setProfilePhotoPreviewUrl] = useState<string | null>(null);
  const timeZone = portal?.gym?.timezone ?? principal.gymTimezone ?? DEFAULT_TIME_ZONE;
  const memberAttendanceToday = attendanceDateForTimeZone(timeZone);
  const memberAttendanceMonthStart = `${memberAttendanceToday.slice(0, 7)}-01`;
  const [memberAttendanceFromDate, setMemberAttendanceFromDate] = useState(memberAttendanceMonthStart);
  const [memberAttendanceToDate, setMemberAttendanceToDate] = useState(memberAttendanceToday);
  const [memberAttendanceRangeLoading, setMemberAttendanceRangeLoading] = useState(false);
  const memberAttendanceRange = useRef<AttendanceDateRange>({
    from: memberAttendanceMonthStart,
    to: memberAttendanceToday,
  });
  const [records, setRecords] = useState<Row[]>([]);
  const [memberOptions, setMemberOptions] = useState<Row[]>([]);
  const [trainerOptions, setTrainerOptions] = useState<Row[]>([]);
  const [feeOptions, setFeeOptions] = useState<Row[]>([]);
  const recordsRequestVersion = useRef(0);
  const saveRecordInProgress = useRef(false);
  const dropdownOptionsCache = useRef(
    new Map<string, { records?: Row[]; expiresAt: number; pending?: Promise<Row[]> }>(),
  );
  const [platform, setPlatform] = useState<PlatformData | null>(null);
  const [gymSettings, setGymSettings] = useState<GymInfo | null>(initialPortal.gym ?? null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Row | null>(null);
  const [memberProfileView, setMemberProfileView] = useState<MemberProfileResponse | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attendanceScannerOpen, setAttendanceScannerOpen] = useState(false);
  const [loading, setLoading] = useState(principal.role === "PLATFORM_ADMIN");
  const [ticketRefreshKey, setTicketRefreshKey] = useState(0);
  const [trainerAssignmentRefreshKey, setTrainerAssignmentRefreshKey] = useState(0);
  const [ticketNotificationCount, setTicketNotificationCount] = useState(0);
  const [gymSubscriptionRequest, setGymSubscriptionRequest] = useState<GymSubscriptionRequest>(null);
  const [gymSubscriptionRequestLoading, setGymSubscriptionRequestLoading] = useState(principal.role === "ADMIN");
  const [gymSubscriptionRequestSubmitting, setGymSubscriptionRequestSubmitting] = useState(false);
  const [subscriptionRequestConfirmationOpen, setSubscriptionRequestConfirmationOpen] = useState(false);
  const [platformSubscriptionRequests, setPlatformSubscriptionRequests] = useState<PlatformSubscriptionRequest[]>([]);
  const [platformSubscriptionRequestPendingCount, setPlatformSubscriptionRequestPendingCount] = useState(0);
  const [platformSubscriptionRequestsOpen, setPlatformSubscriptionRequestsOpen] = useState(false);
  const [platformSubscriptionRequestsLoading, setPlatformSubscriptionRequestsLoading] = useState(false);
  const [platformSubscriptionRequestError, setPlatformSubscriptionRequestError] = useState("");
  const [handlingSubscriptionRequestId, setHandlingSubscriptionRequestId] = useState<string | null>(null);
  const [subscriptionNow, setSubscriptionNow] = useState(() => new Date());
  const ticketNotificationCursor = useRef<string | null>(null);
  const platformSubscriptionRequestLoadVersion = useRef(0);
  const ticketNotificationStorageKey = `clieto-fit:ticket-notifications:${principal.id}`;

  const markTicketNotificationsSeen = useCallback(() => {
    const cursor = new Date().toISOString();
    ticketNotificationCursor.current = cursor;
    window.localStorage.setItem(ticketNotificationStorageKey, cursor);
    setTicketNotificationCount(0);
  }, [ticketNotificationStorageKey]);

  useEffect(() => {
    const interval = window.setInterval(() => setSubscriptionNow(new Date()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const loadPortal = useCallback(async () => {
    const data = await apiRequest<PortalData>("/api/portal");
    setPortal(data);
    setActive((current) => {
      const visible = navigation[principal.role].filter(
        (item) => !data.disabledMenus.includes(`${principal.role}:${item.id}`),
      );
      const available = principal.role === "USER" && !onboardingComplete
        ? visible.filter((item) => item.id === "profile")
        : visible;
      return available.some((item) => item.id === current) ? current : available[0]?.id ?? current;
    });
    if (data.gym) setGymSettings(data.gym);
  }, [onboardingComplete, principal.role]);

  const loadPlatform = useCallback(async () => {
    setPlatform(await apiRequest<PlatformData>("/api/platform"));
  }, []);

  const loadGymSubscriptionRequest = useCallback(async () => {
    const result = await apiRequest<{ request: GymSubscriptionRequest }>("/api/gym/subscription-requests");
    setGymSubscriptionRequest(result.request);
  }, []);

  const loadPlatformSubscriptionRequests = useCallback(async () => {
    const loadVersion = ++platformSubscriptionRequestLoadVersion.current;
    const result = await apiRequest<{
      requests: PlatformSubscriptionRequest[];
      pendingCount: number;
    }>("/api/platform/subscription-requests");
    if (loadVersion === platformSubscriptionRequestLoadVersion.current) {
      setPlatformSubscriptionRequests(result.requests);
      setPlatformSubscriptionRequestPendingCount(result.pendingCount);
      setPlatformSubscriptionRequestError("");
    }
  }, []);

  const loadAttendanceRecords = useCallback(async (range = memberAttendanceRange.current) => {
    const requestVersion = ++recordsRequestVersion.current;
    const query = `from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`;
    const data = await apiRequest<{ records: Row[] }>(`/api/records/attendance?${query}`);
    if (requestVersion === recordsRequestVersion.current) setRecords(data.records);
  }, []);

  const loadDropdownOptions = useCallback((resource: "members" | "trainers" | "fees") => {
    const cached = dropdownOptionsCache.current.get(resource);
    if (cached?.pending) return cached.pending;
    if (cached?.records && cached.expiresAt > Date.now()) {
      return Promise.resolve(cached.records);
    }

    const pending = apiRequest<{ records: Row[] }>(`/api/records/${resource}`)
      .then(({ records: loadedRecords }) => {
        if (dropdownOptionsCache.current.get(resource)?.pending === pending) {
          dropdownOptionsCache.current.set(resource, {
            records: loadedRecords,
            expiresAt: Date.now() + 30_000,
          });
        }
        return loadedRecords;
      })
      .catch((requestError: unknown) => {
        if (dropdownOptionsCache.current.get(resource)?.pending === pending) {
          dropdownOptionsCache.current.delete(resource);
        }
        throw requestError;
      });
    dropdownOptionsCache.current.set(resource, { expiresAt: 0, pending });
    return pending;
  }, []);

  function invalidateDropdownOptions(resource: string) {
    if (resource === "members" || resource === "fees") {
      dropdownOptionsCache.current.delete("members");
    }
    if (resource === "fees") dropdownOptionsCache.current.delete("fees");
    if (resource === "trainers" || resource === "trainer-management") {
      dropdownOptionsCache.current.delete("trainers");
    }
  }

  async function viewMemberProfile(userId: string) {
    setError("");
    try {
      setMemberProfileView(
        await apiRequest<MemberProfileResponse>(`/api/member-profile/${encodeURIComponent(userId)}`),
      );
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load this member profile.");
    }
  }

  const loadRecords = useCallback(async (module: Module) => {
    const resource = moduleForResource(module);
    if (!resource) return;
    const requestVersion = ++recordsRequestVersion.current;
    const needsMembers =
      ["ADMIN", "TRAINER"].includes(principal.role) &&
      ["training", "diets", "attendance", "payments"].includes(module);
    const needsTrainers =
      principal.role === "ADMIN" && ["training", "diets", "attendance"].includes(module);
    const needsFees =
      (principal.role === "ADMIN" && ["members", "payments"].includes(module)) ||
      (principal.role === "TRAINER" && module === "members");

    const recordsPromise = principal.role === "ADMIN" && module === "attendance"
      ? loadAttendanceRecords().then(() => null)
      : apiRequest<{ records: Row[] }>(`/api/records/${resource}`).then((result) => {
          if (requestVersion === recordsRequestVersion.current) setRecords(result.records);
          return result.records;
        });
    const membersPromise = needsMembers
      ? loadDropdownOptions("members").then((loaded) => {
          setMemberOptions(loaded);
          return loaded;
        })
      : Promise.resolve(null);
    const trainersPromise = needsTrainers
      ? loadDropdownOptions("trainers").then((loaded) => {
          setTrainerOptions(loaded.filter((trainer) => trainer.status === "ACTIVE"));
          return loaded;
        })
      : Promise.resolve(null);
    const feesPromise = needsFees
      ? loadDropdownOptions("fees").then((loaded) => {
          setFeeOptions(loaded);
          return loaded;
        })
      : Promise.resolve(null);

    await Promise.all([recordsPromise, membersPromise, trainersPromise, feesPromise]);
    if (!needsTrainers && module !== "training" && module !== "diets" && module !== "attendance") {
      setTrainerOptions([]);
    }
  }, [loadAttendanceRecords, loadDropdownOptions, principal.role]);

  async function applyMemberAttendanceRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (memberAttendanceFromDate > memberAttendanceToDate) {
      setError("Start date must be on or before end date.");
      return;
    }

    const previousRange = memberAttendanceRange.current;
    const nextRange = { from: memberAttendanceFromDate, to: memberAttendanceToDate };
    memberAttendanceRange.current = nextRange;
    setError("");
    setMemberAttendanceRangeLoading(true);
    try {
      await loadAttendanceRecords(nextRange);
    } catch (requestError) {
      memberAttendanceRange.current = previousRange;
      setMemberAttendanceFromDate(previousRange.from);
      setMemberAttendanceToDate(previousRange.to);
      setError(requestError instanceof Error ? requestError.message : "Unable to load attendance for this range.");
    } finally {
      setMemberAttendanceRangeLoading(false);
    }
  }

  async function refreshMemberAttendance() {
    setMemberAttendanceFromDate(memberAttendanceRange.current.from);
    setMemberAttendanceToDate(memberAttendanceRange.current.to);
    setError("");
    setMemberAttendanceRangeLoading(true);
    try {
      await loadAttendanceRecords();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to refresh attendance.");
    } finally {
      setMemberAttendanceRangeLoading(false);
    }
  }

  const refresh = useCallback(async () => {
    setError("");
    setBusy(true);
    try {
      dropdownOptionsCache.current.clear();
      const refreshTasks: Promise<void>[] = [loadPortal(), loadRecords(active)];
      if (active === "tickets") setTicketRefreshKey((current) => current + 1);
      if (active === "shift-management") setTrainerAssignmentRefreshKey((current) => current + 1);
      if (principal.role === "PLATFORM_ADMIN") refreshTasks.push(loadPlatformSubscriptionRequests());
      if (principal.role === "PLATFORM_ADMIN" && ["platform", "menu-management", "system-settings", "activity"].includes(active)) {
        refreshTasks.push(loadPlatform());
      }
      await Promise.all(refreshTasks);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load this page.");
    } finally {
      setBusy(false);
    }
  }, [active, loadPlatform, loadPlatformSubscriptionRequests, loadPortal, loadRecords, principal.role]);

  useEffect(() => {
    let activeEffect = true;
    async function initialLoad() {
      try {
        if (principal.role === "PLATFORM_ADMIN") await loadPlatform();
      } catch (requestError) {
        if (activeEffect) setError(requestError instanceof Error ? requestError.message : "Unable to load your portal.");
      } finally {
        if (activeEffect) setLoading(false);
      }
    }
    void initialLoad();
    return () => { activeEffect = false; };
  }, [loadPlatform, principal.role]);

  useEffect(() => {
    if (principal.role !== "ADMIN") return;
    let activeEffect = true;
    async function loadRequest() {
      try {
        await loadGymSubscriptionRequest();
      } catch (requestError) {
        if (activeEffect) {
          setError(requestError instanceof Error ? requestError.message : "Unable to load subscription request status.");
        }
      } finally {
        if (activeEffect) setGymSubscriptionRequestLoading(false);
      }
    }
    void loadRequest();
    return () => { activeEffect = false; };
  }, [loadGymSubscriptionRequest, principal.role]);

  useEffect(() => {
    if (principal.role !== "PLATFORM_ADMIN") return;
    let activeEffect = true;
    let requestPending = false;
    const refreshRequests = async () => {
      if (requestPending || document.visibilityState === "hidden") return;
      requestPending = true;
      try {
        await loadPlatformSubscriptionRequests();
      } catch (requestError) {
        if (activeEffect) {
          setPlatformSubscriptionRequestError(
            requestError instanceof Error ? requestError.message : "Unable to load subscription requests.",
          );
          setError(requestError instanceof Error ? requestError.message : "Unable to load subscription requests.");
        }
      } finally {
        requestPending = false;
      }
    };
    void refreshRequests();
    const interval = window.setInterval(() => void refreshRequests(), 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refreshRequests();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      activeEffect = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [loadPlatformSubscriptionRequests, principal.role]);

  useEffect(() => {
    const storedCursor = window.localStorage.getItem(ticketNotificationStorageKey);
    const parsedCursor = storedCursor ? new Date(storedCursor) : null;
    const cursor =
      parsedCursor && !Number.isNaN(parsedCursor.getTime())
        ? parsedCursor.toISOString()
        : new Date().toISOString();
    ticketNotificationCursor.current = cursor;
    if (cursor !== storedCursor) {
      window.localStorage.setItem(ticketNotificationStorageKey, cursor);
    }

    let activeEffect = true;
    let requestPending = false;
    const refreshNotificationCount = async () => {
      if (requestPending || document.visibilityState === "hidden") return;
      requestPending = true;
      try {
        const since = ticketNotificationCursor.current ?? cursor;
        const result = await apiRequest<{ count: number }>(
          `/api/tickets/notifications?since=${encodeURIComponent(since)}`,
        );
        if (activeEffect && since === ticketNotificationCursor.current) {
          setTicketNotificationCount(result.count);
        }
      } catch (requestError) {
        if (activeEffect) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load ticket notifications.",
          );
        }
      } finally {
        requestPending = false;
      }
    };

    void refreshNotificationCount();
    const interval = window.setInterval(() => void refreshNotificationCount(), 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refreshNotificationCount();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      activeEffect = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [ticketNotificationStorageKey]);

  const activeFees = useMemo(() => feeOptions.filter((fee) => fee.active), [feeOptions]);
  const visibleNavigation = navigation[principal.role].filter(
    (item) => !portal?.disabledMenus.includes(`${principal.role}:${item.id}`),
  );
  const nav = principal.role === "USER" && !onboardingComplete
    ? visibleNavigation.filter((item) => item.id === "profile")
    : visibleNavigation;
  const configuredNavigationGroups = roleNavigationGroups[principal.role];
  const sidebarNavGroups = configuredNavigationGroups
    ? configuredNavigationGroups
      .map((group) => ({
        id: group.id,
        label: group.label,
        items: nav.filter((item) => group.moduleIds.includes(item.id)),
      }))
      .filter((group) => group.items.length > 0)
    : [{ id: "all-navigation", label: "", items: nav }];

  function navigate(module: Module) {
    if (
      principal.role !== "PLATFORM_ADMIN" &&
      portal?.disabledMenus.includes(`${principal.role}:${module}`)
    ) return;
    if (["ADMIN", "TRAINER"].includes(principal.role) && !adminOnboardingComplete) return;
    if (principal.role === "USER" && !onboardingComplete && module !== "profile") return;
    if (module === "tickets") markTicketNotificationsSeen();
    if (module !== active) {
      dropdownOptionsCache.current.clear();
      void loadPortal().catch((requestError: unknown) => {
        setError(requestError instanceof Error ? requestError.message : "Unable to refresh your portal.");
      });
    }
    setActive(module);
    setNotice("");
    setError("");
    setDraft(
      module === "payments"
        ? { billingMonth: portal?.metrics.billingMonth ?? attendanceDateForTimeZone(timeZone).slice(0, 7), paymentType: "FULL" }
        : {},
    );
    setEditing(null);
    if (moduleForResource(module) && !(principal.role === "USER" && module === "attendance")) {
      void loadRecords(module).catch((requestError: unknown) => {
        setError(requestError instanceof Error ? requestError.message : "Unable to load records.");
      });
    } else if (principal.role === "PLATFORM_ADMIN" && ["platform", "menu-management", "system-settings", "activity"].includes(module)) {
      void loadPlatform().catch((requestError: unknown) => {
        setError(requestError instanceof Error ? requestError.message : "Unable to load platform data.");
      });
    } else if (module === "gym-settings" && principal.role === "ADMIN") {
      void apiRequest<{ gym: GymInfo }>("/api/gym")
        .then((response) => setGymSettings(response.gym))
        .catch((requestError: unknown) => {
          setError(requestError instanceof Error ? requestError.message : "Unable to load gym settings.");
        });
    }
  }

  function setField(name: string, value: string) {
    setDraft((current) => ({ ...current, [name]: value }));
  }

  async function saveRecord(event: FormEvent<HTMLFormElement>): Promise<boolean> {
    event.preventDefault();
    const resource = moduleForResource(active);
    if (!resource || saveRecordInProgress.current) return false;
    if (
      ((active === "members" && (!editing || principal.role === "ADMIN")) || active === "trainer-management") &&
      !draft.phone?.trim()
    ) {
      setError("Contact number is required.");
      return false;
    }
    saveRecordInProgress.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    let saveSucceeded = false;
    try {
      const payload = buildRecordPayload(active, draft, principal.role, editing, timeZone);
      const response = await apiRequest<{ record: Row; emailSent?: boolean }>(
        editing ? `/api/records/${resource}/${editing.id}` : `/api/records/${resource}`,
        editing ? "PATCH" : "POST",
        payload,
      );
      saveSucceeded = true;
      if (active === "payments" && !editing && response.record?.id) {
        recordsRequestVersion.current += 1;
        setRecords((current) => {
          const updated = [
            response.record,
            ...current.filter((record) => record.id !== response.record.id),
          ];
          updated.sort((left, right) =>
            (right.billingMonth ?? "").localeCompare(left.billingMonth ?? "") ||
            (right.recordedAt ?? "").localeCompare(left.recordedAt ?? ""),
          );
          return updated.slice(0, 500);
        });
      }
      invalidateDropdownOptions(resource);
      setNotice(editing ? "Changes saved." : "Record added.");
      setEditing(null);
      setDraft({});
      await Promise.all([loadRecords(active), loadPortal()]);
      if (!editing && ["members", "trainer-management"].includes(active) && response.record?.id) {
        if (response.emailSent === false) {
          setNotice("");
          const accountType = active === "members" ? "member" : "Trainer";
          setError(`${accountType} account created, but Resend could not deliver the login email. The account holder has not received their credentials.`);
        } else {
          setNotice(active === "members" ? "Member account created and login email sent." : "Trainer account created and login email sent.");
        }
      }
      return true;
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not save this record.");
      return saveSucceeded;
    } finally {
      saveRecordInProgress.current = false;
      setBusy(false);
    }
  }

  async function updateRecord(resource: string, id: string, payload: unknown) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/records/${resource}/${id}`, "PATCH", payload);
      invalidateDropdownOptions(resource);
      setNotice("Changes saved.");
      setEditing(null);
      await Promise.all([loadRecords(active), loadPortal()]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update this record.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteRecord(resource: string, id: string) {
    if (!window.confirm("Delete this record? This cannot be undone.")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/records/${resource}/${id}`, "DELETE");
      invalidateDropdownOptions(resource);
      setNotice("Record deleted.");
      await Promise.all([loadRecords(active), loadPortal()]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not delete this record.");
    } finally {
      setBusy(false);
    }
  }

  async function requestPlatformSubscription() {
    if (
      principal.role !== "ADMIN" ||
      portal?.subscription ||
      gymSubscriptionRequest ||
      gymSubscriptionRequestLoading ||
      gymSubscriptionRequestSubmitting
    ) return;

    setGymSubscriptionRequestSubmitting(true);
    setError("");
    try {
      const result = await apiRequest<{ request: NonNullable<GymSubscriptionRequest> }>(
        "/api/gym/subscription-requests",
        "POST",
      );
      setGymSubscriptionRequest(result.request);
      setSubscriptionRequestConfirmationOpen(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to submit the subscription request.");
      if (requestError instanceof ApiRequestError && requestError.status === 409) {
        try {
          await loadGymSubscriptionRequest();
        } catch (refreshError) {
          setError(refreshError instanceof Error ? refreshError.message : "Unable to refresh subscription request status.");
        }
      }
    } finally {
      setGymSubscriptionRequestSubmitting(false);
    }
  }

  async function openPlatformSubscriptionRequests() {
    setPlatformSubscriptionRequestsOpen(true);
    setPlatformSubscriptionRequestsLoading(true);
    setPlatformSubscriptionRequestError("");
    setError("");
    try {
      platformSubscriptionRequestLoadVersion.current += 1;
      await apiRequest("/api/platform/subscription-requests", "PATCH", { action: "mark-viewed" });
      await loadPlatformSubscriptionRequests();
    } catch (requestError) {
      setPlatformSubscriptionRequestError(
        requestError instanceof Error ? requestError.message : "Unable to load subscription requests.",
      );
      setError(requestError instanceof Error ? requestError.message : "Unable to load subscription requests.");
    } finally {
      setPlatformSubscriptionRequestsLoading(false);
    }
  }

  async function handlePlatformSubscriptionRequest(requestId: string) {
    setHandlingSubscriptionRequestId(requestId);
    setPlatformSubscriptionRequestError("");
    setError("");
    try {
      platformSubscriptionRequestLoadVersion.current += 1;
      await apiRequest("/api/platform/subscription-requests", "PATCH", { action: "handle", requestId });
      await loadPlatformSubscriptionRequests();
      setPlatformSubscriptionRequestError("");
      setNotice("Subscription request marked as handled.");
    } catch (requestError) {
      setPlatformSubscriptionRequestError(
        requestError instanceof Error ? requestError.message : "Unable to handle the subscription request.",
      );
      setError(requestError instanceof Error ? requestError.message : "Unable to handle the subscription request.");
    } finally {
      setHandlingSubscriptionRequestId(null);
    }
  }

  async function signOut() {
    try {
      await apiRequest("/api/auth/logout", "POST", {});
      router.replace("/login");
      router.refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to sign out.");
    }
  }

  const title = titles[active];
  const displayName = portal?.user.name ?? principal.name;
  const gymLogoUrl = portal?.gym?.logoUrl;
  const gymId = portal?.gym?.id;
  const profilePhotoUrl =
    memberProfile?.profile.profilePhotoUrl ?? adminProfile?.profile.profilePhotoUrl ?? null;
  const displayedProfilePhotoUrl = profilePhotoPreviewUrl ?? profilePhotoUrl;
  if (loading) {
    return (
      <PortalLoadingScreen
        title="Preparing your portal"
        detail="Loading your gym management tools..."
      />
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand sidebar-brand" href={principal.role === "PLATFORM_ADMIN" ? "/platform-admin" : "/dashboard"}>
          <span className="brand-mark">C</span>
          <span>clieto<span className="brand-accent">fit</span></span>
        </a>
        <div className="workspace-label">{principal.role === "PLATFORM_ADMIN" ? "PLATFORM MANAGEMENT CONSOLE" : "WORKSPACE"}</div>
        <div className="workspace-switcher">
          {principal.role === "ADMIN" && (logoPreviewUrl || portal?.gym?.logoUrl) ? (
            <Image
              className="workspace-avatar"
              src={logoPreviewUrl ?? apiUrl(`/api/branding/${gymId ?? ""}?v=${encodeURIComponent(gymLogoUrl ?? "")}`)}
              alt=""
              width={34}
              height={34}
              unoptimized
            />
          ) : (
            <span className="workspace-avatar">{(portal?.gym?.name ?? "C").slice(0, 1).toUpperCase()}</span>
          )}
          <span className="workspace-copy">
            <strong>{principal.role === "PLATFORM_ADMIN" ? "Platform" : portal?.gym?.name ?? principal.gymName ?? "Your gym"}</strong>
            <small>{roleLabels[principal.role]}</small>
          </span>
          <span className="switcher-caret">⌄</span>
        </div>
        <nav className="side-nav" aria-label="Main navigation">
          {sidebarNavGroups.map((group) => {
            const expanded = !group.label || expandedNavigationGroups.has(group.id);
            const contentId = `sidebar-navigation-${group.id}`;
            return (
              <div className="nav-group" key={group.id}>
                {group.label && (
                  <button
                    className="nav-group-toggle"
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={contentId}
                    onClick={() => setExpandedNavigationGroups((current) => {
                      const next = new Set(current);
                      if (next.has(group.id)) next.delete(group.id);
                      else next.add(group.id);
                      return next;
                    })}
                  >
                    <span className="nav-group-label">{group.label}</span>
                    <span className="nav-group-chevron" aria-hidden="true">{expanded ? "⌄" : "›"}</span>
                  </button>
                )}
                <div
                  className="nav-group-items"
                  id={group.label ? contentId : undefined}
                  hidden={!expanded}
                >
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      className={`nav-item${active === item.id ? " nav-item-active" : ""}`}
                      onClick={() => navigate(item.id)}
                      aria-current={active === item.id ? "page" : undefined}
                    >
                      <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                      <span>{item.label}</span>
                      {item.id === "tickets" && ticketNotificationCount > 0 && (
                        <span
                          className="nav-notification-count"
                          aria-label={`${ticketNotificationCount} unread ticket ${ticketNotificationCount === 1 ? "update" : "updates"}`}
                          aria-live="polite"
                          aria-atomic="true"
                        >
                          {ticketNotificationCount > 99 ? "99+" : ticketNotificationCount}
                        </span>
                      )}
                      {item.id === "payments" && principal.role === "USER" && portal?.metrics.paymentStatus !== "PAID" && (
                        <span className="nav-indicator" aria-label="Payment reminder" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <div className="tip-icon">✳</div>
            <strong>Small steps add up.</strong>
            <p>Consistency is the strongest plan.</p>
          </div>
          <button className="user-chip" onClick={() => principal.role === "USER" ? navigate("profile") : undefined}>
            {displayedProfilePhotoUrl ? (
              <Image
                className="avatar"
                src={displayedProfilePhotoUrl.startsWith("blob:")
                  ? displayedProfilePhotoUrl
                  : apiUrl(displayedProfilePhotoUrl)}
                alt=""
                width={32}
                height={32}
                unoptimized
              />
            ) : (
              <span className="avatar">{initials(displayName)}</span>
            )}
            <span className="user-chip-text"><strong>{displayName}</strong><small>{principal.email}</small></span>
            <span className="user-menu-dot" aria-hidden="true">···</span>
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>{principal.role === "PLATFORM_ADMIN" ? "Platform" : portal?.gym?.name ?? "Workspace"}</span><b>/</b><strong>{title}</strong></div>
          <div className="topbar-actions">
            <span className="today-label">{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone }).format(new Date())}</span>
            {(principal.role === "ADMIN" || principal.role === "USER") && (
              <button
                className="subscription-header-reminder"
                type="button"
                aria-label={`${principal.role === "ADMIN" ? "Platform" : "Gym"} subscription: ${portal?.subscription ? `${humanize(portal.subscription.status)}. ${subscriptionRemainingLabel(portal.subscription.expiresAt, subscriptionNow)}. Expires ${formatDate(portal.subscription.expiresAt, timeZone)}.` : "No subscription details available."}`}
                title={`${principal.role === "ADMIN" ? "Platform" : "Gym"} subscription`}
                onClick={() => navigate(principal.role === "ADMIN" ? "gym-platform-plan" : "my-subscription")}
              >
                <span className="subscription-header-icon" aria-hidden="true">◷</span>
                <span className="subscription-header-copy">
                  <strong>{portal?.subscription ? humanize(portal.subscription.status) : "No subscription"}</strong>
                  <small>{portal?.subscription
                    ? subscriptionRemainingLabel(portal.subscription.expiresAt, subscriptionNow)
                    : "Review details"}</small>
                </span>
              </button>
            )}
            <ThemeToggle />
            {principal.role === "PLATFORM_ADMIN" && (
              <button
                className="icon-button notification-bell-button"
                type="button"
                aria-label={
                  platformSubscriptionRequestPendingCount > 0
                    ? `${platformSubscriptionRequestPendingCount} pending subscription requests`
                    : "Subscription requests"
                }
                title="Subscription requests"
                onClick={() => void openPlatformSubscriptionRequests()}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
                </svg>
                {platformSubscriptionRequestPendingCount > 0 && (
                  <span className="notification-badge" aria-hidden="true">
                    {platformSubscriptionRequestPendingCount > 99 ? "99+" : platformSubscriptionRequestPendingCount}
                  </span>
                )}
              </button>
            )}
            <button className="icon-button" aria-label="Refresh data" onClick={() => void refresh()}>↻</button>
            <button className="button button-quiet button-signout" onClick={() => void signOut()}>Sign out</button>
          </div>
        </header>

        <div className="mobile-nav-wrap">
          <nav className="mobile-nav" aria-label="Mobile navigation">
            {nav.map((item) => (
              <button
                key={item.id}
                className={`mobile-nav-item${active === item.id ? " mobile-nav-active" : ""}`}
                onClick={() => navigate(item.id)}
              >
                <span aria-hidden="true">{item.icon}</span>{item.label}
                {item.id === "tickets" && ticketNotificationCount > 0 && (
                  <span
                    className="nav-notification-count"
                    aria-label={`${ticketNotificationCount} unread ticket ${ticketNotificationCount === 1 ? "update" : "updates"}`}
                    aria-live="polite"
                    aria-atomic="true"
                  >
                    {ticketNotificationCount > 99 ? "99+" : ticketNotificationCount}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <section className="page-content">
          <div className="page-heading">
            <div>
              <span className="eyebrow">{principal.role === "PLATFORM_ADMIN" ? "PLATFORM CONTROL" : principal.role === "ADMIN" ? "GYM OPERATIONS" : principal.role === "TRAINER" ? "TRAINER SPACE" : "MEMBER SPACE"}</span>
              <h1>{active === "overview" ? principal.role === "PLATFORM_ADMIN" ? "Platform Overview" : `Good ${greeting(timeZone)}, ${firstName(displayName)}.` : title}</h1>
              <p>{pageDescription(active, principal.role, portal?.gym?.name)}</p>
            </div>
            {active === "overview" &&
              (principal.role === "ADMIN" ||
                principal.role === "TRAINER" ||
                (principal.role === "USER" && onboardingComplete)) && (
              <div className="page-heading-actions">
                {(principal.role === "ADMIN" || principal.role === "TRAINER") && (
                  <button className="button button-primary" onClick={() => navigate("members")}>＋ Add a member</button>
                )}
                {((principal.role === "USER" && onboardingComplete) ||
                  (principal.role === "TRAINER" && adminOnboardingComplete)) && (
                  <button
                    className="attendance-home-scanner-icon"
                    type="button"
                    aria-label="Scan attendance QR code to check in"
                    title="Scan attendance QR code to check in"
                    onClick={() => setAttendanceScannerOpen(true)}
                  >
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
                      <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9h2v2H8zM14 9h2v2h-2zM8 14h2v2H8zM14 14h2v2h-2z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M18 13v3M13 18h3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                    </svg>
                  </button>
                )}
              </div>
            )}
          </div>

          {attendanceScannerOpen && (principal.role === "USER" || principal.role === "TRAINER") && (
            <AttendanceQrScanner
              onScan={(token) => {
                setAttendanceScannerOpen(false);
                router.push(`/attendance/scan?autoCheckIn=1#${encodeURIComponent(token)}`);
              }}
              onClose={() => setAttendanceScannerOpen(false)}
            />
          )}
          {error && <div className="alert alert-error" role="alert"><span>!</span>{error}<button onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}
          {notice && <div className="alert alert-success" role="status"><span>✓</span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss message">×</button></div>}

          {active === "overview" && (
            <Overview
              principal={principal}
              portal={portal}
              now={subscriptionNow}
              onNavigate={navigate}
              gymSubscriptionRequest={gymSubscriptionRequest}
              gymSubscriptionRequestLoading={gymSubscriptionRequestLoading}
              gymSubscriptionRequestSubmitting={gymSubscriptionRequestSubmitting}
              onRequestSubscription={() => void requestPlatformSubscription()}
            />
          )}
          {principal.role === "ADMIN" && active === "attendance" && (
            <div className="attendance-view-switch" role="group" aria-label="Attendance type">
              <span className="card-kicker">ATTENDANCE FOR</span>
              <button
                type="button"
                className={`button ${adminAttendanceView === "members" ? "button-primary" : "button-outline"}`}
                aria-pressed={adminAttendanceView === "members"}
                onClick={() => setAdminAttendanceView("members")}
              >
                Member attendance
              </button>
              <button
                type="button"
                className={`button ${adminAttendanceView === "trainers" ? "button-primary" : "button-outline"}`}
                aria-pressed={adminAttendanceView === "trainers"}
                onClick={() => setAdminAttendanceView("trainers")}
              >
                Trainer attendance
              </button>
            </div>
          )}
          {principal.role === "ADMIN" && active === "attendance" && adminAttendanceView === "members" && (
            <AdminMemberAttendancePanel
              members={memberOptions}
              onRefresh={refreshMemberAttendance}
            />
          )}
          {principal.role === "ADMIN" && active === "attendance-qr" && (
            <AttendanceQrManagement gymName={portal?.gym?.name ?? principal.gymName ?? "Your gym"} logoUrl={portal?.gym?.logoUrl ?? null} />
          )}
          {principal.role === "USER" && active === "attendance" && (
            <MemberAttendancePanel principal={principal} />
          )}
          {principal.role === "USER" && active === "training" && (
            <MemberShiftSchedulePanel timeZone={timeZone} onError={setError} />
          )}
          {moduleForResource(active) &&
            !(principal.role === "USER" && active === "attendance") && (
            principal.role === "ADMIN" && active === "attendance" && adminAttendanceView === "trainers" ? (
              <AdminTrainerAttendancePanel principal={principal} trainers={trainerOptions} />
            ) : (
              <ResourcePanel
                module={active}
                role={principal.role}
                timeZone={timeZone}
                records={records}
                members={memberOptions}
                trainers={trainerOptions}
                fees={activeFees}
                attendanceRange={
                  principal.role === "ADMIN" && active === "attendance"
                    ? {
                        fromDate: memberAttendanceFromDate,
                        toDate: memberAttendanceToDate,
                        maxDate: memberAttendanceToday,
                        loading: memberAttendanceRangeLoading,
                        onFromDateChange: setMemberAttendanceFromDate,
                        onToDateChange: setMemberAttendanceToDate,
                        onSubmit: (event) => void applyMemberAttendanceRange(event),
                        onRefresh: () => void refreshMemberAttendance(),
                      }
                    : undefined
                }
                draft={draft}
                editing={editing}
                busy={busy}
                onField={setField}
                onSubmit={saveRecord}
                onEdit={(row) => {
                  setEditing(row);
                  setDraft(editDraft(active, row, timeZone));
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                onCancelEdit={() => { setEditing(null); setDraft({}); }}
                onUpdate={updateRecord}
                onDelete={deleteRecord}
                onViewMemberProfile={(row) => void viewMemberProfile(row.id)}
                onDownloadReceipt={(row) => {
                  void downloadPaymentReceipt(row, portal?.gym ?? null).catch((receiptError: unknown) => {
                    setError(receiptError instanceof Error ? receiptError.message : "Unable to generate the payment receipt.");
                  });
                }}
                onExportError={setError}
              />
            )
          )}
          {principal.role === "TRAINER" && active === "trainer-attendance" && (
            <TrainerAttendancePanel
              principal={principal}
              onScanQr={() => setAttendanceScannerOpen(true)}
            />
          )}
          {active === "shift-management" &&
            (principal.role === "ADMIN" || principal.role === "TRAINER") && (
              <TrainerAssignmentPanel
                role={principal.role}
                timeZone={timeZone}
                refreshKey={trainerAssignmentRefreshKey}
                onNotice={setNotice}
                onError={setError}
              />
            )}
          {active === "member-shift-management" &&
            (principal.role === "ADMIN" || principal.role === "TRAINER") && (
              <MemberShiftManagementPanel
                timeZone={timeZone}
                onNotice={setNotice}
                onError={setError}
              />
            )}
          {active === "gym-settings" && principal.role === "ADMIN" && (
            <GymSettings
              gym={gymSettings}
              previewLogoUrl={logoPreviewUrl}
              onLogoPreviewChange={setLogoPreviewUrl}
              onSave={async (payload) => {
                try {
                  const result = await apiRequest<{ gym: GymInfo }>("/api/gym", "PATCH", payload);
                  setGymSettings(result.gym);
                  await loadPortal();
                  setNotice("Gym settings updated.");
                } catch (requestError) {
                  setError(requestError instanceof Error ? requestError.message : "Unable to save settings.");
                }
              }}
              onUpload={async (file) => {
                const formData = new FormData();
                formData.set("logo", file);
                const response = await fetch(apiUrl("/api/branding"), {
                  method: "PUT",
                  credentials: "include",
                  body: formData,
                  cache: "no-store",
                });
                const result = await readApiJson<{ logoUrl?: string; warning?: string; error?: string }>(response);
                if (!response.ok) throw new Error(result.error ?? "Logo upload failed.");
                await loadPortal();
                setNotice(result.warning ?? "Gym logo updated.");
              }}
              onRemoveLogo={async () => {
                try {
                  const result = await apiRequest<{ warning?: string }>("/api/branding", "DELETE", {});
                  await loadPortal();
                  setNotice(result.warning ?? "Gym logo removed.");
                } catch (requestError) {
                  setError(requestError instanceof Error ? requestError.message : "Unable to remove the logo.");
                }
              }}
            />
          )}
          {principal.role === "PLATFORM_ADMIN" && active === "platform" && platform && (
            <PlatformPanel data={platform} onReload={loadPlatform} onNotice={setNotice} onError={setError} />
          )}
          {principal.role === "PLATFORM_ADMIN" && active === "menu-management" && platform && (
            <MenuManagementPanel data={platform} onReload={loadPlatform} onNotice={setNotice} onError={setError} />
          )}
          {principal.role === "PLATFORM_ADMIN" && active === "system-settings" && platform && (
            <SystemSettings data={platform} onReload={loadPlatform} onNotice={setNotice} onError={setError} />
          )}
          {principal.role === "PLATFORM_ADMIN" && active === "activity" && platform && (
            <ActivityPanel audits={platform.audits} />
          )}
          {principal.role === "ADMIN" && active === "expenditure-management" && (
            <ExpenditurePanel onNotice={setNotice} onError={setError} />
          )}
          {principal.role === "ADMIN" && active === "monthly-revenue" && (
            <MonthlyRevenuePanel onError={setError} />
          )}
          {principal.role === "USER" && active === "smart-explorer" && (
            <SmartMuscleExplorer
              timeZone={timeZone}
              memberContext={memberProfile ? {
                fitnessGoals: memberProfile.profile.fitnessGoals,
                fitnessExperienceLevel: memberProfile.profile.fitnessExperienceLevel,
                physicalLimitations: memberProfile.profile.physicalLimitations,
              } : null}
            />
          )}
          {active === "tickets" && (
            <TicketPanel
              role={principal.role}
              timeZone={timeZone}
              phone={portal?.user.phone ?? principal.phone ?? null}
              refreshKey={ticketRefreshKey}
              onActivity={markTicketNotificationsSeen}
            />
          )}
          {[
            "platform-subscriptions",
            "membership-plans",
            "client-subscriptions",
            "gym-platform-plan",
            "available-memberships",
            "my-subscription",
          ].includes(active) && (
            <SubscriptionPanel module={active} role={principal.role} timeZone={timeZone} onNotice={setNotice} onError={setError} />
          )}
          {principal.role === "USER" && active === "profile" && memberProfile && (
            <ProfilePanel
              principal={portal?.user ?? principal}
              initialProfile={memberProfile}
              photoPreviewUrl={profilePhotoPreviewUrl}
              onPhotoPreviewChange={setProfilePhotoPreviewUrl}
              onboardingStep={memberProfile.onboardingStep}
              onboardingComplete={memberProfile.onboardingComplete}
              onProfileSaved={(updated) => {
                setMemberProfile(updated);
                setOnboardingComplete(updated.onboardingComplete);
                if (updated.onboardingComplete) setActive("overview");
              }}
              onNotice={setNotice}
              onError={setError}
              onUpdated={loadPortal}
            />
          )}
          {["ADMIN", "TRAINER"].includes(principal.role) && active === "admin-profile" && adminProfile && (
            <GymAdminProfilePage
              profile={adminProfile}
              gymCode={portal?.gym?.code ?? ""}
              photoPreviewUrl={profilePhotoPreviewUrl}
              onPhotoPreviewChange={setProfilePhotoPreviewUrl}
              onSaved={setAdminProfile}
            />
          )}
        </section>
        <footer className="page-footer"><span>Clieto Fit</span><span>Move well. Feel good. Keep going.</span></footer>
        {subscriptionRequestConfirmationOpen && (
          <SubscriptionRequestConfirmationDialog onClose={() => setSubscriptionRequestConfirmationOpen(false)} />
        )}
        {principal.role === "PLATFORM_ADMIN" && platformSubscriptionRequestsOpen && (
          <PlatformSubscriptionRequestsDialog
            requests={platformSubscriptionRequests}
            loading={platformSubscriptionRequestsLoading}
            error={platformSubscriptionRequestError}
            handlingRequestId={handlingSubscriptionRequestId}
            onHandle={(requestId) => void handlePlatformSubscriptionRequest(requestId)}
            onClose={() => setPlatformSubscriptionRequestsOpen(false)}
          />
        )}
        {memberProfileView && (
          <MemberProfileDialog
            profile={memberProfileView}
            onClose={() => setMemberProfileView(null)}
          />
        )}
        {["ADMIN", "TRAINER"].includes(principal.role) && !adminOnboardingComplete && initialAdminProfile && (
          <StaffOnboardingDialog
            initialProfile={initialAdminProfile}
            gymCode={portal?.gym?.code ?? ""}
            role={principal.role === "TRAINER" ? "TRAINER" : "ADMIN"}
            photoPreviewUrl={profilePhotoPreviewUrl}
            onPhotoPreviewChange={setProfilePhotoPreviewUrl}
            onPhotoUpdated={setAdminProfile}
            onComplete={(savedProfile) => {
              setAdminProfile(savedProfile);
              setAdminOnboardingComplete(true);
              setNotice("Your profile is complete.");
              void loadPortal();
            }}
          />
        )}
      </main>
    </div>
  );
}

function GymAdminProfilePage({
  profile: initialProfile,
  gymCode,
  photoPreviewUrl,
  onPhotoPreviewChange,
  onSaved,
}: {
  profile: GymAdminProfileResponse;
  gymCode: string;
  photoPreviewUrl: string | null;
  onPhotoPreviewChange: (url: string | null) => void;
  onSaved: (profile: GymAdminProfileResponse) => void;
}) {
  const [profile, setProfile] = useState(initialProfile);
  const [mobileNumber, setMobileNumber] = useState(initialProfile.mobileNumber ?? "");
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");

  function updateField<K extends keyof MemberProfile>(key: K, value: MemberProfile[K]) {
    setProfile((current) => ({
      ...current,
      profile: { ...current.profile, [key]: value },
    }));
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = await apiRequest<GymAdminProfileResponse>("/api/admin-profile", "PATCH", {
        firstName: profile.profile.firstName,
        lastName: profile.profile.lastName,
        dateOfBirth: profile.profile.dateOfBirth,
        gender: profile.profile.gender,
        mobileNumber,
        bloodGroup: profile.profile.bloodGroup,
        occupation: profile.profile.occupation,
        preferredLanguage: profile.profile.preferredLanguage,
        addressLine1: profile.profile.addressLine1,
        addressLine2: profile.profile.addressLine2,
        city: profile.profile.city,
        state: profile.profile.state,
        pinCode: profile.profile.pinCode,
        country: profile.profile.country,
      });
      setProfile(saved);
      setMobileNumber(saved.mobileNumber ?? "");
      onSaved(saved);
      setMessage("Profile changes saved.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to save your profile.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadPhoto(event: FormEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    setError("");
    setMessage("");
    const previewUrl = URL.createObjectURL(file);
    onPhotoPreviewChange(previewUrl);
    try {
      const form = new FormData();
      form.append("photo", file);
      const response = await fetch(apiUrl("/api/member-profile/photo"), {
        method: "PUT",
        credentials: "include",
        body: form,
      });
      const result = await readApiJson<{ error?: string; profilePhotoUrl?: string; warning?: string }>(response);
      if (!response.ok) throw new Error(result.error ?? "Unable to upload your profile photo.");
      const updated = {
        ...profile,
        profile: {
          ...profile.profile,
          profilePhotoUrl: result.profilePhotoUrl ?? profile.profile.profilePhotoUrl,
        },
      };
      setProfile(updated);
      onSaved(updated);
      setMessage(result.warning ?? "Profile photo updated.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to upload your profile photo.");
    } finally {
      onPhotoPreviewChange(null);
      URL.revokeObjectURL(previewUrl);
      setPhotoBusy(false);
      input.value = "";
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest<{ warning?: string }>("/api/member-profile/photo", "DELETE");
      const updated = {
        ...profile,
        profile: { ...profile.profile, profilePhotoUrl: null },
      };
      setProfile(updated);
      onSaved(updated);
      setMessage(result.warning ?? "Profile photo removed.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to remove your profile photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordBusy(true);
    setPasswordError("");
    setPasswordMessage("");
    try {
      await apiRequest("/api/account", "PATCH", { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setPasswordMessage("Password updated.");
    } catch (requestError) {
      setPasswordError(requestError instanceof Error ? requestError.message : "Unable to update your password.");
    } finally {
      setPasswordBusy(false);
    }
  }

  return (
    <div className="member-profile-layout">
      <form className="member-profile-form" onSubmit={(event) => void saveProfile(event)}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {message && <div className="alert alert-success" role="status">{message}</div>}
        <section className="section-card settings-card profile-section-card">
          <span className="card-kicker">PERSONAL INFORMATION</span>
          <h2>Your profile</h2>
          <div className="profile-fields-grid">
            <label className="field"><span>Gym ID</span><input value={gymCode} readOnly /></label>
            <label className="field"><span>Email address</span><input type="email" value={profile.email} readOnly /></label>
            <label className="field"><span>First name <b aria-label="Required">*</b></span><input required maxLength={100} value={profile.profile.firstName} onChange={(event) => updateField("firstName", event.target.value)} /></label>
            <label className="field"><span>Last name (optional)</span><input maxLength={100} value={profile.profile.lastName ?? ""} onChange={(event) => updateField("lastName", event.target.value || null)} /></label>
            <label className="field"><span>Date of birth (must be 18 or older) <b aria-label="Required">*</b></span><input required type="date" max={latestAdultDateOfBirth(new Date(), DEFAULT_TIME_ZONE)} value={profile.profile.dateOfBirth ?? ""} onChange={(event) => updateField("dateOfBirth", event.target.value || null)} /></label>
            <label className="field"><span>Gender <b aria-label="Required">*</b></span><select required value={profile.profile.gender ?? ""} onChange={(event) => updateField("gender", event.target.value || null)}><option value="">Select gender</option><option value="MALE">Male</option><option value="FEMALE">Female</option></select></label>
            <label className="field"><span>Mobile number <b aria-label="Required">*</b></span><input required type="tel" autoComplete="tel" maxLength={25} value={mobileNumber} onChange={(event) => setMobileNumber(event.target.value)} /></label>
            <label className="field"><span>Blood group <b aria-label="Required">*</b></span><input required maxLength={8} value={profile.profile.bloodGroup ?? ""} onChange={(event) => updateField("bloodGroup", event.target.value || null)} /></label>
            <label className="field"><span>Occupation (optional)</span><input maxLength={100} value={profile.profile.occupation ?? ""} onChange={(event) => updateField("occupation", event.target.value || null)} /></label>
            <label className="field"><span>Preferred language (optional)</span><input maxLength={80} value={profile.profile.preferredLanguage ?? ""} onChange={(event) => updateField("preferredLanguage", event.target.value || null)} /></label>
            <div className="profile-photo-field">
              <span className="field-label">Profile photo (optional)</span>
              <div className="profile-photo-controls">
                {photoPreviewUrl
                  ? <Image src={photoPreviewUrl} alt="Your profile photo" width={76} height={76} unoptimized />
                  : profile.profile.profilePhotoUrl
                    ? <Image src={apiUrl(profile.profile.profilePhotoUrl)} alt="Your profile photo" width={76} height={76} unoptimized />
                    : <div className="profile-photo-placeholder">Photo</div>}
                <label className="button button-outline upload-label">
                  {photoBusy ? "Uploading..." : profile.profile.profilePhotoUrl ? "Change photo" : "Choose photo"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void uploadPhoto(event)} disabled={busy || photoBusy} />
                </label>
                {profile.profile.profilePhotoUrl && <button className="button button-quiet" type="button" onClick={() => void removePhoto()} disabled={busy || photoBusy}>Remove</button>}
              </div>
              <small className="field-hint">PNG, JPEG, or WebP up to 2 MB.</small>
            </div>
          </div>
        </section>
        <section className="section-card settings-card profile-section-card">
          <span className="card-kicker">ADDRESS INFORMATION</span>
          <h2>Where to find you</h2>
          <div className="profile-fields-grid">
            <label className="field"><span>Address line 1 <b aria-label="Required">*</b></span><input required maxLength={200} value={profile.profile.addressLine1 ?? ""} onChange={(event) => updateField("addressLine1", event.target.value || null)} /></label>
            <label className="field"><span>Address line 2 (optional)</span><input maxLength={200} value={profile.profile.addressLine2 ?? ""} onChange={(event) => updateField("addressLine2", event.target.value || null)} /></label>
            <label className="field"><span>City <b aria-label="Required">*</b></span><input required maxLength={100} value={profile.profile.city ?? ""} onChange={(event) => updateField("city", event.target.value || null)} /></label>
            <label className="field"><span>State <b aria-label="Required">*</b></span><input required maxLength={100} value={profile.profile.state ?? ""} onChange={(event) => updateField("state", event.target.value || null)} /></label>
            <label className="field"><span>PIN code <b aria-label="Required">*</b></span><input required maxLength={20} value={profile.profile.pinCode ?? ""} onChange={(event) => updateField("pinCode", event.target.value || null)} /></label>
            <label className="field"><span>Country <b aria-label="Required">*</b></span><input required maxLength={100} value={profile.profile.country ?? ""} onChange={(event) => updateField("country", event.target.value || null)} /></label>
          </div>
        </section>
        <button className="button button-primary profile-save-button" disabled={busy || photoBusy}>
          {busy ? "Saving profile..." : "Save changes"}
        </button>
      </form>
      <section className="section-card settings-card profile-section-card password-section">
        <span className="card-kicker">CHANGE PASSWORD</span>
        <form className="form-stack settings-form" onSubmit={(event) => void changePassword(event)}>
          <label className="field">
            <span>Current password</span>
            <input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
          </label>
          <label className="field">
            <span>New password</span>
            <input type="password" autoComplete="new-password" minLength={12} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
          </label>
          <button className="button button-outline" disabled={passwordBusy}>
            {passwordBusy ? "Updating..." : "Update password"}
          </button>
        </form>
        {passwordError && <p className="inline-feedback alert-error" role="alert">{passwordError}</p>}
        {passwordMessage && <p className="inline-feedback" role="status">{passwordMessage}</p>}
      </section>
    </div>
  );
}

function StaffOnboardingDialog({
  initialProfile,
  gymCode,
  role,
  photoPreviewUrl,
  onPhotoPreviewChange,
  onPhotoUpdated,
  onComplete,
}: {
  initialProfile: GymAdminProfileResponse;
  gymCode: string;
  role: "ADMIN" | "TRAINER";
  photoPreviewUrl: string | null;
  onPhotoPreviewChange: (url: string | null) => void;
  onPhotoUpdated: (profile: GymAdminProfileResponse) => void;
  onComplete: (profile: GymAdminProfileResponse) => void;
}) {
  const dateOfBirthError = "Date of birth must be valid and at least 18 years old.";
  const [profile, setProfile] = useState(initialProfile.profile);
  const [mobileNumber, setMobileNumber] = useState(initialProfile.mobileNumber ?? "");
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [formError, setFormError] = useState(() =>
    initialProfile.profile.dateOfBirth &&
      !isAdultDateOfBirth(initialProfile.profile.dateOfBirth, new Date(), DEFAULT_TIME_ZONE)
      ? dateOfBirthError
      : "",
  );
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function uploadPhoto(event: FormEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    setFormError("");
    const previewUrl = URL.createObjectURL(file);
    onPhotoPreviewChange(previewUrl);
    try {
      const form = new FormData();
      form.append("photo", file);
      const response = await fetch(apiUrl("/api/member-profile/photo"), {
        method: "PUT",
        credentials: "include",
        body: form,
      });
      const result = await readApiJson<{ error?: string; profilePhotoUrl?: string }>(response);
      if (!response.ok) throw new Error(result.error ?? "Unable to upload your profile photo.");
      const updatedProfile = {
        ...profile,
        profilePhotoUrl: result.profilePhotoUrl ?? profile.profilePhotoUrl,
      };
      setProfile(updatedProfile);
      onPhotoUpdated({ ...initialProfile, profile: updatedProfile });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Unable to upload your profile photo.");
    } finally {
      onPhotoPreviewChange(null);
      URL.revokeObjectURL(previewUrl);
      setPhotoBusy(false);
      input.value = "";
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isAdultDateOfBirth(profile.dateOfBirth ?? "", new Date(), DEFAULT_TIME_ZONE)) {
      setFormError(dateOfBirthError);
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      const savedProfile = await apiRequest<GymAdminProfileResponse>("/api/admin-profile", "PATCH", {
        firstName: profile.firstName,
        lastName: profile.lastName,
        dateOfBirth: profile.dateOfBirth,
        gender: profile.gender,
        mobileNumber,
        bloodGroup: profile.bloodGroup,
        occupation: profile.occupation,
        preferredLanguage: profile.preferredLanguage,
        addressLine1: profile.addressLine1,
        addressLine2: profile.addressLine2,
        city: profile.city,
        state: profile.state,
        pinCode: profile.pinCode,
        country: profile.country,
      });
      onComplete(savedProfile);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Unable to save your profile.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="platform-modal-card member-profile-wizard-dialog gym-admin-onboarding-dialog"
      aria-labelledby="staff-onboarding-title"
      onCancel={(event) => event.preventDefault()}
    >
      <header className="platform-modal-heading">
        <div>
          <span className="card-kicker">{role === "TRAINER" ? "TRAINER" : "GYM ADMINISTRATOR"} · ACCOUNT SETUP</span>
          <h2 id="staff-onboarding-title">Complete your profile</h2>
          <p className="muted">Fields marked with * are required before you can access your dashboard.</p>
        </div>
      </header>
      {formError && <div className="alert alert-error" role="alert">{formError}</div>}
      <form className="member-profile-form" onSubmit={(event) => void submit(event)}>
        <section className="section-card settings-card profile-section-card">
          <span className="card-kicker">PERSONAL INFORMATION</span>
          <h2>Your profile</h2>
          <div className="profile-fields-grid">
            <label className="field"><span>{role === "TRAINER" ? "Trainer ID" : "Gym ID"} <b aria-label="Required">*</b></span><input value={role === "TRAINER" ? profile.memberId : gymCode} readOnly /></label>
            <label className="field"><span>Email address <b aria-label="Required">*</b></span><input type="email" value={initialProfile.email} readOnly /></label>
            <label className="field"><span>First name <b aria-label="Required">*</b></span><input required maxLength={100} value={profile.firstName} onChange={(event) => setProfile({ ...profile, firstName: event.target.value })} /></label>
            <label className="field"><span>Last name (optional)</span><input maxLength={100} value={profile.lastName ?? ""} onChange={(event) => setProfile({ ...profile, lastName: event.target.value || null })} /></label>
            <label className="field"><span>Date of birth (must be 18 or older) <b aria-label="Required">*</b></span><input required type="date" max={latestAdultDateOfBirth(new Date(), DEFAULT_TIME_ZONE)} value={profile.dateOfBirth ?? ""} onChange={(event) => {
              const dateOfBirth = event.target.value || null;
              setProfile({ ...profile, dateOfBirth });
              setFormError((currentError) => dateOfBirth && !isAdultDateOfBirth(dateOfBirth, new Date(), DEFAULT_TIME_ZONE)
                ? dateOfBirthError
                : currentError === dateOfBirthError ? "" : currentError);
            }} onInvalid={() => setFormError(dateOfBirthError)} /></label>
            <label className="field"><span>Gender <b aria-label="Required">*</b></span><select required value={profile.gender ?? ""} onChange={(event) => setProfile({ ...profile, gender: event.target.value || null })}><option value="">Select gender</option><option value="MALE">Male</option><option value="FEMALE">Female</option></select></label>
            <label className="field"><span>Mobile number <b aria-label="Required">*</b></span><input required type="tel" autoComplete="tel" maxLength={25} value={mobileNumber} onChange={(event) => setMobileNumber(event.target.value)} /></label>
            <label className="field"><span>Blood group <b aria-label="Required">*</b></span><input required maxLength={8} value={profile.bloodGroup ?? ""} onChange={(event) => setProfile({ ...profile, bloodGroup: event.target.value || null })} /></label>
            <label className="field"><span>Occupation (optional)</span><input maxLength={100} value={profile.occupation ?? ""} onChange={(event) => setProfile({ ...profile, occupation: event.target.value || null })} /></label>
            <label className="field"><span>Preferred language (optional)</span><input maxLength={80} value={profile.preferredLanguage ?? ""} onChange={(event) => setProfile({ ...profile, preferredLanguage: event.target.value || null })} /></label>
            <div className="profile-photo-field">
              <span className="field-label">Profile photo (optional)</span>
              <div className="profile-photo-controls">
                {photoPreviewUrl
                  ? <Image src={photoPreviewUrl} alt="Your profile photo" width={76} height={76} unoptimized />
                  : profile.profilePhotoUrl
                    ? <Image src={apiUrl(profile.profilePhotoUrl)} alt="Your profile photo" width={76} height={76} unoptimized />
                    : <div className="profile-photo-placeholder">Photo</div>}
                <label className="button button-outline upload-label">
                  {photoBusy ? "Uploading..." : profile.profilePhotoUrl ? "Change photo" : "Choose photo"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void uploadPhoto(event)} disabled={busy || photoBusy} />
                </label>
              </div>
              <small className="field-hint">PNG, JPEG, or WebP up to 2 MB.</small>
            </div>
          </div>
        </section>
        <section className="section-card settings-card profile-section-card">
          <span className="card-kicker">ADDRESS INFORMATION</span>
          <h2>Where to find you</h2>
          <div className="profile-fields-grid">
            <label className="field"><span>Address line 1 <b aria-label="Required">*</b></span><input required maxLength={200} value={profile.addressLine1 ?? ""} onChange={(event) => setProfile({ ...profile, addressLine1: event.target.value || null })} /></label>
            <label className="field"><span>Address line 2 (optional)</span><input maxLength={200} value={profile.addressLine2 ?? ""} onChange={(event) => setProfile({ ...profile, addressLine2: event.target.value || null })} /></label>
            <label className="field"><span>City <b aria-label="Required">*</b></span><input required maxLength={100} value={profile.city ?? ""} onChange={(event) => setProfile({ ...profile, city: event.target.value || null })} /></label>
            <label className="field"><span>State <b aria-label="Required">*</b></span><input required maxLength={100} value={profile.state ?? ""} onChange={(event) => setProfile({ ...profile, state: event.target.value || null })} /></label>
            <label className="field"><span>PIN code <b aria-label="Required">*</b></span><input required maxLength={20} value={profile.pinCode ?? ""} onChange={(event) => setProfile({ ...profile, pinCode: event.target.value || null })} /></label>
            <label className="field"><span>Country <b aria-label="Required">*</b></span><input required maxLength={100} value={profile.country ?? ""} onChange={(event) => setProfile({ ...profile, country: event.target.value || null })} /></label>
          </div>
        </section>
        <button className="button button-primary profile-save-button" disabled={busy || photoBusy}>
          {busy ? "Saving profile..." : "Save and continue to dashboard"}
        </button>
      </form>
    </dialog>
  );
}

type ExpenditureData = {
  categories: Array<{ id: string; name: string; subcategories: Array<{ id: string; name: string }> }>;
  vendors: Array<{ id: string; name: string; mobile?: string | null; gstin?: string | null; active: boolean }>;
  expenses: Array<Record<string, unknown>>;
  recurring: Array<Record<string, unknown>>;
  budgets: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  dashboard: {
    totalExpensesMinor: number;
    paidExpensesMinor: number;
    outstandingMinor: number;
    overdueMinor: number;
    upcomingMinor: number;
    recurringMinor: number;
    totalRevenueMinor: number;
    netOperatingProfitMinor: number;
    expenseToRevenuePercent: number;
    capitalExpenditureMinor: number;
    categoryTotals: Array<{ name: string; amountMinor: number }>;
  };
};
type DateSortableModule = Extract<Module, "members" | "trainer-management" | "training" | "diets" | "offers">;
type ManagementDateSortField = "createdAt" | "updatedAt";
type ManagementDateSort = { field: ManagementDateSortField; direction: "asc" | "desc" };

function ExpenditurePanel({ onNotice, onError }: { onNotice: (message: string) => void; onError: (message: string) => void }) {
  const [data, setData] = useState<ExpenditureData | null>(null);
  const [tab, setTab] = useState("dashboard");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [paymentExpense, setPaymentExpense] = useState<Record<string, unknown> | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    setBusy(true);
    try {
      const params = search ? `?search=${encodeURIComponent(search)}` : "";
      setData(await apiRequest<ExpenditureData>(`/api/gym/expenditures${params}`));
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to load expenditure data.");
    } finally {
      setBusy(false);
    }
  }, [onError, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(timer);
  }, [reload]);

  async function submitAction(action: string, payload: Record<string, unknown>) {
    setBusy(true);
    onError("");
    try {
      await apiRequest("/api/gym/expenditures", "POST", { action, ...payload });
      onNotice(action === "record-payment" ? "Payment recorded." : "Expenditure record saved.");
      setDraft({});
      setExpenseOpen(false);
      setPaymentExpense(null);
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to save expenditure record.");
    } finally {
      setBusy(false);
    }
  }

  function saveExpense(event: React.FormEvent) {
    event.preventDefault();
    const categoryId = draft.categoryId;
    if (!categoryId) return;
    void submitAction("create-expense", {
      title: draft.title,
      categoryId,
      subcategoryId: draft.subcategoryId || null,
      vendorId: draft.vendorId || null,
      expenseDate: draft.expenseDate,
      branchId: draft.branchId || null,
      classification: draft.classification || "OPERATING",
      nature: draft.nature || "VARIABLE",
      invoiceNumber: draft.invoiceNumber || null,
      baseAmount: Number(draft.baseAmount),
      discountAmount: Number(draft.discountAmount || 0),
      taxApplicable: draft.taxApplicable === "true",
      taxType: draft.taxType || "NONE",
      taxRatePercent: Number(draft.taxRatePercent || 0),
      paidAmount: Number(draft.paidAmount || 0),
      paymentMethod: draft.paidAmount && Number(draft.paidAmount) > 0 ? draft.paymentMethod || "CASH" : null,
      paymentDate: draft.paymentDate || null,
      dueDate: draft.dueDate || null,
      transactionRef: draft.transactionRef || null,
      description: draft.description || null,
      notes: draft.notes || null,
      recurring: draft.recurring === "true",
    });
  }

  function exportCsv() {
    if (!data) return;
    const rows = data.expenses.map((expense) => [
      expense.expenseNumber,
      expense.expenseDate,
      expense.title,
      (expense.category as { name?: string } | undefined)?.name ?? "",
      (expense.vendor as { name?: string } | undefined)?.name ?? "",
      expense.totalAmountMinor,
      expense.paidAmountMinor,
      expense.outstandingMinor,
      expense.paymentStatus,
    ]);
    downloadCsv(
      ["Expense ID", "Expense Date", "Title", "Category", "Vendor", "Total (minor)", "Paid (minor)", "Outstanding (minor)", "Status"],
      rows,
      "gym-expenses.csv",
    );
  }

  if (!data) return <div className="empty-state">{busy ? "Loading expenditure records..." : "Expenditure information is unavailable."}</div>;

  const dashboard = data.dashboard;
  const categoryTotals = dashboard.categoryTotals.slice(0, 5);
  const selectedCategory = data.categories.find((category) => category.id === draft.categoryId);

  return (
    <div className="expenditure-layout">
      <div className="expenditure-toolbar">
        <div className="expenditure-tabs" role="tablist" aria-label="Expenditure sections">
          {[
            ["dashboard", "Expense Dashboard"],
            ["expenses", "All Expenses"],
            ["recurring", "Recurring Expenses"],
            ["upcoming", "Upcoming Payments"],
            ["categories", "Categories"],
            ["vendors", "Vendors & Suppliers"],
            ["budgets", "Budgets"],
            ["reports", "Reports"],
          ].map(([id, label]) => (
            <button type="button" role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} key={id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        <button type="button" className="button button-primary" onClick={() => { setDraft({ expenseDate: new Date().toISOString().slice(0, 10), taxApplicable: "false", recurring: "false", classification: "OPERATING", nature: "VARIABLE", paymentMethod: "CASH" }); setExpenseOpen(true); }}>+ Add Expense</button>
      </div>

      {tab === "dashboard" && (
        <>
          <div className="stat-grid stat-grid-five expenditure-summary">
            <StatCard label="Total expenses" value={money(dashboard.totalExpensesMinor)} note="Management total" icon="＄" tone="green" />
            <StatCard label="Paid expenses" value={money(dashboard.paidExpensesMinor)} note="Recorded payments" icon="✓" tone="blue" />
            <StatCard label="Outstanding" value={money(dashboard.outstandingMinor)} note="Unsettled liabilities" icon="!" tone="orange" />
            <StatCard label="Overdue" value={money(dashboard.overdueMinor)} note="Past due amount" icon="!" tone="orange" />
            <StatCard label="Upcoming" value={money(dashboard.upcomingMinor)} note="Scheduled payments" icon="◷" tone="purple" />
            <StatCard label="Recurring monthly" value={money(dashboard.recurringMinor)} note="Active schedules" icon="↻" tone="purple" />
            <StatCard label="Total revenue" value={money(dashboard.totalRevenueMinor)} note="Recognized payments" icon="↗" tone="green" />
            <StatCard label="Net operating profit" value={money(dashboard.netOperatingProfitMinor)} note="Management estimate" icon="◎" tone="blue" />
            <StatCard label="Expense / revenue" value={`${dashboard.expenseToRevenuePercent}%`} note="Operating ratio" icon="%" tone="orange" />
            <StatCard label="Capital expenditure" value={money(dashboard.capitalExpenditureMinor)} note="Capital classification" icon="▦" tone="purple" />
          </div>
          <div className="expenditure-analytics">
            <section className="section-card expenditure-chart">
              <div className="panel-title-row"><div><span className="card-kicker">CATEGORY DISTRIBUTION</span><h3>Top expense categories</h3></div></div>
              {categoryTotals.length ? <div className="expenditure-bars">
                {categoryTotals.map((item) => {
                  const max = categoryTotals[0]?.amountMinor || 1;
                  return <div className="expenditure-bar-row" key={item.name}><span>{item.name}</span><div><i style={{ width: `${Math.max(3, (item.amountMinor / max) * 100)}%` }} /></div><strong>{money(item.amountMinor)}</strong></div>;
                })}
              </div> : <div className="empty-state">No expense activity for this view.</div>}
            </section>
            <section className="section-card expenditure-chart">
              <div className="panel-title-row"><div><span className="card-kicker">FINANCIAL SUMMARY</span><h3>Revenue vs expenditure</h3></div></div>
              <div className="revenue-chart">
                <div><span>Revenue</span><strong>{money(dashboard.totalRevenueMinor)}</strong></div>
                <div><span>Operating expenses</span><strong>{money(dashboard.totalExpensesMinor)}</strong></div>
              </div>
            </section>
          </div>
        </>
      )}

      {tab === "expenses" && (
        <section className="section-card records-card expenditure-records">
          <div className="panel-title-row">
            <div><span className="card-kicker">ALL EXPENSES</span><h2>Expense transactions</h2></div>
            <div className="expenditure-search"><input aria-label="Search expenses" placeholder="Search expenses..." value={search} onChange={(event) => setSearch(event.target.value)} /></div>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Expense</th><th>Date</th><th>Category</th><th>Vendor</th><th>Total</th><th>Paid</th><th>Outstanding</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {data.expenses.map((expense) => (
                  <tr key={String(expense.id)}>
                    <td><strong className="cell-title">{String(expense.title)}</strong><small className="cell-subtitle">{String(expense.expenseNumber)}</small></td>
                    <td>{String(expense.expenseDate).slice(0, 10)}</td>
                    <td>{(expense.category as { name?: string })?.name ?? "—"}</td>
                    <td>{(expense.vendor as { name?: string } | null)?.name ?? "—"}</td>
                    <td className="amount-cell">{money(Number(expense.totalAmountMinor))}</td>
                    <td className="amount-cell">{money(Number(expense.paidAmountMinor))}</td>
                    <td className="amount-cell">{money(Number(expense.outstandingMinor))}</td>
                    <td><span className={`status-pill ${expense.paymentStatus === "PAID" ? "status-good" : "status-muted"}`}><i />{humanize(String(expense.paymentStatus))}</span></td>
                    <td className="row-actions">
                      {expense.recordStatus === "ACTIVE" && Number(expense.outstandingMinor) > 0 && <button type="button" className="action-button" onClick={() => setPaymentExpense(expense)}>Record payment</button>}
                      {expense.recordStatus === "ACTIVE" && <button type="button" className="action-button action-warn" onClick={() => { const reason = window.prompt("Reason for cancelling this expense"); if (reason) void submitAction("cancel-expense", { expenseId: expense.id, reason }); }}>Cancel</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.expenses.length && <div className="empty-state">No expenses match this view.</div>}
          </div>
        </section>
      )}

      {tab === "recurring" && (
        <section className="section-card records-card">
          <div className="panel-title-row"><div><span className="card-kicker">SCHEDULES</span><h2>Recurring expenses</h2></div></div>
          <form className="expenditure-inline-form" onSubmit={(event) => event.preventDefault()}>
            <label className="field"><span>Schedule title</span><input value={draft.recurringTitle || ""} onChange={(event) => setDraft({ ...draft, recurringTitle: event.target.value })} /></label>
            <label className="field"><span>Category</span><select value={draft.recurringCategoryId || ""} onChange={(event) => setDraft({ ...draft, recurringCategoryId: event.target.value })}><option value="">Choose category</option>{data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
            <label className="field"><span>Expected amount</span><input type="number" min="0.01" step="0.01" value={draft.recurringAmount || ""} onChange={(event) => setDraft({ ...draft, recurringAmount: event.target.value })} /></label>
            <label className="field"><span>Frequency</span><select value={draft.recurringFrequency || "MONTHLY"} onChange={(event) => setDraft({ ...draft, recurringFrequency: event.target.value })}>{["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "HALF_YEARLY", "ANNUALLY", "CUSTOM"].map((frequency) => <option key={frequency} value={frequency}>{humanize(frequency)}</option>)}</select></label>
            <label className="field"><span>Start date</span><input type="date" value={draft.recurringStart || new Date().toISOString().slice(0, 10)} onChange={(event) => setDraft({ ...draft, recurringStart: event.target.value })} /></label>
            <label className="field"><span>Next due date</span><input type="date" value={draft.recurringDue || new Date().toISOString().slice(0, 10)} onChange={(event) => setDraft({ ...draft, recurringDue: event.target.value })} /></label>
            <button type="button" className="button button-primary" disabled={!draft.recurringTitle || !draft.recurringCategoryId || !draft.recurringAmount || busy} onClick={() => void submitAction("create-recurring", { title: draft.recurringTitle, categoryId: draft.recurringCategoryId, expectedAmount: Number(draft.recurringAmount), fixedAmount: true, startDate: draft.recurringStart || new Date().toISOString().slice(0, 10), nextDueDate: draft.recurringDue || new Date().toISOString().slice(0, 10), frequency: draft.recurringFrequency || "MONTHLY", autoGenerate: true, reminderDays: 3 })}>Create schedule</button>
          </form>
          {data.recurring.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Title</th><th>Frequency</th><th>Next due</th><th>Expected amount</th><th>Status</th></tr></thead><tbody>{data.recurring.map((item) => <tr key={String(item.id)}><td><strong>{String(item.title)}</strong></td><td>{humanize(String(item.frequency))}</td><td>{String(item.nextDueDate).slice(0, 10)}</td><td className="amount-cell">{money(Number(item.expectedAmountMinor))}</td><td><span className={`status-pill ${item.active ? "status-good" : "status-muted"}`}><i />{item.active ? "Active" : "Paused"}</span></td></tr>)}</tbody></table></div> : <div className="empty-state">No recurring expense schedules configured.</div>}
        </section>
      )}

      {tab === "upcoming" && (
        <section className="section-card records-card">
          <div className="panel-title-row"><div><span className="card-kicker">PAYMENT DUE</span><h2>Upcoming and overdue payments</h2></div></div>
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Expense</th><th>Due date</th><th>Outstanding</th><th>Status</th><th>Action</th></tr></thead><tbody>{data.expenses.filter((expense) => expense.recordStatus === "ACTIVE" && Number(expense.outstandingMinor) > 0).map((expense) => <tr key={String(expense.id)}><td><strong>{String(expense.title)}</strong></td><td>{expense.dueDate ? String(expense.dueDate).slice(0, 10) : "No due date"}</td><td className="amount-cell">{money(Number(expense.outstandingMinor))}</td><td>{humanize(String(expense.paymentStatus))}</td><td><button type="button" className="action-button" onClick={() => setPaymentExpense(expense)}>Record payment</button></td></tr>)}</tbody></table></div>
        </section>
      )}

      {tab === "categories" && (
        <section className="section-card records-card">
          <div className="panel-title-row"><div><span className="card-kicker">CLASSIFICATION</span><h2>Expense categories</h2></div></div>
          <form className="expenditure-inline-form" onSubmit={(event) => event.preventDefault()}>
            <label className="field"><span>Category name</span><input value={draft.categoryName || ""} onChange={(event) => setDraft({ ...draft, categoryName: event.target.value })} placeholder="e.g. Vehicle expenses" /></label>
            <label className="field"><span>Subcategory (optional)</span><input value={draft.subcategoryName || ""} onChange={(event) => setDraft({ ...draft, subcategoryName: event.target.value })} placeholder="e.g. Vehicle insurance" /></label>
            <button type="button" className="button button-primary" disabled={!draft.categoryName || busy} onClick={() => void submitAction("create-category", { name: draft.categoryName, subcategory: draft.subcategoryName || undefined })}>Add category</button>
          </form>
          <div className="category-grid">{data.categories.map((category) => <article className="category-card" key={category.id}><strong>{category.name}</strong><ul>{category.subcategories.map((subcategory) => <li key={subcategory.id}>{subcategory.name}</li>)}</ul></article>)}</div>
        </section>
      )}

      {tab === "vendors" && (
        <section className="section-card records-card">
          <div className="panel-title-row"><div><span className="card-kicker">SUPPLIERS</span><h2>Vendors and suppliers</h2></div></div>
          <form className="expenditure-inline-form" onSubmit={(event) => event.preventDefault()}>
            <label className="field"><span>Vendor name</span><input value={draft.vendorName || ""} onChange={(event) => setDraft({ ...draft, vendorName: event.target.value })} /></label>
            <label className="field"><span>Mobile</span><input value={draft.vendorMobile || ""} onChange={(event) => setDraft({ ...draft, vendorMobile: event.target.value })} /></label>
            <label className="field"><span>GSTIN</span><input value={draft.vendorGstin || ""} onChange={(event) => setDraft({ ...draft, vendorGstin: event.target.value })} /></label>
            <button type="button" className="button button-primary" disabled={!draft.vendorName || busy} onClick={() => void submitAction("create-vendor", { name: draft.vendorName, mobile: draft.vendorMobile || undefined, gstin: draft.vendorGstin || undefined })}>Add vendor</button>
          </form>
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Vendor</th><th>Mobile</th><th>GSTIN</th><th>Status</th></tr></thead><tbody>{data.vendors.map((vendor) => <tr key={vendor.id}><td><strong>{vendor.name}</strong></td><td>{vendor.mobile || "—"}</td><td>{vendor.gstin || "—"}</td><td>{vendor.active ? "Active" : "Inactive"}</td></tr>)}</tbody></table></div>
        </section>
      )}

      {tab === "budgets" && (
        <section className="section-card records-card">
          <div className="panel-title-row"><div><span className="card-kicker">CONTROL</span><h2>Expenditure budgets</h2></div></div>
          <form className="expenditure-inline-form" onSubmit={(event) => event.preventDefault()}>
            <label className="field"><span>Budget name</span><input value={draft.budgetName || ""} onChange={(event) => setDraft({ ...draft, budgetName: event.target.value })} /></label>
            <label className="field"><span>Period</span><select value={draft.budgetPeriod || "MONTHLY"} onChange={(event) => setDraft({ ...draft, budgetPeriod: event.target.value })}><option value="MONTHLY">Monthly</option><option value="ANNUAL">Annual</option><option value="CATEGORY">Category</option><option value="BRANCH">Branch</option><option value="CUSTOM">Custom</option></select></label>
            <label className="field"><span>Start date</span><input type="date" value={draft.budgetStart || ""} onChange={(event) => setDraft({ ...draft, budgetStart: event.target.value })} /></label>
            <label className="field"><span>End date</span><input type="date" value={draft.budgetEnd || ""} onChange={(event) => setDraft({ ...draft, budgetEnd: event.target.value })} /></label>
            <label className="field"><span>Allocated amount</span><input type="number" min="0.01" step="0.01" value={draft.budgetAmount || ""} onChange={(event) => setDraft({ ...draft, budgetAmount: event.target.value })} /></label>
            <button type="button" className="button button-primary" disabled={!draft.budgetName || !draft.budgetStart || !draft.budgetEnd || !draft.budgetAmount || busy} onClick={() => void submitAction("create-budget", { name: draft.budgetName, periodType: draft.budgetPeriod || "MONTHLY", startDate: draft.budgetStart, endDate: draft.budgetEnd, allocatedAmount: Number(draft.budgetAmount) })}>Create budget</button>
          </form>
          <div className="budget-grid">{data.budgets.length ? data.budgets.map((budget) => <article className="budget-card" key={String(budget.id)}><strong>{String(budget.name)}</strong><span>{money(Number(budget.allocatedMinor))} allocated</span><small>{humanize(String(budget.periodType))} · {String(budget.startDate).slice(0, 10)} to {String(budget.endDate).slice(0, 10)}</small></article>) : <div className="empty-state">No budgets created.</div>}</div>
        </section>
      )}

      {tab === "reports" && (
        <section className="section-card records-card">
          <div className="panel-title-row"><div><span className="card-kicker">EXPORT</span><h2>Expense reports</h2></div><button type="button" className="button button-outline" onClick={exportCsv}>Download CSV</button></div>
          <div className="report-grid">
            <article><strong>Category report</strong><span>{data.categories.length} categories</span></article>
            <article><strong>Vendor report</strong><span>{data.vendors.length} vendors</span></article>
            <article><strong>Outstanding report</strong><span>{money(dashboard.outstandingMinor)}</span></article>
            <article><strong>Overdue report</strong><span>{money(dashboard.overdueMinor)}</span></article>
          </div>
        </section>
      )}

      {expenseOpen && (
        <dialog open className="expenditure-dialog">
          <form onSubmit={saveExpense}>
            <div className="panel-title-row"><div><span className="card-kicker">QUICK EXPENSE</span><h2>Add expenditure</h2></div><button type="button" className="dialog-close" onClick={() => setExpenseOpen(false)} aria-label="Close">×</button></div>
            <div className="editor-form">
              <label className="field"><span>Expense title</span><input required value={draft.title || ""} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
              <label className="field"><span>Category</span><select required value={draft.categoryId || ""} onChange={(event) => setDraft({ ...draft, categoryId: event.target.value, subcategoryId: "" })}><option value="">Choose category</option>{data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
              <label className="field"><span>Subcategory</span><select value={draft.subcategoryId || ""} onChange={(event) => setDraft({ ...draft, subcategoryId: event.target.value })}><option value="">Not specified</option>{selectedCategory?.subcategories.map((subcategory) => <option key={subcategory.id} value={subcategory.id}>{subcategory.name}</option>)}</select></label>
              <label className="field"><span>Vendor</span><select value={draft.vendorId || ""} onChange={(event) => setDraft({ ...draft, vendorId: event.target.value })}><option value="">No vendor</option>{data.vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select></label>
              <label className="field"><span>Expense date</span><input required type="date" value={draft.expenseDate || ""} onChange={(event) => setDraft({ ...draft, expenseDate: event.target.value })} /></label>
              <label className="field"><span>Base amount (INR)</span><input required type="number" min="0.01" step="0.01" value={draft.baseAmount || ""} onChange={(event) => setDraft({ ...draft, baseAmount: event.target.value })} /></label>
              <label className="field"><span>Discount (INR)</span><input type="number" min="0" step="0.01" value={draft.discountAmount || ""} onChange={(event) => setDraft({ ...draft, discountAmount: event.target.value })} /></label>
              <label className="field"><span>Tax applicable</span><select value={draft.taxApplicable || "false"} onChange={(event) => setDraft({ ...draft, taxApplicable: event.target.value })}><option value="false">No</option><option value="true">Yes</option></select></label>
              <label className="field"><span>GST treatment</span><select value={draft.taxType || "NONE"} onChange={(event) => setDraft({ ...draft, taxType: event.target.value })}><option value="NONE">None</option><option value="CGST_SGST">CGST + SGST</option><option value="IGST">IGST</option></select></label>
              <label className="field"><span>Tax rate (%)</span><input type="number" min="0" max="100" step="0.01" value={draft.taxRatePercent || ""} onChange={(event) => setDraft({ ...draft, taxRatePercent: event.target.value })} /></label>
              <label className="field"><span>Paid amount (INR)</span><input type="number" min="0" step="0.01" value={draft.paidAmount || ""} onChange={(event) => setDraft({ ...draft, paidAmount: event.target.value })} /></label>
              <label className="field"><span>Payment method</span><select value={draft.paymentMethod || "CASH"} onChange={(event) => setDraft({ ...draft, paymentMethod: event.target.value })}>{["CASH", "UPI", "BANK_TRANSFER", "NEFT", "RTGS", "IMPS", "DEBIT_CARD", "CREDIT_CARD", "CHEQUE", "AUTO_DEBIT", "OTHER"].map((method) => <option key={method} value={method}>{humanize(method)}</option>)}</select></label>
              <label className="field"><span>Payment date</span><input type="date" value={draft.paymentDate || ""} onChange={(event) => setDraft({ ...draft, paymentDate: event.target.value })} /></label>
              <label className="field"><span>Due date</span><input type="date" value={draft.dueDate || ""} onChange={(event) => setDraft({ ...draft, dueDate: event.target.value })} /></label>
              <label className="field"><span>Classification</span><select value={draft.classification || "OPERATING"} onChange={(event) => setDraft({ ...draft, classification: event.target.value })}><option value="OPERATING">Operating</option><option value="CAPITAL">Capital</option><option value="OTHER_CASH_OUTFLOW">Other cash outflow</option></select></label>
              <label className="field"><span>Expense nature</span><select value={draft.nature || "VARIABLE"} onChange={(event) => setDraft({ ...draft, nature: event.target.value })}><option value="VARIABLE">Variable</option><option value="FIXED">Fixed</option></select></label>
              <label className="field"><span>Invoice / bill number</span><input value={draft.invoiceNumber || ""} onChange={(event) => setDraft({ ...draft, invoiceNumber: event.target.value })} /></label>
              <label className="field"><span>Transaction reference</span><input value={draft.transactionRef || ""} onChange={(event) => setDraft({ ...draft, transactionRef: event.target.value })} /></label>
              <label className="field field-wide"><span>Description</span><textarea value={draft.description || ""} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
            </div>
            <div className="dialog-actions"><button type="button" className="button button-secondary" onClick={() => setExpenseOpen(false)}>Cancel</button><button type="submit" className="button button-primary" disabled={busy}>Save expense</button></div>
          </form>
        </dialog>
      )}

      {paymentExpense && (
        <dialog open className="expenditure-dialog">
          <form onSubmit={(event) => { event.preventDefault(); void submitAction("record-payment", { expenseId: paymentExpense.id, amount: Number(draft.paymentAmount), paymentDate: draft.paymentDate || new Date().toISOString().slice(0, 10), paymentMethod: draft.paymentMethod || "CASH", transactionRef: draft.transactionRef || null, notes: draft.notes || null }); }}>
            <div className="panel-title-row"><div><span className="card-kicker">PAYMENT</span><h2>Record payment</h2></div><button type="button" className="dialog-close" onClick={() => setPaymentExpense(null)} aria-label="Close">×</button></div>
            <p className="expenditure-payment-total">Outstanding: <strong>{money(Number(paymentExpense.outstandingMinor))}</strong></p>
            <div className="editor-form">
              <label className="field"><span>Amount (INR)</span><input required type="number" min="0.01" max={(Number(paymentExpense.outstandingMinor) / 100).toFixed(2)} step="0.01" value={draft.paymentAmount || ""} onChange={(event) => setDraft({ ...draft, paymentAmount: event.target.value })} /></label>
              <label className="field"><span>Payment date</span><input required type="date" value={draft.paymentDate || new Date().toISOString().slice(0, 10)} onChange={(event) => setDraft({ ...draft, paymentDate: event.target.value })} /></label>
              <label className="field"><span>Payment method</span><select value={draft.paymentMethod || "CASH"} onChange={(event) => setDraft({ ...draft, paymentMethod: event.target.value })}>{["CASH", "UPI", "BANK_TRANSFER", "NEFT", "RTGS", "IMPS", "DEBIT_CARD", "CREDIT_CARD", "CHEQUE", "AUTO_DEBIT", "OTHER"].map((method) => <option key={method} value={method}>{humanize(method)}</option>)}</select></label>
              <label className="field"><span>Transaction reference</span><input value={draft.transactionRef || ""} onChange={(event) => setDraft({ ...draft, transactionRef: event.target.value })} /></label>
              <label className="field field-wide"><span>Notes</span><textarea value={draft.notes || ""} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
            </div>
            <div className="dialog-actions"><button type="button" className="button button-secondary" onClick={() => setPaymentExpense(null)}>Cancel</button><button type="submit" className="button button-primary" disabled={busy}>Record payment</button></div>
          </form>
        </dialog>
      )}
    </div>
  );
}

function SubscriptionSummaryCard({
  heading,
  subscription,
  timeZone,
  now,
  emptyMessage,
  actionLabel,
  actionDisabled = false,
  onAction,
}: {
  heading: string;
  subscription: SubscriptionSummary | null;
  timeZone: string;
  now: Date;
  emptyMessage: string;
  actionLabel?: string;
  actionDisabled?: boolean;
  onAction: () => void;
}) {
  const statusClass = subscription && ["ACTIVE", "TRIAL", "GRACE_PERIOD"].includes(subscription.status)
    ? "status-good"
    : "status-muted";

  return (
    <section className={`subscription-summary-card section-card${actionLabel ? "" : " subscription-summary-card-no-action"}`}>
      <div className="subscription-summary-heading">
        <div>
          <span className="card-kicker">{heading}</span>
          <h3>{subscription?.planName ?? "No subscription assigned"}</h3>
        </div>
        {subscription && (
          <span className={`status-pill ${statusClass}`}><i />{humanize(subscription.status)}</span>
        )}
      </div>
      {subscription ? (
        <div className="subscription-summary-details">
          <div><span>Expiry date</span><strong>{formatDate(subscription.expiresAt, timeZone)}</strong></div>
          <div><span>Remaining</span><strong>{subscriptionRemainingLabel(subscription.expiresAt, now)}</strong></div>
        </div>
      ) : (
        <p className="subscription-summary-empty">{emptyMessage}</p>
      )}
      {actionLabel && (
        <button className="button button-outline" type="button" disabled={actionDisabled} onClick={onAction}>
          {actionLabel}{!actionDisabled && <span> →</span>}
        </button>
      )}
    </section>
  );
}

function Overview({
  principal,
  portal,
  now,
  onNavigate,
  gymSubscriptionRequest,
  gymSubscriptionRequestLoading,
  gymSubscriptionRequestSubmitting,
  onRequestSubscription,
}: {
  principal: Principal;
  portal: PortalData | null;
  now: Date;
  onNavigate: (module: Module) => void;
  gymSubscriptionRequest: GymSubscriptionRequest;
  gymSubscriptionRequestLoading: boolean;
  gymSubscriptionRequestSubmitting: boolean;
  onRequestSubscription: () => void;
}) {
  const metrics = portal?.metrics;
  if (!metrics) return <div className="empty-state">Dashboard information is unavailable.</div>;
  if (principal.role === "PLATFORM_ADMIN") {
    return (
      <>
        <div className="welcome-banner platform-banner">
          <div><span className="eyebrow eyebrow-light">THE BIG PICTURE</span><h2>A healthier platform starts here.</h2><p>Keep every gym moving with clear, tenant-safe oversight.</p></div>
          <div className="banner-orbit">C</div>
          <button className="button button-light" onClick={() => onNavigate("platform")}>Manage workspaces <span>→</span></button>
        </div>
        <div className="stat-grid stat-grid-five">
          <StatCard label="Total workspaces" value={metrics.gyms ?? 0} note="Across the platform" icon="▦" tone="green" onClick={() => onNavigate("platform")} />
          <StatCard label="Active workspaces" value={metrics.activeGyms ?? 0} note="Currently operating" icon="↗" tone="blue" onClick={() => onNavigate("platform")} />
          <StatCard label="Gym administrators" value={metrics.admins ?? 0} note="Trainer accounts" icon="◎" tone="purple" onClick={() => onNavigate("platform")} />
          <StatCard label="Active trainers" value={metrics.trainers ?? 0} note="Across all gyms" icon="◈" tone="green" onClick={() => onNavigate("platform")} />
          <StatCard label="Member accounts" value={metrics.members ?? 0} note="Across all gyms" icon="◌" tone="orange" onClick={() => onNavigate("platform")} />
        </div>
        <div className="section-card platform-shortcut">
          <span className="platform-shortcut-icon" aria-hidden="true">✦</span>
          <div className="platform-shortcut-copy">
            <span className="card-kicker">PLATFORM CARE</span>
            <h3>Keep the details in good shape</h3>
            <p>Manage workspace access, platform settings, and a traceable history of sensitive changes.</p>
          </div>
          <button className="button button-outline" onClick={() => onNavigate("activity")}>View recent activity <span>→</span></button>
        </div>
      </>
    );
  }
  if (principal.role === "ADMIN") {
    return (
      <>
        <div className="welcome-banner">
          <div><span className="eyebrow eyebrow-light">YOUR GYM, IN GOOD FORM</span><h2>Make room for progress.</h2><p>Here’s what’s happening at {portal?.gym?.name ?? "your gym"} today.</p></div>
          <div className="banner-orbit">✳</div>
          <button className="button button-light" onClick={() => onNavigate("training")}>Build a training plan <span>→</span></button>
        </div>
        <SubscriptionSummaryCard
          heading="PLATFORM SUBSCRIPTION"
          subscription={portal?.subscription ?? null}
          timeZone={portal?.gym?.timezone ?? DEFAULT_TIME_ZONE}
          now={now}
          emptyMessage={
            gymSubscriptionRequest
              ? "Your subscription request is pending review by the Platform Administrator."
              : "Request a platform subscription from the Platform Administrator."
          }
          actionLabel={
            portal?.subscription
              ? undefined
              : gymSubscriptionRequest
                ? "Request pending"
                : gymSubscriptionRequestLoading
                  ? "Checking request..."
                  : gymSubscriptionRequestSubmitting
                    ? "Submitting request..."
                    : "Request for Subscription"
          }
          actionDisabled={
            Boolean(gymSubscriptionRequest) ||
            gymSubscriptionRequestLoading ||
            gymSubscriptionRequestSubmitting
          }
          onAction={onRequestSubscription}
        />
        <div className="stat-grid stat-grid-five">
          <StatCard label="Active members" value={metrics.members ?? 0} note="Ready to train" icon="◎" tone="green" onClick={() => onNavigate("members")} />
          <StatCard label="Active trainers" value={metrics.trainers ?? 0} note="Available for assignments" icon="◈" tone="purple" onClick={() => onNavigate("trainer-management")} />
          <StatCard label="Checked in today" value={metrics.attendanceToday ?? 0} note="Local gym day" icon="◷" tone="blue" onClick={() => onNavigate("attendance")} />
          <StatCard label="Paid this month" value={metrics.paidMembers ?? 0} note={metrics.billingMonth ?? "Current billing month"} icon="✓" tone="purple" onClick={() => onNavigate("payments")} />
          <StatCard label="Needs follow-up" value={metrics.unpaidMembers ?? 0} note="Unpaid or no record" icon="!" tone="orange" onClick={() => onNavigate("payments")} />
        </div>
        {(metrics.unassignedFees ?? 0) > 0 && (
          <div className="inline-note"><span>↗</span><div><strong>{metrics.unassignedFees} member{metrics.unassignedFees === 1 ? "" : "s"} need a fee structure.</strong><p>Members without an active fee are not included in the monthly paid/unpaid totals.</p></div><button onClick={() => onNavigate("members")}>Review members →</button></div>
        )}
        <div className="section-heading"><div><span className="card-kicker">YOUR WORKSPACE</span><h2>Keep the day moving</h2></div><button className="text-button" onClick={() => onNavigate("gym-settings")}>Gym settings →</button></div>
        <div className="quick-grid">
          <QuickCard icon="◎" title="Members" text="Add members and assign fees." onClick={() => onNavigate("members")} />
          <QuickCard icon="↗" title="Training & diet" text="Make a plan that feels personal." onClick={() => onNavigate("training")} />
          <QuickCard icon="▤" title="Payments" text="Keep monthly records up to date." onClick={() => onNavigate("payments")} />
        </div>
      </>
    );
  }

  if (principal.role === "TRAINER") {
    return (
      <>
        <div className="welcome-banner">
          <div><span className="eyebrow eyebrow-light">YOUR TRAINING WORKSPACE</span><h2>Help every member make progress.</h2><p>Build and update plans for active members at {portal?.gym?.name ?? "your gym"}.</p></div>
          <div className="banner-orbit">↗</div>
          <button className="button button-light" onClick={() => onNavigate("training")}>Manage training plans <span>→</span></button>
        </div>
        <div className="stat-grid stat-grid-three">
          <StatCard label="Training plans" value={metrics.trainingPlans ?? 0} note="Across your gym" icon="↗" tone="green" onClick={() => onNavigate("training")} />
          <StatCard label="Active members" value={metrics.members ?? 0} note="Available for assignment" icon="◎" tone="blue" onClick={() => onNavigate("members")} />
          <StatCard label="Assigned members" value={metrics.assignedMembers ?? 0} note="On your roster" icon="♟" tone="orange" onClick={() => onNavigate("shift-management")} />
        </div>
      </>
    );
  }

  const paymentStatus = metrics.paymentStatus ?? "UNRECORDED";
  return (
    <>
      <div className="welcome-banner member-banner">
        <div><span className="eyebrow eyebrow-light">YOUR SPACE TO GROW</span><h2>Show up for yourself.</h2><p>Your plans, progress, and gym essentials are all right here.</p></div>
        <div className="banner-orbit">✳</div>
        <button className="button button-light" onClick={() => onNavigate("training")}>See my training <span>→</span></button>
      </div>
      <SubscriptionSummaryCard
        heading="GYM MEMBERSHIP"
        subscription={portal?.subscription ?? null}
        timeZone={portal?.gym?.timezone ?? DEFAULT_TIME_ZONE}
        now={now}
        emptyMessage="No gym membership subscription is currently assigned."
        actionLabel="View membership"
        onAction={() => onNavigate("my-subscription")}
      />
      <div className="stat-grid">
        <StatCard label="Training plans" value={metrics.trainingPlans ?? 0} note="Assigned by your trainer" icon="↗" tone="green" onClick={() => onNavigate("training")} />
        <StatCard label="Diet guidance" value={metrics.dietPlans ?? 0} note="Made for your routine" icon="◌" tone="blue" onClick={() => onNavigate("diets")} />
        <StatCard label="Check-ins" value={metrics.attendanceCount ?? 0} note="Your gym visits" icon="◷" tone="purple" onClick={() => onNavigate("attendance")} />
        <StatCard label="This month" value={paymentStatus === "PAID" ? "Paid" : paymentStatus === "UNRECORDED" ? "Reminder" : "Due"} note={metrics.billingMonth ?? ""} icon={paymentStatus === "PAID" ? "✓" : "＄"} tone={paymentStatus === "PAID" ? "green" : "orange"} onClick={() => onNavigate("payments")} />
      </div>
      <div className={`member-reminder${paymentStatus === "PAID" ? " reminder-paid" : ""}`}>
        <div className="reminder-symbol">{paymentStatus === "PAID" ? "✓" : "＄"}</div>
        <div className="reminder-copy">
          <span className="card-kicker">{paymentStatus === "PAID" ? "ALL CAUGHT UP" : "PAYMENT STATUS"}</span>
          <h3>{paymentStatus === "PAID" ? "You’re all set for this month." : paymentStatus === "UNRECORDED" ? "Your payment history is ready to review." : "A quick payment check-in."}</h3>
          <p>{paymentStatus === "PAID" ? "Your payment history is up to date." : metrics.dueAt ? `Payment due ${formatDate(metrics.dueAt)}.` : "Check your payment history for this month."}</p>
        </div>
        <button className="button button-outline" onClick={() => onNavigate("payments")}>View payments <span>→</span></button>
      </div>
      <div className="section-heading"><div><span className="card-kicker">YOUR GYM</span><h2>Good things to explore</h2></div></div>
      <div className="quick-grid">
        <QuickCard icon="✳" title="Offers" text="See what’s new at your gym." onClick={() => onNavigate("offers")} />
        <QuickCard icon="◈" title="Equipment" text="Explore the tools you can use." onClick={() => onNavigate("equipment")} />
        <QuickCard icon="◷" title="Attendance" text="Keep your streak going." onClick={() => onNavigate("attendance")} />
        <QuickCard icon="◎" title="Smart Muscle Explorer" text="Explore muscle groups and exercise ideas." onClick={() => onNavigate("smart-explorer")} />
      </div>
    </>
  );
}

function SubscriptionRequestConfirmationDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="platform-modal-card subscription-request-confirmation"
      aria-labelledby="subscription-request-confirmation-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onCancel={onClose}
    >
      <header className="platform-modal-heading">
        <div>
          <span className="card-kicker">SUBSCRIPTION REQUEST</span>
          <h2 id="subscription-request-confirmation-title">Request submitted</h2>
        </div>
        <button className="platform-modal-close" type="button" onClick={onClose} aria-label="Close confirmation">×</button>
      </header>
      <p>Request for platform subscription submitted successfully.</p>
      <div className="dialog-actions">
        <button className="button button-primary" type="button" onClick={onClose}>Close</button>
      </div>
    </dialog>
  );
}

function PlatformSubscriptionRequestsDialog({
  requests,
  loading,
  error,
  handlingRequestId,
  onHandle,
  onClose,
}: {
  requests: PlatformSubscriptionRequest[];
  loading: boolean;
  error: string;
  handlingRequestId: string | null;
  onHandle: (requestId: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="platform-modal-card subscription-request-dialog"
      aria-labelledby="subscription-requests-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onCancel={onClose}
    >
      <header className="platform-modal-heading">
        <div>
          <span className="card-kicker">PLATFORM NOTIFICATIONS</span>
          <h2 id="subscription-requests-title">Subscription requests</h2>
          <p className="muted">Review requests from gym administrators and mark them handled when complete.</p>
        </div>
        <button className="platform-modal-close" type="button" onClick={onClose} aria-label="Close subscription requests">×</button>
      </header>
      {error && <div className="alert alert-error" role="alert"><span>!</span>{error}</div>}
      {loading ? (
        <div className="empty-state">Loading subscription requests...</div>
      ) : requests.length === 0 ? (
        <div className="empty-state">There are no pending subscription requests.</div>
      ) : (
        <div className="subscription-request-list">
          {requests.map((request) => (
            <article className="subscription-request-item" key={request.id}>
              <div className="subscription-request-item-heading">
                <div>
                  <h3>{request.gym.name}</h3>
                  <span className="subscription-request-gym-code">{request.gym.code}</span>
                </div>
                <span className="status-pill status-muted"><i />Pending</span>
              </div>
              <dl>
                <div><dt>Requested by</dt><dd>{request.requestedBy.name} · {request.requestedBy.email}</dd></div>
                <div><dt>Requested on</dt><dd>{new Intl.DateTimeFormat(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: request.gym.timezone,
                }).format(new Date(request.createdAt))}</dd></div>
              </dl>
              <button
                className="button button-outline"
                type="button"
                disabled={handlingRequestId === request.id}
                onClick={() => onHandle(request.id)}
              >
                {handlingRequestId === request.id ? "Updating..." : "Mark handled"}
              </button>
            </article>
          ))}
        </div>
      )}
    </dialog>
  );
}

function StatCard({ label, value, note, icon, tone, onClick }: { label: string; value: string | number; note: string; icon: string; tone: string; onClick?: () => void }) {
  return (
    <button type="button" className="stat-card" onClick={onClick} disabled={!onClick}>
      <div className={`stat-icon tone-${tone}`}>{icon}</div>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      <span className="stat-note">{note}</span>
    </button>
  );
}

function QuickCard({ icon, title, text, onClick }: { icon: string; title: string; text: string; onClick: () => void }) {
  return <button className="quick-card" onClick={onClick}><span className="quick-icon">{icon}</span><span><strong>{title}</strong><small>{text}</small></span><span className="quick-arrow">↗</span></button>;
}

function ResourcePanel({
  module,
  role,
  timeZone,
  records,
  members,
  trainers,
  fees,
  attendanceRange,
  draft,
  editing,
  busy,
  onField,
  onSubmit,
  onEdit,
  onCancelEdit,
  onUpdate,
  onDelete,
  onViewMemberProfile,
  onDownloadReceipt,
  onExportError,
}: {
  module: Module;
  role: Role;
  timeZone: string;
  records: Row[];
  members: Row[];
  trainers: Row[];
  fees: Row[];
  attendanceRange?: AttendanceRangeControls;
  draft: Record<string, string>;
  editing: Row | null;
  busy: boolean;
  onField: (name: string, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<boolean>;
  onEdit: (row: Row) => void;
  onCancelEdit: () => void;
  onUpdate: (resource: string, id: string, payload: unknown) => void;
  onDelete: (resource: string, id: string) => void;
  onViewMemberProfile: (row: Row) => void;
  onDownloadReceipt: (row: Row) => void;
  onExportError: (message: string) => void;
}) {
  const [memberSearch, setMemberSearch] = useState("");
  const [trainerSearch, setTrainerSearch] = useState("");
  const [dateSortByModule, setDateSortByModule] = useState<
    Partial<Record<DateSortableModule, ManagementDateSort>>
  >({});
  const [exporting, setExporting] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const createDialogRef = useRef<HTMLDialogElement>(null);
  const resource = moduleForResource(module);
  useEffect(() => {
    const dialog = createDialogRef.current;
    if (!dialog) return;
    if (createDialogOpen && !dialog.open) dialog.showModal();
    else if (!createDialogOpen && dialog.open) dialog.close();
  }, [createDialogOpen]);
  if (!resource) return null;

  function closeCreateDialog() {
    if (busy) return;
    setCreateDialogOpen(false);
    onCancelEdit();
  }

  async function submitCreateDialog(event: FormEvent<HTMLFormElement>) {
    const saved = await onSubmit(event);
    if (saved) setCreateDialogOpen(false);
  }

  const admin = role === "ADMIN";
  const memberManagement = admin && module === "members";
  const searchable = admin && (module === "members" || module === "trainer-management");
  const search = module === "members" ? memberSearch : trainerSearch;
  const dateSortableModule: DateSortableModule | null =
    module === "members" || module === "trainer-management" || module === "training" || module === "diets" || (module === "offers" && admin)
      ? module
      : null;
  const dateSort = dateSortableModule ? dateSortByModule[dateSortableModule] ?? null : null;
  const filteredRecords = !searchable
    ? records
    : records.filter((row) =>
        module === "members"
          ? matchesSearch(search, row.name, row.memberCode, row.email, row.status)
          : matchesSearch(search, row.name, row.trainerCode, row.email, row.phone, row.status),
      );
  const sortedRecords = dateSortableModule && dateSort
    ? [...filteredRecords].sort((left, right) => {
        return compareDateValues(left[dateSort.field], right[dateSort.field], dateSort.direction);
      })
    : filteredRecords;
  function toggleDateSort(field: ManagementDateSortField) {
    if (!dateSortableModule) return;
    const sortModule = dateSortableModule;
    setDateSortByModule((current) => {
      const currentSort = current[sortModule];
      return {
        ...current,
        [sortModule]: currentSort?.field === field
          ? { ...currentSort, direction: currentSort.direction === "asc" ? "desc" : "asc" }
          : { field, direction: "asc" },
      };
    });
  }
  async function exportRecords() {
    const headers = tableHeaders(module, role);
    const rows = sortedRecords.map((row) => {
      if (module === "members") {
        const memberValues = [
          row.name ?? "Member",
          row.memberCode ?? "—",
          row.email ?? "",
        ];
        if (role === "ADMIN") {
          memberValues.push(formatDate(row.createdAt, timeZone), formatDate(row.updatedAt, timeZone));
        }
        if (role !== "ADMIN") {
          const fee = fees.find((option) => option.id === row.feeId);
          memberValues.push(fee ? `${fee.name} · ${money(fee.amountCents)}` : "No fee");
        }
        memberValues.push(humanize(row.status ?? "—"));
        return memberValues;
      }
      return [
        row.name ?? "Trainer",
        row.trainerCode ?? "—",
        row.email ?? "",
        row.phone || "—",
        ...(role === "ADMIN"
          ? [formatDate(row.createdAt, timeZone), formatDate(row.updatedAt, timeZone)]
          : []),
        humanize(row.status ?? "—"),
      ];
    });
    const fileName = `${module === "members" ? "members" : "trainers"}-${new Date().toISOString().slice(0, 10)}`;
    setExporting(true);
    try {
      const ExcelJS = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet(module === "members" ? "Members" : "Trainers");
      worksheet.addRow(headers);
      worksheet.getRow(1).font = { bold: true };
      worksheet.addRows(rows);
      worksheet.columns.forEach((column, index) => {
        column.width = Math.max(headers[index].length + 2, 18);
      });
      const buffer = await workbook.xlsx.writeBuffer();
      downloadFile(
        new Blob([buffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `${fileName}.xlsx`,
      );
    } catch (exportError) {
      onExportError(exportError instanceof Error ? exportError.message : "Unable to export records.");
    } finally {
      setExporting(false);
    }
  }
  const canManage = admin || (role === "TRAINER" && ["training", "diets"].includes(module));
  const canDownloadReceipt = module === "payments" && (admin || role === "USER");
  const canCreate = canManage || (role === "TRAINER" && module === "members");
  const usesCreateDialog = admin || (role === "TRAINER" && module === "training");
  const attendanceTotals = module === "attendance" && admin
    ? {
        visits: records.length,
        members: new Set(records.map((row) => row.user?.id).filter(Boolean)).size,
        present: records.filter((row) => !row.checkedOutAt).length,
        averageMinutes: Math.round(
          records
            .filter((row) => typeof row.durationMinutes === "number")
            .reduce((total, row) => total + (row.durationMinutes ?? 0), 0) /
            Math.max(1, records.filter((row) => typeof row.durationMinutes === "number").length),
        ),
        qrVisits: records.filter((row) => row.attendanceMethod === "STATIC_QR").length,
        manualVisits: records.filter((row) => row.attendanceMethod === "MANUAL").length,
      }
    : null;
  const emptyText: Record<string, string> = {
    members: "Your member list is ready for its first name.",
    "trainer-management": "Add a trainer to manage training at your gym.",
    training: "No training plans here yet.",
    diets: "Diet guidance will show up here when it’s assigned.",
    attendance: "Your check-ins will appear here.",
    fees: "Create a fee structure to make membership costs clear.",
    payments: "No payment installments have been recorded yet.",
    offers: "There are no active offers to show right now.",
    equipment: "Equipment details will appear here.",
  };
  return (
    <div className="resource-layout">
      {canCreate && module !== "attendance" && !(usesCreateDialog && !editing) && (
        <section className="section-card editor-card">
          <div className="panel-title-row"><div><span className="card-kicker">{editing ? "EDIT RECORD" : "ADD TO YOUR GYM"}</span><h2>{editorTitle(module, Boolean(editing))}</h2></div>{editing && <button className="text-button" type="button" onClick={onCancelEdit}>Cancel edit</button>}</div>
          <form onSubmit={onSubmit} className="editor-form">
            {editorFields(module, members, trainers, fees, records, draft, onField, Boolean(editing), role, timeZone)}
            <button className="button button-primary" disabled={busy}>{busy ? "Saving..." : editing ? "Save changes" : submitLabel(module)}</button>
          </form>
        </section>
      )}
      {!admin && module === "attendance" && (
        <section className="checkin-card">
          <div className="checkin-stamp">◷</div>
          <div><span className="card-kicker">TODAY’S MOMENTUM</span><h2>Make today count.</h2><p>Check in once each gym day. Your gym’s local timezone sets the day.</p></div>
          <form onSubmit={onSubmit}><button className="button button-primary" disabled={busy}>{busy ? "Checking in..." : "Check in today"}</button></form>
        </section>
      )}
      {module === "attendance" && admin && attendanceRange && (
        <section className="section-card settings-card">
          <form className="panel-title-row attendance-range-form" onSubmit={attendanceRange.onSubmit}>
            <div><span className="card-kicker">MEMBER ATTENDANCE</span><h2>Choose date range</h2></div>
            <div className="attendance-range-fields">
              <label>
                From Date
                <input
                  type="date"
                  aria-label="Member attendance from date"
                  max={attendanceRange.maxDate}
                  required
                  value={attendanceRange.fromDate}
                  onChange={(event) => attendanceRange.onFromDateChange(event.target.value)}
                />
              </label>
              <label>
                To Date
                <input
                  type="date"
                  aria-label="Member attendance to date"
                  max={attendanceRange.maxDate}
                  required
                  value={attendanceRange.toDate}
                  onChange={(event) => attendanceRange.onToDateChange(event.target.value)}
                />
              </label>
              <button className="button button-primary" disabled={attendanceRange.loading}>View Attendance</button>
              <button className="button button-outline" type="button" disabled={attendanceRange.loading} onClick={attendanceRange.onRefresh}>Refresh</button>
            </div>
          </form>
          <small className="field-hint">Attendance dates follow your gym’s local timezone.</small>
        </section>
      )}
      {module === "payments" && role === "ADMIN" && (
        <div className="policy-callout"><span>i</span><p>Each full or partial payment is kept as a separate history record. The outstanding balance updates after every installment.</p></div>
      )}
      <section className="section-card records-card">
        <div className="panel-title-row">
          <div><span className="card-kicker">{admin ? "GYM RECORDS" : role === "TRAINER" ? "TRAINER WORKSPACE" : "YOUR RECORDS"}</span><h2>{recordHeading(module, records.length)}</h2></div>
          {usesCreateDialog && canCreate && module !== "attendance" && !editing ? (
            <button
              className="button button-primary"
              type="button"
              onClick={() => {
                onCancelEdit();
                setCreateDialogOpen(true);
              }}
            >
              ＋ {submitLabel(module)}
            </button>
          ) : !(searchable || memberManagement) ? <span className="record-count">{records.length} {records.length === 1 ? "record" : "records"}</span> : null}
        </div>
        {(searchable || memberManagement) && (
          <div className="platform-table-tools record-export-tools">
            {searchable && (
              <input
                className="platform-search-input"
                type="search"
                aria-label={module === "members" ? "Search members" : "Search trainers"}
                placeholder={module === "members"
                  ? "Search by name, ID, email, or status"
                  : "Search by name, trainer ID, email, contact, or status"}
                value={search}
                onChange={(event) => {
                  if (module === "members") setMemberSearch(event.target.value);
                  else setTrainerSearch(event.target.value);
                }}
              />
            )}
            <div className="record-export-actions">
              <span className="record-count">{sortedRecords.length} shown</span>
              <button
                className="button record-export-excel-button"
                type="button"
                disabled={exporting || sortedRecords.length === 0}
                aria-label={exporting ? "Preparing Excel export" : "Export to Excel"}
                aria-busy={exporting}
                title={exporting ? "Preparing Excel export" : "Export to Excel"}
                onClick={() => void exportRecords()}
              >
                <Image src="/icons/excel.svg" alt="" width={36} height={36} unoptimized />
                <span>Export</span>
              </button>
            </div>
          </div>
        )}
        {usesCreateDialog && canCreate && module !== "attendance" && (
          <dialog
            ref={createDialogRef}
            className="platform-modal-card resource-create-dialog"
            aria-labelledby="resource-create-dialog-title"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeCreateDialog();
            }}
            onCancel={(event) => {
              event.preventDefault();
              closeCreateDialog();
            }}
          >
            <header className="platform-modal-heading">
              <div>
                <span className="card-kicker">ADD TO YOUR GYM</span>
                <h2 id="resource-create-dialog-title">{editorTitle(module, false)}</h2>
                <p className="muted">Enter the details below to add this to your gym.</p>
              </div>
              <button className="platform-modal-close" type="button" onClick={closeCreateDialog} disabled={busy} aria-label="Close create form">×</button>
            </header>
            <form onSubmit={(event) => void submitCreateDialog(event)} className="editor-form">
              {editorFields(module, members, trainers, fees, records, draft, onField, false, role, timeZone)}
              <div className="resource-create-actions">
                <button className="button button-outline" type="button" onClick={closeCreateDialog} disabled={busy}>Cancel</button>
                <button className="button button-primary" disabled={busy}>{busy ? "Saving…" : submitLabel(module)}</button>
              </div>
            </form>
          </dialog>
        )}
        {filteredRecords.length === 0 ? (
          <div className="empty-state">
            <span className="empty-mark">◌</span>
            <strong>{searchable && records.length > 0 ? `No ${module === "members" ? "members" : "trainers"} found` : "Nothing to show just yet"}</strong>
            <p>{searchable && records.length > 0 ? "Try a different search." : emptyText[module]}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  {tableHeaders(module, role).map((header) => {
                    const dateSortField = dateSortableModule
                      ? header === "Created Date"
                        ? "createdAt"
                        : header === "Updated Date"
                          ? "updatedAt"
                          : null
                      : null;
                    const isSorted = dateSortField !== null && dateSort?.field === dateSortField;
                    const activeDirection = isSorted ? dateSort?.direction ?? null : null;
                    return (
                      <th
                        key={header}
                        aria-sort={
                          dateSortField
                            ? isSorted
                              ? activeDirection === "asc" ? "ascending" : "descending"
                              : "none"
                            : undefined
                        }
                      >
                        {dateSortField ? (
                          <button
                            className="date-sort-button"
                            type="button"
                            aria-label={`Sort by ${header}`}
                            onClick={() => toggleDateSort(dateSortField)}
                          >
                            {header}
                            <span aria-hidden="true">{activeDirection === "asc" ? " ↑" : activeDirection === "desc" ? " ↓" : " ↕"}</span>
                          </button>
                        ) : header}
                      </th>
                    );
                  })}
                  {(canManage || canDownloadReceipt) && <th className="actions-heading">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {sortedRecords.map((row) => (
                  <tr key={row.id}>
                    {tableCells(module, row, role, onUpdate, timeZone)}
                    {(canManage || canDownloadReceipt) && <td className="row-actions">
                      {module !== "attendance" && module !== "payments" && <button className="action-button" onClick={() => onEdit(row)}>Edit</button>}
                      {module === "members" && <button className={`action-button ${row.status === "ACTIVE" ? "action-warn" : ""}`} onClick={() => onUpdate(resource, row.id, { status: row.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })}>{row.status === "ACTIVE" ? "Suspend" : "Reactivate"}</button>}
                      {module === "trainer-management" && <button className={`action-button ${row.status === "ACTIVE" ? "action-warn" : ""}`} onClick={() => onUpdate(resource, row.id, { status: row.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })}>{row.status === "ACTIVE" ? "Suspend" : "Reactivate"}</button>}
                      {module === "members" && <button className="action-button" onClick={() => onViewMemberProfile(row)}>View profile</button>}
                      {module === "fees" && <button className="action-button" onClick={() => onUpdate(resource, row.id, { active: !row.active })}>{row.active ? "Deactivate" : "Activate"}</button>}
                      {module === "offers" && <button className="action-button" onClick={() => onUpdate(resource, row.id, { enabled: !row.enabled })}>{row.enabled ? "Disable" : "Enable"}</button>}
                      {canDownloadReceipt && <button className="action-button" onClick={() => onDownloadReceipt(row)}>Download Receipt</button>}
                      {["training", "diets", "attendance", "offers", "equipment"].includes(module) && <button className="action-button action-warn" onClick={() => onDelete(resource, row.id)}>Delete</button>}
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function TrainerAssignmentPanel({
  role,
  timeZone,
  refreshKey,
  onNotice,
  onError,
}: {
  role: "ADMIN" | "TRAINER";
  timeZone: string;
  refreshKey: number;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [members, setMembers] = useState<Row[]>([]);
  const [trainers, setTrainers] = useState<Row[]>([]);
  const [trainerId, setTrainerId] = useState("");
  const [memberId, setMemberId] = useState("");
  const [trainerIdForUser, setTrainerIdForUser] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [createdDateSort, setCreatedDateSort] = useState<"asc" | "desc" | null>(null);
  const admin = role === "ADMIN";
  const activeTrainers = trainers.filter((trainer) => trainer.status === "ACTIVE");
  const availableMembers = members.filter((member) => member.status === "ACTIVE" && !member.assignedTrainerId);
  const assignedMembers = members.filter((member) =>
    member.assignedTrainerId && (admin || member.assignedTrainerId === trainerIdForUser),
  );
  const sortedAssignedMembers = createdDateSort
    ? [...assignedMembers].sort((left, right) =>
        compareDateValues(left.createdAt, right.createdAt, createdDateSort),
      )
    : assignedMembers;

  const loadData = useCallback(async () => {
    const [assignmentResult, trainerResult] = await Promise.all([
      apiRequest<{ members: Row[]; trainerId: string | null }>("/api/trainer-assignments"),
      admin
        ? apiRequest<{ records: Row[] }>("/api/records/trainers")
        : Promise.resolve({ records: [] as Row[] }),
    ]);
    setMembers(assignmentResult.members);
    setMemberId((current) =>
      assignmentResult.members.some((member) => member.id === current && member.status === "ACTIVE" && !member.assignedTrainerId)
        ? current
        : "",
    );
    setTrainerIdForUser(assignmentResult.trainerId ?? "");
    if (admin) {
      setTrainers(trainerResult.records);
      setTrainerId((current) =>
        trainerResult.records.some((trainer) => trainer.id === current && trainer.status === "ACTIVE")
          ? current
          : String(trainerResult.records.find((trainer) => trainer.status === "ACTIVE")?.id ?? ""),
      );
    }
  }, [admin]);

  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(loadData)
      .catch((requestError: unknown) => {
        if (active) onError(requestError instanceof Error ? requestError.message : "Unable to load trainer assignments.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [loadData, onError, refreshKey]);

  async function assignMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selectedMemberId = memberId || availableMembers[0]?.id;
    const selectedTrainerId = admin ? trainerId : trainerIdForUser;
    if (!selectedMemberId) {
      onError("Select an active Member to assign.");
      return;
    }
    if (!selectedTrainerId) {
      onError("Select an active Trainer.");
      return;
    }

    setBusy(true);
    onError("");
    let saved = false;
    try {
      await apiRequest("/api/trainer-assignments", "POST", {
        memberId: selectedMemberId,
        ...(admin ? { trainerId: selectedTrainerId } : {}),
      });
      saved = true;
      setMemberId("");
      onNotice("Member assigned to Trainer.");
      await loadData();
    } catch (requestError) {
      onError(
        saved
          ? "Assignment saved, but the member list could not be refreshed."
          : requestError instanceof Error
            ? requestError.message
            : "Unable to assign this Member.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function unassignMember(member: Row) {
    setBusy(true);
    onError("");
    let removed = false;
    try {
      await apiRequest("/api/trainer-assignments", "DELETE", { memberId: member.id });
      removed = true;
      onNotice(`${member.name ?? "Member"} removed from the Trainer assignment.`);
      await loadData();
    } catch (requestError) {
      onError(
        removed
          ? "Assignment removed, but the member list could not be refreshed."
          : requestError instanceof Error
            ? requestError.message
            : "Unable to remove this assignment.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shift-management-layout">
      <section className="section-card editor-card">
        <div className="panel-title-row">
          <div>
            <span className="card-kicker">MEMBER ASSIGNMENT</span>
            <h2>Assign Trainer</h2>
            <p className="field-hint">
              Each Member can be assigned to one Trainer. Remove the current assignment before assigning a different Trainer.
            </p>
          </div>
        </div>
        <form className="editor-form" onSubmit={(event) => void assignMember(event)}>
          {admin && (
            <label className="field">
              <span>Trainer</span>
              <select
                required
                disabled={busy || loading || activeTrainers.length === 0}
                value={trainerId}
                onChange={(event) => setTrainerId(event.target.value)}
              >
                <option value="">Select an active Trainer</option>
                {activeTrainers.map((trainer) => (
                  <option key={trainer.id} value={trainer.id}>
                    {trainer.name ?? trainer.email ?? "Trainer"}{trainer.trainerCode ? ` · ${trainer.trainerCode}` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>Active Member</span>
            <select
              required
              disabled={busy || loading || availableMembers.length === 0}
              value={memberId}
              onChange={(event) => setMemberId(event.target.value)}
            >
              <option value="">{availableMembers.length ? "Select an unassigned Member" : "No unassigned active Members"}</option>
              {availableMembers.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name ?? member.email ?? "Member"}{member.memberCode ? ` · ${member.memberCode}` : ""}
                </option>
              ))}
            </select>
          </label>
          <button className="button button-primary" disabled={busy || loading || !availableMembers.length || (admin && !trainerId)}>
            {busy ? "Saving..." : "Assign Trainer"}
          </button>
        </form>
      </section>

      <section className="section-card records-card trainer-roster-card">
        <div className="panel-title-row">
          <div>
            <span className="card-kicker">{admin ? "TRAINER ROSTERS" : "MY ROSTER"}</span>
            <h2>{admin ? "Current assignments" : "My assigned Members"}</h2>
          </div>
        </div>
        {loading ? (
          <div className="empty-state">Loading assignments...</div>
        ) : assignedMembers.length === 0 ? (
          <div className="empty-state">
            <strong>No Members assigned yet</strong>
            <p>Assigned Members will appear here.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className={`data-table trainer-roster-table${admin ? " trainer-roster-admin-table" : ""}`}>
              <thead>
                <tr>
                  <th>Member</th>
                  <th
                    aria-sort={
                      createdDateSort === "asc"
                        ? "ascending"
                        : createdDateSort === "desc"
                          ? "descending"
                          : "none"
                    }
                  >
                    <button
                      className="date-sort-button"
                      type="button"
                      aria-label="Sort by Created Date"
                      onClick={() => setCreatedDateSort((current) => current === "asc" ? "desc" : "asc")}
                    >
                      Created Date
                      <span aria-hidden="true">{createdDateSort === "asc" ? " ↑" : createdDateSort === "desc" ? " ↓" : " ↕"}</span>
                    </button>
                  </th>
                  {admin && <th>Trainer</th>}
                  <th>Status</th>
                  <th className="actions-heading">Action</th>
                </tr>
              </thead>
              <tbody>
                {sortedAssignedMembers.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <strong className="cell-title">{member.name ?? "Member"}</strong>
                      {member.memberCode && <small className="cell-subtitle">{member.memberCode}</small>}
                    </td>
                    <td>{formatDate(member.createdAt, timeZone)}</td>
                    {admin && <td>{member.assignedTrainer?.name ?? "—"}</td>}
                    <td>
                      <span className={`status-pill ${member.status === "ACTIVE" ? "status-good" : "status-muted"}`}>
                        <i />{humanize(member.status ?? "ACTIVE")}
                      </span>
                    </td>
                    <td className="row-actions">
                      <button className="action-button action-warn" type="button" disabled={busy} onClick={() => void unassignMember(member)}>
                        Unassign
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function MemberShiftSchedulePanel({
  timeZone,
  onError,
}: {
  timeZone: string;
  onError: (message: string) => void;
}) {
  const [memberShifts, setMemberShifts] = useState<MemberShiftPortalRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(() => apiRequest<{ shifts: MemberShiftPortalRecord[] }>("/api/member-shifts"))
      .then((memberResult) => {
        if (active) {
          setMemberShifts(memberResult.shifts);
        }
      })
      .catch((requestError: unknown) => {
        if (active) onError(requestError instanceof Error ? requestError.message : "Unable to load your assigned shifts.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [onError]);

  const shifts = memberShifts.map((shift) => ({
      ...shift,
      kind: "Member shift",
      managerLabel: "Created by",
      managerName: shift.createdBy.name,
      managerDetail: humanize(shift.createdBy.role),
    }));

  return (
    <section className="section-card member-shift-panel">
      <div className="panel-title-row">
        <div><span className="card-kicker">MY SCHEDULE</span><h2>Assigned shifts</h2></div>
        <span className="field-hint">Times use your gym timezone ({timeZone}).</span>
      </div>
      {loading ? (
        <div className="empty-state">Loading your shifts...</div>
      ) : shifts.length === 0 ? (
        <div className="empty-state">
          <strong>No shifts assigned yet</strong>
          <p>Your assigned shift schedule will appear here.</p>
        </div>
      ) : (
        <div className="shift-list">
          {shifts.map((shift) => (
            <article className="section-card shift-card" key={shift.id}>
              <div className="panel-title-row">
                <div><span className="card-kicker">{shift.kind.toUpperCase()}</span><h3>{shift.name}</h3></div>
                <span className={`status-pill ${shift.active ? "status-good" : "status-muted"}`}>
                  <i />{shift.active ? "Active" : "Inactive"}
                </span>
              </div>
              <dl className="member-shift-details">
                <div>
                  <dt>{shift.managerLabel}</dt>
                  <dd>{shift.managerName}{shift.managerDetail ? ` · ${shift.managerDetail}` : ""}</dd>
                </div>
                <div>
                  <dt>Schedule</dt>
                  <dd>{shiftScheduleText(shift)}</dd>
                </div>
              </dl>
              {shift.notes && <p className="shift-notes">{shift.notes}</p>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function MemberShiftManagementPanel({
  timeZone,
  onNotice,
  onError,
}: {
  timeZone: string;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [shifts, setShifts] = useState<MemberShiftRecord[]>([]);
  const [members, setMembers] = useState<Row[]>([]);
  const [draft, setDraft] = useState<MemberShiftDraft>(emptyMemberShiftDraft);
  const [editing, setEditing] = useState<MemberShiftRecord | null>(null);
  const [assignmentDrafts, setAssignmentDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
  const shiftDialogRef = useRef<HTMLDialogElement>(null);
  const activeMembers = members.filter((member) => !member.status || member.status === "ACTIVE");
  const allWeekdaysSelected = shiftWeekdays.every((day) => draft.weekdays.includes(day.value));

  useEffect(() => {
    const dialog = shiftDialogRef.current;
    if (!dialog) return;
    if (shiftDialogOpen && !dialog.open) dialog.showModal();
    else if (!shiftDialogOpen && dialog.open) dialog.close();
  }, [shiftDialogOpen]);

  const loadData = useCallback(async () => {
    const [shiftResult, memberResult] = await Promise.all([
      apiRequest<{ shifts: MemberShiftRecord[] }>("/api/member-shifts"),
      apiRequest<{ records: Row[] }>("/api/records/members"),
    ]);
    setShifts(shiftResult.shifts);
    setMembers(memberResult.records);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(loadData)
      .catch((requestError: unknown) => {
        if (active) onError(requestError instanceof Error ? requestError.message : "Unable to load member shifts.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [loadData, onError]);

  async function saveMemberShift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    onError("");
    try {
      await apiRequest(
        editing ? `/api/member-shifts/${editing.id}` : "/api/member-shifts",
        editing ? "PATCH" : "POST",
        {
          ...draft,
          scheduledDate: draft.scheduledDate || null,
          weekdays: shiftWeekdays
            .map((day) => day.value)
            .filter((day) => draft.weekdays.includes(day)),
        },
      );
      setShiftDialogOpen(false);
      onNotice(editing ? "Member shift updated." : "Member shift created.");
      setDraft(emptyMemberShiftDraft);
      setEditing(null);
      await loadData();
    } catch (requestError) {
      onError(requestError instanceof Error ? requestError.message : "Unable to save this member shift.");
    } finally {
      setBusy(false);
    }
  }

  function editMemberShift(shift: MemberShiftRecord) {
    setEditing(shift);
    setDraft({
      name: shift.name,
      startTime: shift.startTime,
      endTime: shift.endTime,
      scheduledDate: shift.scheduledDate ?? "",
      weekdays: [...shift.weekdays],
      notes: shift.notes,
    });
    setShiftDialogOpen(true);
  }

  function closeShiftDialog() {
    if (busy) return;
    setShiftDialogOpen(false);
    setEditing(null);
    setDraft(emptyMemberShiftDraft);
  }

  async function setMemberShiftActive(shift: MemberShiftRecord) {
    setBusy(true);
    onError("");
    try {
      await apiRequest(`/api/member-shifts/${shift.id}`, "PATCH", { active: !shift.active });
      onNotice(shift.active ? "Member shift deactivated." : "Member shift activated.");
      await loadData();
    } catch (requestError) {
      onError(requestError instanceof Error ? requestError.message : "Unable to update this member shift.");
    } finally {
      setBusy(false);
    }
  }

  async function assignMember(shift: MemberShiftRecord) {
    const memberId = assignmentDrafts[shift.id];
    if (!memberId) return;
    setBusy(true);
    onError("");
    try {
      await apiRequest(`/api/member-shifts/${shift.id}/members`, "POST", { memberId });
      setAssignmentDrafts((current) => ({ ...current, [shift.id]: "" }));
      onNotice("Member assigned to shift.");
      await loadData();
    } catch (requestError) {
      onError(requestError instanceof Error ? requestError.message : "Unable to assign this member.");
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(shift: MemberShiftRecord, member: MemberShiftRecord["assignments"][number]["member"]) {
    setBusy(true);
    onError("");
    try {
      await apiRequest(`/api/member-shifts/${shift.id}/members`, "DELETE", { memberId: member.id });
      onNotice(`${member.name} removed from member shift.`);
      await loadData();
    } catch (requestError) {
      onError(requestError instanceof Error ? requestError.message : "Unable to remove this member.");
    } finally {
      setBusy(false);
    }
  }

  const memberShiftFormFields = (
    <>
      <label className="field field-span">
        <span>Shift name <small className="shift-field-meta">Required</small></span>
        <input required minLength={2} maxLength={100} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Morning strength" />
      </label>
      <label className="field">
        <span>Start time</span>
        <input type="time" required value={draft.startTime} onChange={(event) => setDraft({ ...draft, startTime: event.target.value })} />
      </label>
      <label className="field">
        <span>End time</span>
        <input type="time" required value={draft.endTime} onChange={(event) => setDraft({ ...draft, endTime: event.target.value })} />
      </label>
      <label className="field field-span">
        <span>Specific date <small className="shift-field-meta">Optional</small></span>
        <input type="date" value={draft.scheduledDate} onChange={(event) => setDraft({ ...draft, scheduledDate: event.target.value })} />
      </label>
      <fieldset className="shift-repeat-field field-span">
        <legend>Repeat on <small className="shift-field-meta">Optional</small></legend>
        <p>Select the days this shift should repeat. Leave them unselected if it does not repeat weekly.</p>
        <div className="shift-weekday-grid">
          <label className="shift-weekday-option shift-weekday-all">
            <input
              type="checkbox"
              checked={allWeekdaysSelected}
              onChange={(event) => setDraft({
                ...draft,
                weekdays: event.target.checked ? shiftWeekdays.map((day) => day.value) : [],
              })}
            />
            <span>All Days</span>
          </label>
          {shiftWeekdays.map((day) => (
            <label className="shift-weekday-option" key={day.value}>
              <input
                type="checkbox"
                checked={draft.weekdays.includes(day.value)}
                onChange={(event) => setDraft({
                  ...draft,
                  weekdays: event.target.checked
                    ? [...draft.weekdays, day.value]
                    : draft.weekdays.filter((weekday) => weekday !== day.value),
                })}
              />
              <span>{day.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field field-span">
        <span>Notes <small className="shift-field-meta">Optional</small></span>
        <textarea maxLength={2000} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} placeholder="Add any details for this shift." />
      </label>
    </>
  );

  return (
    <div className="shift-management-layout">
      {!editing && (
        <section className="section-card editor-card">
          <div className="panel-title-row">
            <div>
              <span className="card-kicker">MEMBER SHIFTS</span>
              <h2>Manage member schedules</h2>
              <p className="field-hint">Shift times use the gym timezone ({timeZone}).</p>
            </div>
            <button className="button button-primary" type="button" onClick={() => {
              setEditing(null);
              setDraft(emptyMemberShiftDraft);
              setShiftDialogOpen(true);
            }}>
              Create member shift
            </button>
          </div>
        </section>
      )}
      <dialog
        ref={shiftDialogRef}
        className="platform-modal-card resource-create-dialog shift-create-dialog"
        aria-labelledby="member-shift-dialog-title"
        aria-describedby="member-shift-dialog-description"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeShiftDialog();
        }}
        onCancel={(event) => {
          event.preventDefault();
          closeShiftDialog();
        }}
      >
        <header className="platform-modal-heading shift-dialog-heading">
          <div className="shift-dialog-heading-copy">
            <span className="shift-dialog-icon" aria-hidden="true">◷</span>
            <div>
              <span className="card-kicker">{editing ? "EDIT MEMBER SHIFT" : "SCHEDULE SETUP"}</span>
              <h2 id="member-shift-dialog-title">{editing ? "Update shift details" : "Create a member shift"}</h2>
              <p id="member-shift-dialog-description">{editing
                ? "Update the schedule details below. Current member assignments will stay in place."
                : "Set the timing and repeat days. You can assign members after saving."}</p>
            </div>
          </div>
          <button className="platform-modal-close" type="button" onClick={closeShiftDialog} disabled={busy} aria-label="Close member shift form">×</button>
        </header>
        <div className="shift-timezone-banner">
          <span className="shift-timezone-icon" aria-hidden="true">◷</span>
          <div><strong>Gym timezone</strong><small>Shift start and end times use your gym’s local time.</small></div>
          <span className="shift-timezone-value">{timeZone}</span>
        </div>
        <form className="editor-form shift-dialog-form" onSubmit={(event) => void saveMemberShift(event)}>
          <div className="shift-form-intro field-span">
            <span className="card-kicker">SHIFT DETAILS</span>
            <p>Give the schedule a recognizable name and choose when it takes place.</p>
          </div>
          {memberShiftFormFields}
          <div className="resource-create-actions">
            <button className="button button-outline" type="button" onClick={closeShiftDialog} disabled={busy}>Cancel</button>
            <button className="button button-primary" disabled={busy}>
              {busy ? "Saving..." : editing ? "Save changes" : "Create member shift"}
            </button>
          </div>
        </form>
      </dialog>

      <section className="shift-list">
        {loading ? (
          <div className="empty-state">Loading member shifts...</div>
        ) : shifts.length === 0 ? (
          <div className="empty-state">
            <strong>No member shifts created yet</strong>
            <p>Create a shift, then assign active Members from your gym.</p>
          </div>
        ) : shifts.map((shift) => {
          const assignedIds = new Set(shift.assignments.map((assignment) => assignment.memberId));
          const availableMembers = activeMembers.filter((member) => !assignedIds.has(member.id));
          return (
            <section className="section-card shift-card" key={shift.id}>
              <header className="shift-card-header">
                <div className="shift-card-title">
                  <span className="shift-card-icon" aria-hidden="true">◷</span>
                  <div className="shift-card-title-copy">
                    <span className="card-kicker">MEMBER SHIFT</span>
                    <h2>{shift.name}</h2>
                    <p>Created by <strong>{shift.createdBy.name}</strong><span> · {humanize(shift.createdBy.role)}</span></p>
                  </div>
                </div>
                <div className="shift-management-actions">
                  <span className={`status-pill ${shift.active ? "status-good" : "status-muted"}`}><i />{shift.active ? "Active" : "Inactive"}</span>
                  <button className="action-button" type="button" onClick={() => editMemberShift(shift)}>Edit</button>
                  <button className="action-button" type="button" disabled={busy} onClick={() => void setMemberShiftActive(shift)}>{shift.active ? "Deactivate" : "Activate"}</button>
                </div>
              </header>
              <dl className="shift-schedule-grid" aria-label="Shift schedule details">
                <div className="shift-schedule-item">
                  <dt>TIME</dt>
                  <dd>
                    <span>{shift.startTime}–{shift.endTime}</span>
                    <small>Gym time · {timeZone}</small>
                    {shift.endTime < shift.startTime && <small className="shift-overnight-note">Ends next day</small>}
                  </dd>
                </div>
                <div className="shift-schedule-item shift-days-item">
                  <dt>WEEKLY DAYS</dt>
                  <dd>
                    <div className="shift-day-list">
                      {shift.weekdays.length > 0
                        ? shiftWeekdays
                          .filter((day) => shift.weekdays.includes(day.value))
                          .map((day) => <span className="shift-day-chip" key={day.value}>{day.label}</span>)
                        : <span className="shift-day-empty">No weekly repeat</span>}
                    </div>
                    <small>{shift.weekdays.length === 7 ? "Every day" : shift.weekdays.length > 0 ? "Repeats weekly" : "No fixed days selected"}</small>
                  </dd>
                </div>
                <div className="shift-schedule-item">
                  <dt>SPECIFIC DATE</dt>
                  <dd>
                    <span>{shift.scheduledDate ? formatAttendanceDate(shift.scheduledDate) : "No date set"}</span>
                    <small>{shift.scheduledDate ? "Gym calendar date" : "No date-specific schedule"}</small>
                  </dd>
                </div>
              </dl>
              {shift.notes && (
                <div className="shift-notes-panel">
                  <span className="card-kicker">SHIFT NOTES</span>
                  <p>{shift.notes}</p>
                </div>
              )}
              <section className="shift-members-section" aria-label={`Members assigned to ${shift.name}`}>
                <div className="shift-members-heading">
                  <div>
                    <span className="card-kicker">MEMBERS</span>
                    <h3>Assigned members</h3>
                  </div>
                  <span className="shift-member-count">{shift.assignments.length} assigned</span>
                </div>
                <form className="shift-assignment-controls" onSubmit={(event) => { event.preventDefault(); void assignMember(shift); }}>
                  <label className="field">
                    <span>Add an active member</span>
                    <select
                      required
                      disabled={busy || !shift.active || availableMembers.length === 0}
                      value={assignmentDrafts[shift.id] ?? ""}
                      onChange={(event) => setAssignmentDrafts((current) => ({ ...current, [shift.id]: event.target.value }))}
                    >
                      <option value="">{!shift.active
                        ? "Activate this shift to assign members"
                        : availableMembers.length
                          ? "Choose a member"
                          : "No unassigned active members"}</option>
                      {availableMembers.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name ?? member.email ?? "Member"}{member.memberCode ? ` · ${member.memberCode}` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="button button-outline" disabled={busy || !shift.active || availableMembers.length === 0}>
                    {busy ? "Saving..." : "Assign member"}
                  </button>
                </form>
                <p className="shift-assignment-hint">Members can only belong to one active shift. Remove their current assignment before assigning them here.</p>
                {shift.assignments.length === 0 ? (
                  <div className="shift-empty-members">
                    <span aria-hidden="true">◎</span>
                    <div><strong>No members assigned yet</strong><p>Choose an active member above to add them to this shift.</p></div>
                  </div>
                ) : (
                  <ul className="shift-assignment-list">
                    {shift.assignments.map((assignment) => (
                      <li key={assignment.id}>
                        <span className="shift-member-avatar" aria-hidden="true">{initials(assignment.member.name)}</span>
                        <span className="shift-member-copy">
                          <strong>{assignment.member.name}</strong>
                          <small>{assignment.member.memberCode ? `Member ID · ${assignment.member.memberCode}` : "Member"}</small>
                          {assignment.member.status !== "ACTIVE" && <small className="shift-member-inactive">Inactive member</small>}
                        </span>
                        <button
                          className="action-button action-warn"
                          type="button"
                          disabled={busy}
                          aria-label={`Remove ${assignment.member.name} from this shift`}
                          onClick={() => void removeMember(shift, assignment.member)}
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </section>
          );
        })}
      </section>
    </div>
  );
}

function shiftScheduleText(shift: Pick<ShiftRecord, "scheduledDate" | "weekdays" | "startTime" | "endTime">): string {
  const schedule = [
    shift.scheduledDate ? `Date ${shift.scheduledDate}` : "",
    shift.weekdays.length ? shift.weekdays.map(humanize).join(", ") : "",
  ].filter(Boolean).join(" · ") || "Flexible schedule";
  const overnight = shift.endTime < shift.startTime ? " (+1 day)" : "";
  return `${schedule} · ${shift.startTime}–${shift.endTime}${overnight}`;
}

function attendanceDateForTimeZone(timeZone: string): string {
  return calendarDateForTimeZone(new Date(), timeZone);
}

function attendanceMinutes(
  record: AttendanceSessionRecord,
  activeAttendanceId: string | null,
  now: number,
): number {
  const start = new Date(record.checkedInAt).getTime();
  const end = record.checkedOutAt
    ? new Date(record.checkedOutAt).getTime()
    : record.id === activeAttendanceId
      ? now
      : start;
  return Math.max(0, Math.round((end - start) / 60_000));
}

function formatAttendanceDuration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

function AdminMemberAttendancePanel({
  members,
  onRefresh,
}: {
  members: Row[];
  onRefresh: () => Promise<void>;
}) {
  const activeMembers = useMemo(
    () => members.filter((member) => member.status === "ACTIVE"),
    [members],
  );
  const [manualAttendanceEnabled, setManualAttendanceEnabled] = useState<boolean | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest<{ settings: { manualAttendanceEnabled: boolean } }>("/api/attendance/settings")
      .then(({ settings }) => {
        if (active) setManualAttendanceEnabled(settings.manualAttendanceEnabled);
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : "Unable to load attendance settings.");
        }
      });
    return () => { active = false; };
  }, []);

  async function recordMemberCheckIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMemberId) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await apiRequest("/api/attendance/manual", "POST", {
        action: "check-in",
        memberId: selectedMemberId,
      }, { "Idempotency-Key": crypto.randomUUID() });
      const memberName = activeMembers.find((member) => member.id === selectedMemberId)?.name ?? "Member";
      setSelectedMemberId("");
      setNotice(`${memberName} checked in.`);
      await onRefresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to record member check-in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="resource-layout">
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      <section className="section-card editor-card">
        <div className="panel-title-row">
          <div><span className="card-kicker">ADD TO YOUR GYM</span><h2>Record a member check-in</h2></div>
        </div>
        {manualAttendanceEnabled === false && <p className="muted">Manual check-in is disabled. Members can use QR check-in if it is enabled in Attendance settings.</p>}
        {activeMembers.length === 0 ? (
          <div className="empty-state"><strong>No active members available</strong><p>Create or reactivate a member account before recording attendance.</p></div>
        ) : (
          <form className="editor-form" onSubmit={(event) => void recordMemberCheckIn(event)}>
            <label className="field field-span">
              <span>Member <b aria-label="Required">*</b></span>
              <select required value={selectedMemberId} onChange={(event) => setSelectedMemberId(event.target.value)}>
                <option value="">Choose a member</option>
                {activeMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name ?? member.email ?? "Member"}{member.memberCode ? ` · ${member.memberCode}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <button className="button button-primary" disabled={busy || !selectedMemberId || manualAttendanceEnabled !== true}>
              {busy ? "Recording check-in..." : "Record check-in"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

function AdminTrainerAttendancePanel({ principal, trainers }: { principal: Principal; trainers: Row[] }) {
  const timeZone = principal.gymTimezone ?? DEFAULT_TIME_ZONE;
  const today = attendanceDateForTimeZone(timeZone);
  const monthStart = `${today.slice(0, 7)}-01`;
  const [fromDate, setFromDate] = useState(monthStart);
  const [toDate, setToDate] = useState(today);
  const [appliedFromDate, setAppliedFromDate] = useState(monthStart);
  const [appliedToDate, setAppliedToDate] = useState(today);
  const [data, setData] = useState<AdminTrainerAttendanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [now, setNow] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedTrainerId, setSelectedTrainerId] = useState("");

  const loadAttendance = useCallback(async () => {
    const query = `from=${encodeURIComponent(appliedFromDate)}&to=${encodeURIComponent(appliedToDate)}`;
    return apiRequest<AdminTrainerAttendanceData>(`/api/gym/trainer-attendance?${query}`);
  }, [appliedFromDate, appliedToDate]);

  useEffect(() => {
    let active = true;
    loadAttendance()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : "Unable to load trainer attendance.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [loadAttendance]);

  const hasOpenAttendance = data?.records.some((record) => !record.checkedOutAt) ?? false;
  useEffect(() => {
    if (!hasOpenAttendance) return;
    const initialUpdate = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      window.clearTimeout(initialUpdate);
      window.clearInterval(timer);
    };
  }, [hasOpenAttendance]);

  function applyDateRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (fromDate > toDate) {
      setError("Start date must be on or before end date.");
      return;
    }
    setError("");
    if (fromDate === appliedFromDate && toDate === appliedToDate) {
      void refresh();
      return;
    }
    setLoading(true);
    setData(null);
    setAppliedFromDate(fromDate);
    setAppliedToDate(toDate);
  }

  async function refresh() {
    setError("");
    setLoading(true);
    setData(null);
    try {
      setData(await loadAttendance());
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to refresh trainer attendance.");
    } finally {
      setLoading(false);
    }
  }

  async function recordTrainerCheckIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTrainerId) return;
    setError("");
    setNotice("");
    setCheckInBusy(true);
    try {
      await apiRequest("/api/gym/trainer-attendance", "POST", { trainerId: selectedTrainerId });
      setNow(Date.now());
      const trainerName = trainers.find((trainer) => trainer.id === selectedTrainerId)?.name ?? "Trainer";
      if (appliedFromDate <= today && today <= appliedToDate) {
        setNotice(`${trainerName} checked in.`);
        await refresh();
      } else {
        setNotice(`${trainerName} checked in. Choose a date range that includes ${formatAttendanceDate(today)} to view the record.`);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to record trainer check-in.");
    } finally {
      setCheckInBusy(false);
    }
  }

  return (
    <div className="resource-layout">
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      <section className="section-card editor-card">
        <div className="panel-title-row">
          <div><span className="card-kicker">ADD TO YOUR GYM</span><h2>Record a trainer check-in</h2></div>
        </div>
        {data && !data.manualAttendanceEnabled && <p className="muted">Manual check-in is disabled. Trainers can use QR check-in if it is enabled in Attendance settings.</p>}
        {trainers.length === 0 ? (
          <div className="empty-state"><strong>No active trainers available</strong><p>Create or reactivate a trainer account before recording attendance.</p></div>
        ) : (
          <form className="editor-form" onSubmit={(event) => void recordTrainerCheckIn(event)}>
            <label className="field field-span">
              <span>Trainer <b aria-label="Required">*</b></span>
              <select required value={selectedTrainerId} onChange={(event) => setSelectedTrainerId(event.target.value)}>
                <option value="">Choose a trainer</option>
                {trainers.map((trainer) => (
                  <option key={trainer.id} value={trainer.id}>{trainer.name ?? trainer.email ?? "Trainer"}</option>
                ))}
              </select>
            </label>
            <button className="button button-primary" disabled={checkInBusy || !selectedTrainerId || !data?.manualAttendanceEnabled}>
              {checkInBusy ? "Recording check-in..." : "Record check-in"}
            </button>
          </form>
        )}
      </section>
      <section className="section-card settings-card">
        <form className="panel-title-row attendance-range-form" onSubmit={applyDateRange}>
          <div><span className="card-kicker">TRAINER ATTENDANCE</span><h2>Choose date range</h2></div>
          <div className="attendance-range-fields">
            <label>
              From Date
              <input type="date" aria-label="From Date" max={today} required value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            </label>
            <label>
              To Date
              <input type="date" aria-label="To Date" max={today} required value={toDate} onChange={(event) => setToDate(event.target.value)} />
            </label>
            <button className="button button-primary" disabled={loading}>View Attendance</button>
            <button className="button button-outline" type="button" disabled={loading} onClick={() => void refresh()}>Refresh</button>
          </div>
        </form>
        <small className="field-hint">Attendance dates follow {principal.gymName ?? "your gym"}’s local timezone.</small>
      </section>

      <section className="section-card records-card">
        <div className="panel-title-row">
          <div><span className="card-kicker">TRAINER RECORDS</span><h2>{formatAttendanceDate(appliedFromDate)} – {formatAttendanceDate(appliedToDate)}</h2></div>
          {!loading && <span className="record-count">{data?.records.length ?? 0} records</span>}
        </div>
        {loading ? (
          <div className="empty-state"><span className="spinner" /> Loading trainer attendance…</div>
        ) : !data ? (
          <div className="empty-state"><strong>Trainer attendance is unavailable</strong><p>Try refreshing the selected date range.</p></div>
        ) : data.records.length === 0 ? (
          <div className="empty-state"><strong>No trainer attendance recorded</strong><p>Trainer check-in and checkout records for this date range will appear here.</p></div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Trainer</th><th>Trainer ID</th><th>Gym date</th><th>Checked in</th><th>Checked out</th><th>Method</th><th>Working hours</th></tr></thead>
                <tbody>
                  {data.records.map((record) => (
                    <tr key={record.id}>
                      <td><strong>{record.trainer.name}</strong><small>{record.trainer.email}</small></td>
                      <td>{record.trainer.trainerCode}</td>
                      <td>{formatAttendanceDate(record.localDate)}</td>
                      <td>{formatDateTimeForTimeZone(record.checkedInAt, timeZone)}</td>
                      <td>{record.checkedOutAt ? formatDateTimeForTimeZone(record.checkedOutAt, timeZone) : <span className="status-pill status-good"><i />In progress</span>}</td>
                      <td>{record.attendanceMethod === "STATIC_QR" ? "QR" : "Manual"}</td>
                      <td>{formatAttendanceDuration(attendanceMinutes(record, record.checkedOutAt ? null : record.id, now))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.hasMore && <p className="field-hint">Showing the 500 most recent records. Narrow the date range to see older attendance.</p>}
          </>
        )}
      </section>
    </div>
  );
}

function TrainerAttendancePanel({
  principal,
  onScanQr,
}: {
  principal: Principal;
  onScanQr: () => void;
}) {
  return <PersonalAttendancePanel principal={principal} apiPath="/api/trainer/attendance" onScanQr={onScanQr} />;
}

function MemberAttendancePanel({ principal }: { principal: Principal }) {
  return <PersonalAttendancePanel principal={principal} apiPath="/api/member/attendance" />;
}

function PersonalAttendancePanel({
  principal,
  apiPath,
  onScanQr,
}: {
  principal: Principal;
  apiPath: string;
  onScanQr?: () => void;
}) {
  const timeZone = principal.gymTimezone ?? DEFAULT_TIME_ZONE;
  const today = attendanceDateForTimeZone(timeZone);
  const [fromDate, setFromDate] = useState(`${today.slice(0, 7)}-01`);
  const [toDate, setToDate] = useState(today);
  const [appliedFromDate, setAppliedFromDate] = useState(`${today.slice(0, 7)}-01`);
  const [appliedToDate, setAppliedToDate] = useState(today);
  const [summaryVisible, setSummaryVisible] = useState(false);
  const [data, setData] = useState<PersonalAttendanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const openAttendanceId = data?.openAttendance?.id;

  const loadAttendance = useCallback(async () => {
    return apiRequest<PersonalAttendanceData>(
      `${apiPath}?from=${encodeURIComponent(appliedFromDate)}&to=${encodeURIComponent(appliedToDate)}`,
    );
  }, [apiPath, appliedFromDate, appliedToDate]);

  useEffect(() => {
    let active = true;
    loadAttendance()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : "Unable to load attendance.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [loadAttendance]);

  useEffect(() => {
    if (!openAttendanceId) return;
    const initialUpdate = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      window.clearTimeout(initialUpdate);
      window.clearInterval(timer);
    };
  }, [openAttendanceId]);

  function applyDateRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (fromDate > toDate) {
      setError("Start date must be on or before end date.");
      return;
    }
    setError("");
    setSummaryVisible(true);
    if (fromDate === appliedFromDate && toDate === appliedToDate) {
      if (data?.from !== fromDate || data.to !== toDate) void refresh();
      return;
    }
    setAppliedFromDate(fromDate);
    setAppliedToDate(toDate);
    setLoading(true);
  }

  async function refresh() {
    setLoading(true);
    try {
      setData(await loadAttendance());
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to refresh attendance.");
    } finally {
      setLoading(false);
    }
  }

  async function checkOut() {
    if (!data?.openAttendance) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(
        `${apiPath}/${encodeURIComponent(data.openAttendance.id)}`,
        "PATCH",
        {},
      );
      setNotice("You are checked out.");
      setNow(Date.now());
      setError("");
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to check out.");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function checkIn() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(apiPath, "POST", {}, { "Idempotency-Key": crypto.randomUUID() });
      setNotice("You are checked in.");
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to check in.");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const dataMatchesRange = data?.from === appliedFromDate && data.to === appliedToDate;
  const rangeRecords = dataMatchesRange ? data.records : [];
  const daysPresent = new Set(rangeRecords.map((record) => record.localDate)).size;
  const workingMinutes = rangeRecords.reduce(
    (total, record) => total + attendanceMinutes(record, data?.openAttendance?.id ?? null, now),
    0,
  );
  const checkedInStatus = data?.openAttendance
    ? "Checked in"
    : data?.todayAttendance
    ? data.todayAttendance.checkedOutAt ? "Completed" : "Checked in"
    : "Not checked in";

  return (
    <div className="resource-layout">
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      <section className="section-card settings-card">
        <div className="panel-title-row">
          <div><span className="card-kicker">DAILY ATTENDANCE · {data?.today ?? "GYM LOCAL DATE"}</span><h2>Today’s attendance</h2></div>
          <span className={`status-pill ${data?.todayAttendance ? "status-good" : "status-muted"}`}><i />{checkedInStatus}</span>
        </div>
        {data?.openAttendance && (
          <p className="muted">
            Open shift started {formatDateTimeForTimeZone(data.openAttendance.checkedInAt, timeZone)}
            {data.openAttendance.localDate !== data.today ? ` · ${data.openAttendance.localDate}` : ""}.
          </p>
        )}
        {!data?.openAttendance && data?.todayAttendance?.checkedOutAt && (
          <p className="muted">You checked out at {formatDateTimeForTimeZone(data.todayAttendance.checkedOutAt, timeZone)}.</p>
        )}
        <div className="form-actions">
          {data?.openAttendance ? (
            <button className="button button-primary" type="button" disabled={busy || loading || !data} onClick={() => void checkOut()}>
              {busy ? "Checking out..." : "Check out"}
            </button>
          ) : (
            <>
              {data?.manualAttendanceEnabled && (
                <button className="button button-primary" type="button" disabled={busy || loading || !data} onClick={() => void checkIn()}>
                  {busy ? "Checking in..." : "Manual check-in"}
                </button>
              )}
              {data?.staticQrEnabled && <p className="field-hint">Or scan the QR attendance code displayed at your gym entrance.</p>}
              {onScanQr && data?.staticQrEnabled && !data.openAttendance && (
                <button
                  className="button button-outline"
                  type="button"
                  disabled={busy || loading || !data}
                  onClick={onScanQr}
                >
                  Scan attendance QR
                </button>
              )}
              {!data?.manualAttendanceEnabled && !data?.staticQrEnabled && <p className="field-hint">Attendance check-in is currently unavailable. Please contact your gym.</p>}
            </>
          )}
          <button className="button button-outline" type="button" disabled={busy || loading} onClick={() => void refresh()}>
            Refresh attendance
          </button>
        </div>
        <small className="field-hint">Attendance dates follow {principal.gymName ?? "your gym"}’s local timezone.</small>
      </section>

      <section className="section-card settings-card">
        <form className="panel-title-row attendance-range-form" onSubmit={applyDateRange}>
          <div><span className="card-kicker">ATTENDANCE SUMMARY</span><h2>Choose date range</h2></div>
          <div className="attendance-range-fields">
            <label>
              From Date
              <input
                type="date"
                aria-label="From Date"
                max={today}
                required
                value={fromDate}
                onChange={(event) => {
                  setFromDate(event.target.value);
                  setSummaryVisible(false);
                }}
              />
            </label>
            <label>
              To Date
              <input
                type="date"
                aria-label="To Date"
                max={today}
                required
                value={toDate}
                onChange={(event) => {
                  setToDate(event.target.value);
                  setSummaryVisible(false);
                }}
              />
            </label>
            <button className="button button-outline" type="submit" disabled={loading || busy || !fromDate || !toDate}>
              View Summary
            </button>
          </div>
        </form>
        {summaryVisible && loading && (
          <div className="empty-state"><span className="spinner" /> Generating attendance summary…</div>
        )}
        {summaryVisible && !loading && dataMatchesRange && (
          <div className="stat-grid">
            <StatCard label="Days present" value={daysPresent} note={`${formatAttendanceDate(appliedFromDate)} – ${formatAttendanceDate(appliedToDate)}`} icon="◷" tone="blue" />
            <StatCard label="Working hours" value={formatAttendanceDuration(workingMinutes)} note="Based on check-in and checkout times" icon="↗" tone="green" />
          </div>
        )}
      </section>

      <section className="section-card records-card">
        <div className="panel-title-row">
          <div><span className="card-kicker">ATTENDANCE HISTORY</span><h2>{formatAttendanceDate(appliedFromDate)} – {formatAttendanceDate(appliedToDate)}</h2></div>
          <span className="record-count">{rangeRecords.length} {rangeRecords.length === 1 ? "day" : "days"}</span>
        </div>
        {loading ? <div className="empty-state"><span className="spinner" /> Loading attendance…</div> : rangeRecords.length === 0 ? (
          <div className="empty-state"><strong>No attendance recorded</strong><p>Check-in and checkout history for this date range will appear here.</p></div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Gym date</th><th>{principal.role === "TRAINER" ? "Trainer ID" : "Member ID"}</th><th>Check-in</th><th>Check-out</th><th>Method</th><th>Working time</th></tr></thead>
              <tbody>
                {rangeRecords.map((record) => (
                  <tr key={record.id}>
                    <td>{formatAttendanceDate(record.localDate)}</td>
                    <td>{principal.role === "TRAINER" ? principal.trainerCode ?? "—" : principal.memberCode ?? "—"}</td>
                    <td>{formatDateTimeForTimeZone(record.checkedInAt, timeZone)}</td>
                    <td>{record.checkedOutAt ? formatDateTimeForTimeZone(record.checkedOutAt, timeZone) : record.id === data?.openAttendance?.id ? "In progress" : "Not recorded"}</td>
                    <td>{record.attendanceMethod === "STATIC_QR" ? "QR" : "Manual"}</td>
                    <td>{formatAttendanceDuration(attendanceMinutes(record, data?.openAttendance?.id ?? null, now))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function MemberProfileDialog({
  profile,
  onClose,
}: {
  profile: MemberProfileResponse;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const personName = [profile.profile.firstName, profile.profile.lastName].filter(Boolean).join(" ");
  const display = (value: string | number | null | undefined) =>
    value === null || value === undefined || value === "" ? "Not provided" : String(value);
  const detailGroups = [
    {
      title: "Personal information",
      items: [
        ["Member ID", profile.profile.memberId],
        ["Date of birth", profile.profile.dateOfBirth],
        ["Gender", profile.profile.gender],
        ["Email", profile.email],
        ["Mobile number", profile.mobileNumber],
        ["Blood group", profile.profile.bloodGroup],
        ["Occupation", profile.profile.occupation],
        ["Preferred language", profile.profile.preferredLanguage],
      ],
    },
    {
      title: "Address",
      items: [
        ["Address line 1", profile.profile.addressLine1],
        ["Address line 2", profile.profile.addressLine2],
        ["City", profile.profile.city],
        ["State", profile.profile.state],
        ["PIN code", profile.profile.pinCode],
        ["Country", profile.profile.country],
      ],
    },
    {
      title: "Emergency contact",
      items: [
        ["Name", profile.profile.emergencyContactName],
        ["Relationship", profile.profile.emergencyRelationship],
        ["Contact number", profile.profile.emergencyContactNumber],
        ["Alternate number", profile.profile.alternateContactNumber],
      ],
    },
    {
      title: "Health and medical information",
      items: [
        ["Existing medical conditions", profile.profile.existingMedicalConditions],
        ["Previous injuries", profile.profile.previousInjuries],
        ["Recent surgeries", profile.profile.recentSurgeries],
        ["Heart-related conditions", profile.profile.heartRelatedConditions],
        ["Blood pressure conditions", profile.profile.bloodPressureConditions],
        ["Diabetes", profile.profile.diabetes],
        ["Asthma or breathing difficulties", profile.profile.breathingDifficulties],
        ["Current medications", profile.profile.currentMedications],
        ["Allergies", profile.profile.allergies],
        ["Physical limitations", profile.profile.physicalLimitations],
        ["Doctor’s clearance", profile.profile.doctorClearanceStatus],
        ["PAR-Q+ screening status", profile.profile.screeningStatus],
      ],
    },
    {
      title: "Fitness profile",
      items: [
        ["Height (cm)", profile.profile.heightCm],
        ["Current weight (kg)", profile.profile.currentWeightKg],
        ["Target weight (kg)", profile.profile.targetWeightKg],
        ["BMI", profile.profile.bmi],
        ["Body fat percentage", profile.profile.bodyFatPercentage],
        ["Muscle mass (kg)", profile.profile.muscleMassKg],
        ["Waist measurement (cm)", profile.profile.waistMeasurementCm],
        ["Experience level", profile.profile.fitnessExperienceLevel],
        ["Activity level", profile.profile.currentActivityLevel],
        ["Previous gym experience", profile.profile.previousGymExperience],
        ["Preferred workout time", profile.profile.preferredWorkoutTime],
        ["Dietary preference", profile.profile.dietaryPreference],
        ["Fitness goals", profile.profile.fitnessGoals.map((goal) => fitnessGoalLabels[goal]).join(", ")],
      ],
    },
  ];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="platform-modal-card member-profile-dialog"
      aria-labelledby="member-profile-dialog-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onCancel={onClose}
    >
      <header className="platform-modal-heading">
        <div>
          <span className="card-kicker">MEMBER PROFILE · PRIVATE</span>
          <h2 id="member-profile-dialog-title">{personName || "Member"}</h2>
          <p className="muted">Access to health information is recorded for privacy auditing.</p>
        </div>
        <button className="platform-modal-close" type="button" onClick={onClose} aria-label="Close member profile">×</button>
      </header>
      {profile.profile.profilePhotoUrl && (
        <Image
          src={apiUrl(profile.profile.profilePhotoUrl)}
          alt={`${personName || "Member"} profile photo`}
          width={88}
          height={88}
          unoptimized
          className="member-profile-photo"
        />
      )}
      {detailGroups.map((group) => (
        <section className="member-profile-detail-section" key={group.title}>
          <h3>{group.title}</h3>
          <div className="workspace-detail-grid">
            {group.items.map(([label, value]) => (
              <article className="workspace-detail-item" key={label}>
                <span>{label}</span>
                <strong>{display(value)}</strong>
              </article>
            ))}
          </div>
        </section>
      ))}
    </dialog>
  );
}

function editorTitle(module: Module, editing: boolean): string {
  if (editing) return `Update ${singularLabel(module)}`;
  const titlesByModule: Partial<Record<Module, string>> = {
    members: "Create a member account",
    "trainer-management": "Create a trainer account",
    training: "Create a training plan",
    diets: "Add diet guidance",
    attendance: "Record a member check-in",
    fees: "Set up a fee structure",
    payments: "Record a member payment",
    offers: "Add an offer",
    equipment: "Add gym equipment",
  };
  return titlesByModule[module] ?? "Add a record";
}

function editorFields(
  module: Module,
  members: Row[],
  trainers: Row[],
  fees: Row[],
  records: Row[],
  draft: Record<string, string>,
  onField: (name: string, value: string) => void,
  editing: boolean,
  role: Role,
  timeZone: string,
) {
  const input = (name: string, label: string, options: { type?: string; required?: boolean; placeholder?: string; min?: string; minLength?: number; step?: string; autoComplete?: string } = {}) => (
    <label className="field" key={name}><span>{label}</span><input type={options.type ?? "text"} required={options.required ?? true} placeholder={options.placeholder} min={options.min} minLength={options.minLength} step={options.step} autoComplete={options.autoComplete} value={draft[name] ?? ""} onChange={(event) => onField(name, event.target.value)} /></label>
  );
  const textarea = (name: string, label: string, placeholder: string) => (
    <label className="field field-span" key={name}><span>{label}</span><textarea rows={3} required placeholder={placeholder} value={draft[name] ?? ""} onChange={(event) => onField(name, event.target.value)} /></label>
  );
  const select = (name: string, label: string, choices: Array<{ id: string; name: string }>, placeholder: string) => (
    <label className="field" key={name}><span>{label}</span><select required value={draft[name] ?? ""} onChange={(event) => onField(name, event.target.value)}><option value="">{placeholder}</option>{choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}</option>)}</select></label>
  );
  const selectedMember = module === "payments"
    ? members.find((member) => member.id === draft.memberId)
    : undefined;
  const selectedSubscription = selectedMember?.clientSubscriptions?.[0];
  const selectedFee = fees.find((fee) => fee.id === selectedMember?.feeId);
  const billingMonth = draft.billingMonth || attendanceDateForTimeZone(timeZone).slice(0, 7);
  const selectedSubscriptionPayments = selectedMember && selectedSubscription
    ? records.filter((payment) =>
        payment.memberId === selectedMember.id &&
        payment.billingMonth === billingMonth &&
        payment.status === "PAID" &&
        (payment.clientSubscriptionId === selectedSubscription.id ||
          payment.clientSubscription?.plan.id === selectedSubscription.plan.id),
      )
    : [];
  const latestPayment = selectedMember
    ? selectedSubscription
      ? records.find((payment) =>
          payment.memberId === selectedMember.id &&
          payment.billingMonth === billingMonth &&
          (payment.clientSubscriptionId === selectedSubscription.id ||
            payment.clientSubscription?.plan.id === selectedSubscription.plan.id),
        )
      : records.find((payment) =>
          payment.memberId === selectedMember.id &&
          !payment.clientSubscriptionId &&
          payment.billingMonth === billingMonth,
        )
    : undefined;
  const planSubtotal = selectedSubscription
    ? Math.max(
        0,
        selectedSubscription.plan.promotionalAmountMinor ?? selectedSubscription.plan.amountMinor,
      )
      + selectedSubscription.plan.joiningFeeMinor
      + (selectedSubscription.plan.personalTrainingIncluded
        ? selectedSubscription.plan.personalTrainingFeeMinor
        : 0)
    : 0;
  const planExpectedAmount = selectedSubscription
    ? planSubtotal + Math.round(planSubtotal * selectedSubscription.plan.taxPercentMinor / 100000)
    : undefined;
  const assignedExpectedAmount = selectedSubscription
    ? selectedSubscription.expectedAmountMinor || planExpectedAmount
    : selectedFee?.amountCents;
  const expectedPaymentAmount = latestPayment?.expectedCents ?? assignedExpectedAmount;
  const pendingPaymentAmount = selectedSubscription && expectedPaymentAmount !== undefined
    ? Math.max(
        0,
        expectedPaymentAmount - selectedSubscriptionPayments.reduce(
          (total, payment) => total + (payment.amountCents ?? 0),
          0,
        ),
      )
    : latestPayment?.pendingBalanceCents ?? expectedPaymentAmount;
  const presetTitleField = (fieldId: string, options: string[], placeholder: string) => (
    <div className="field" key={`${fieldId}-choice`}>
      <label htmlFor={fieldId}>Title</label>
      <div className="preset-title-control">
        {draft.titleChoice === "Custom" ? (
          <input
            id={fieldId}
            required
            placeholder={placeholder}
            value={draft.title ?? ""}
            onChange={(event) => onField("title", event.target.value)}
          />
        ) : (
          <select
            id={fieldId}
            required
            value={draft.titleChoice ?? ""}
            onChange={(event) => {
              onField("titleChoice", event.target.value);
              onField("title", event.target.value);
            }}
          >
            <option value="">Select a title</option>
            {options.map((title) => <option key={title} value={title}>{title}</option>)}
          </select>
        )}
        <button
          className="button button-outline"
          type="button"
          onClick={() => {
            onField("titleChoice", draft.titleChoice === "Custom" ? "" : "Custom");
            onField("title", "");
          }}
        >
          {draft.titleChoice === "Custom" ? "Use presets" : "Custom"}
        </button>
      </div>
    </div>
  );
  const fields: React.ReactNode[] = [];

  if (module === "members") {
    if (!editing) {
      fields.push(input("name", "Full name", { placeholder: "e.g. Maya Chen" }));
      fields.push(input("email", "Email address", { type: "email", placeholder: "maya@example.com" }));
    } else if (role === "ADMIN") {
      fields.push(input("name", "Full name", { placeholder: "e.g. Maya Chen" }));
      fields.push(input("email", "Email address", { type: "email", placeholder: "maya@example.com" }));
    }
    if (!editing || role === "ADMIN") {
      fields.push(input("phone", "Contact number", {
        type: "tel",
        placeholder: "+1 555 123 4567",
        autoComplete: "tel",
      }));
      fields.push(input("password", editing ? "New password (optional)" : "Temporary password", {
        type: "password",
        minLength: 12,
        required: !editing,
        placeholder: editing ? "Leave blank to keep current password" : "At least 12 characters",
        autoComplete: "new-password",
      }));
    }
    if (role !== "ADMIN" && editing) {
      fields.push(
        <label className="field" key="feeId"><span>Membership fee</span><select value={draft.feeId ?? ""} onChange={(event) => onField("feeId", event.target.value)}><option value="">Not assigned</option>{fees.map((fee) => <option key={fee.id} value={fee.id}>{fee.name} · {money(fee.amountCents)}</option>)}</select></label>,
      );
    }
  } else if (module === "trainer-management") {
    fields.push(input("name", "Full name", { placeholder: "e.g. Maya Chen" }));
    fields.push(input("email", "Email address", { type: "email", placeholder: "maya@example.com" }));
    fields.push(input("phone", "Contact number", { type: "tel", placeholder: "+1 555 123 4567", autoComplete: "tel" }));
    fields.push(input("password", editing ? "New password (optional)" : "Temporary password", {
      type: "password",
      minLength: 12,
      required: !editing,
      placeholder: editing ? "Leave blank to keep current password" : "At least 12 characters",
      autoComplete: "new-password",
    }));
  } else if (module === "training" || module === "diets") {
    const availableMembers = role === "ADMIN"
      ? members.filter((member) => member.status === "ACTIVE")
      : members;
    fields.push(select("memberId", "Assign to member", availableMembers.map((member) => ({ id: member.id, name: member.name ?? member.email ?? "Member" })), "Choose a member"));
    if (module === "training" && role === "ADMIN") {
      fields.push(select("trainerId", "Assign to trainer", trainers.map((trainer) => ({ id: trainer.id, name: trainer.name ?? trainer.email ?? "Trainer" })), "Choose a trainer"));
    } else if (module === "diets" && role === "ADMIN") {
      fields.push(
        <label className="field" key="trainerId">
          <span>Assign to trainer</span>
          <select value={draft.trainerId ?? ""} onChange={(event) => onField("trainerId", event.target.value)}>
            <option value="">Not assigned</option>
            {trainers.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name ?? trainer.email ?? "Trainer"}</option>)}
          </select>
        </label>,
      );
    }
    if (role === "ADMIN" || role === "TRAINER") {
      fields.push(module === "training"
        ? presetTitleField("training-plan-title", trainingTitleOptions, "Enter a training title")
        : presetTitleField("diet-guidance-title", dietTitleOptions, "Enter a diet guidance title"));
    } else {
      fields.push(input("title", "Title", { placeholder: module === "training" ? "e.g. Strength foundations" : "e.g. Everyday fuel" }));
    }
    fields.push(textarea("details", module === "training" ? "Workout plan details" : "Guidance", "Add clear, supportive details."));
  } else if (module === "attendance") {
    fields.push(select("memberId", "Member", members.map((member) => ({ id: member.id, name: member.name ?? member.email ?? "Member" })), "Choose a member"));
  } else if (module === "fees") {
    fields.push(input("name", "Fee name", { placeholder: "e.g. Monthly membership" }));
    fields.push(input("amount", "Monthly amount", { type: "number", min: "0.01", step: "0.01", placeholder: "e.g. 49.00" }));
    fields.push(textarea("description", "Description", "What does this membership include?"));
  } else if (module === "payments") {
    if (!editing) {
      fields.push(select("memberId", "Member", members.map((member) => ({ id: member.id, name: member.name ?? member.email ?? "Member" })), "Choose a member"));
    }
    fields.push(
      <p className="field-hint field-span" key="payment-balance-hint">
        {selectedMember
          ? `${selectedSubscription?.plan.name ?? selectedFee?.name ?? "Membership"} · Total ${paymentAmount(expectedPaymentAmount, selectedSubscription?.plan.currency)} · Paid ${paymentAmount(
              expectedPaymentAmount !== undefined && pendingPaymentAmount !== undefined
                ? expectedPaymentAmount - pendingPaymentAmount
                : undefined,
              selectedSubscription?.plan.currency,
            )} · Remaining ${paymentAmount(pendingPaymentAmount, selectedSubscription?.plan.currency)}`
          : "Select a member to see their assigned membership and outstanding balance."}
      </p>,
    );
    fields.push(input("billingMonth", "Billing month", { type: "month", placeholder: billingMonth }));
    fields.push(input("amount", "Amount received", { type: "number", min: "0.01", step: "0.01", placeholder: "Enter the amount received" }));
    fields.push(
      <label className="field" key="paymentType">
        <span>Payment type</span>
        <select required value={draft.paymentType ?? "FULL"} onChange={(event) => onField("paymentType", event.target.value)}>
          <option value="FULL">Full Payment</option>
          <option value="PARTIAL">Partial Payment</option>
        </select>
      </label>,
    );
    fields.push(
      <label className="field" key="paymentMethod">
        <span>Payment mode</span>
        <select required value={draft.paymentMethod ?? "CASH"} onChange={(event) => onField("paymentMethod", event.target.value)}>
          {["CASH", "UPI", "BANK_TRANSFER", "NEFT", "RTGS", "IMPS", "DEBIT_CARD", "CREDIT_CARD", "CHEQUE", "OTHER"].map((method) => (
            <option key={method} value={method}>{humanize(method)}</option>
          ))}
        </select>
      </label>,
    );
    fields.push(
      <label className="field" key="transactionRef">
        <span>Transaction/reference ID (optional)</span>
        <input maxLength={200} value={draft.transactionRef ?? ""} onChange={(event) => onField("transactionRef", event.target.value)} />
      </label>,
    );
    fields.push(input("dueAt", "Due date (optional)", { type: "date", required: false }));
  } else if (module === "offers") {
    fields.push(input("title", "Offer title", { placeholder: "e.g. Bring a friend week" }));
    fields.push(textarea("description", "Description", "Share the details and eligibility."));
    fields.push(input("startsAt", "Starts (optional)", { type: "datetime-local", required: false }));
    fields.push(input("endsAt", "Ends (optional)", { type: "datetime-local", required: false }));
  } else if (module === "equipment") {
    fields.push(input("name", "Equipment name", { placeholder: "e.g. Adjustable bench" }));
    fields.push(textarea("description", "Details", "Add useful notes for members."));
  }
  return fields;
}

function buildRecordPayload(
  module: Module,
  draft: Record<string, string>,
  role: Role,
  editing: Row | null,
  timeZone: string,
) {
  if (module === "members") {
    const payload: Record<string, unknown> = { feeId: draft.feeId || null };
    if (editing && role !== "ADMIN") return payload;
    Object.assign(payload, {
      name: draft.name,
      email: draft.email,
      phone: draft.phone?.trim(),
      ...(!editing || draft.password ? { password: draft.password } : {}),
    });
    return payload;
  }
  if (module === "trainer-management") {
    return {
      name: draft.name,
      email: draft.email,
      phone: draft.phone?.trim() || null,
      ...(!editing || draft.password ? { password: draft.password } : {}),
    };
  }
  if (module === "training") {
    return {
      title: draft.title,
      details: draft.details,
      memberId: draft.memberId,
      ...(role === "ADMIN" ? { trainerId: draft.trainerId } : {}),
    };
  }
  if (module === "diets") {
    return {
      title: draft.title,
      details: draft.details,
      memberId: draft.memberId,
      ...(role === "ADMIN" ? { trainerId: draft.trainerId || null } : {}),
    };
  }
  if (module === "attendance") return role === "ADMIN" ? { memberId: draft.memberId } : {};
  if (module === "fees") {
    return { name: draft.name, amountCents: Math.round(Number(draft.amount) * 100), description: draft.description ?? "" };
  }
  if (module === "payments") {
    return {
      memberId: draft.memberId,
      billingMonth: draft.billingMonth,
      amountCents: Math.round(Number(draft.amount) * 100),
      paymentType: draft.paymentType || "FULL",
      paymentMethod: draft.paymentMethod || "CASH",
      transactionRef: draft.transactionRef?.trim() || null,
      dueAt: draft.dueAt ? dateTimeLocalToISOString(`${draft.dueAt}T12:00`, timeZone) : null,
    };
  }
  if (module === "offers") {
    return {
      title: draft.title,
      description: draft.description ?? "",
      enabled: editing ? draft.enabled === "true" : draft.enabled !== "false",
      startsAt: draft.startsAt ? dateTimeLocalToISOString(draft.startsAt, timeZone) : null,
      endsAt: draft.endsAt ? dateTimeLocalToISOString(draft.endsAt, timeZone) : null,
    };
  }
  return { name: draft.name, description: draft.description ?? "" };
}

function editDraft(module: Module, row: Row, timeZone: string): Record<string, string> {
  if (module === "members") {
    return {
      name: row.name ?? "",
      email: row.email ?? "",
      phone: row.phone ?? "",
      password: "",
      feeId: row.feeId ?? "",
    };
  }
  if (module === "trainer-management") {
    return { name: row.name ?? "", email: row.email ?? "", phone: row.phone ?? "", password: "" };
  }
  if (module === "training") {
    const title = row.title ?? "";
    return {
      title,
      titleChoice: trainingTitleOptions.includes(title) ? title : "Custom",
      details: row.details ?? "",
      memberId: row.memberId ?? row.member?.id ?? "",
      trainerId: row.trainerId ?? row.trainer?.id ?? "",
    };
  }
  if (module === "diets") {
    const title = row.title ?? "";
    return {
      title,
      titleChoice: dietTitleOptions.includes(title) ? title : "Custom",
      details: row.details ?? "",
      memberId: row.memberId ?? row.member?.id ?? "",
      trainerId: row.trainerId ?? row.trainer?.id ?? "",
    };
  }
  if (module === "fees") {
    return { name: row.name ?? "", amount: row.amountCents === undefined ? "" : (row.amountCents / 100).toFixed(2), description: row.description ?? "" };
  }
  if (module === "payments") {
    return {
      amount: row.amountCents === undefined ? "" : (row.amountCents / 100).toFixed(2),
      paymentType: row.paymentType ?? "FULL",
      paymentMethod: row.paymentMethod ?? "CASH",
      transactionRef: row.transactionRef ?? "",
      dueAt: row.dueAt?.slice(0, 10) ?? "",
    };
  }
  if (module === "offers") {
    return { title: row.title ?? "", description: row.description ?? "", enabled: String(row.enabled ?? false), startsAt: dateTimeInput(row.startsAt, timeZone), endsAt: dateTimeInput(row.endsAt, timeZone) };
  }
  if (module === "equipment") return { name: row.name ?? "", description: row.description ?? "" };
  return {};
}

function tableHeaders(module: Module, role: Role): string[] {
  const admin = role === "ADMIN";
  const values: Record<string, string[]> = {
    members: role === "TRAINER"
      ? ["Member", "Member ID", "Created Date"]
      : role === "ADMIN"
        ? ["Member", "Member ID", "Email", "Created Date", "Updated Date", "Status"]
        : ["Member", "Member ID", "Email", "Membership fee", "Status"],
    "trainer-management": admin
      ? ["Trainer", "Trainer ID", "Email", "Contact", "Created Date", "Updated Date", "Status"]
      : ["Trainer", "Trainer ID", "Email", "Contact", "Status"],
    training: role === "USER"
      ? ["Training plan", "Trainer", "Schedule", "Workout details", "Created Date"]
      : role === "TRAINER"
        ? ["Plan", "Member", "Trainer", "Workout details", "Created Date"]
        : ["Plan", "Member", "Trainer", "Schedule", "Workout details", "Created Date"],
    diets: [
      admin ? "Guidance" : "Diet guidance",
      ...(role !== "USER" ? ["Member"] : []),
      ...(admin ? ["Trainer"] : []),
      "Details",
      "Created Date",
    ],
    attendance: admin
      ? ["Member", "Member ID", "Gym day", "Checked in", "Checked out", "Duration", "Method", "GPS"]
      : ["Check-in date", "Checked in"],
    fees: ["Membership", "Monthly fee", "Details", "Status"],
    payments: [...(admin ? ["Member"] : []), "Membership / month", "Amount paid", "Pending balance", "Type", "Status", "Payment date"],
    offers: admin
      ? ["Offer", "Details", "Validity", "Status", "Created Date"]
      : ["Offer", "Details", "Validity", "Status"],
    equipment: ["Equipment", "Details"],
  };
  return values[module] ?? [];
}

function tableCells(
  module: Module,
  row: Row,
  role: Role,
  onUpdate: (resource: string, id: string, payload: unknown) => void,
  timeZone: string,
) {
  const admin = role === "ADMIN";
  const nameCell = (title: string, subtitle?: string) => <td><strong className="cell-title">{title}</strong>{subtitle && <small className="cell-subtitle">{subtitle}</small>}</td>;
  const status = (value: string | undefined, good = value === "ACTIVE" || value === "PAID" || value === "ENABLED") => <span className={`status-pill ${good ? "status-good" : "status-muted"}`}><i />{humanize(value ?? "—")}</span>;
  if (module === "members") {
    if (role === "TRAINER") {
      return <>
        {nameCell(row.name ?? "Member")}
        <td>{row.memberCode ?? "—"}</td>
        <td>{formatDate(row.createdAt, timeZone)}</td>
      </>;
    }
    return <>
      {nameCell(row.name ?? "Member")}
      <td>{row.memberCode ?? "—"}</td>
      <td>{row.email}</td>
      {admin && <td>{formatDate(row.createdAt, timeZone)}</td>}
      {admin && <td>{formatDate(row.updatedAt, timeZone)}</td>}
      {!admin && <td>{row.fee?.name ?? "Not assigned"}</td>}
      <td>{status(row.status)}</td>
    </>;
  }
  if (module === "trainer-management") {
    return <>
      {nameCell(row.name ?? "Trainer")}
      <td>{row.trainerCode ?? "—"}</td>
      <td>{row.email}</td>
      <td>{row.phone || "—"}</td>
      {admin && <td>{formatDate(row.createdAt, timeZone)}</td>}
      {admin && <td>{formatDate(row.updatedAt, timeZone)}</td>}
      <td>{status(row.status)}</td>
    </>;
  }
  if (module === "training") {
    return <>
      {nameCell(row.title ?? "Plan")}
      {role !== "USER" && <td>{row.member?.name ?? "Member"}</td>}
      <td>{row.trainer?.name ?? "Unassigned"}</td>
      {role !== "TRAINER" && <td className="details-cell">{row.schedule || "Not set"}</td>}
      <td className="details-cell">{row.details}</td>
      <td>{formatDate(row.createdAt, timeZone)}</td>
    </>;
  }
  if (module === "diets") {
    return <>
      {nameCell(row.title ?? "Plan")}
      {role !== "USER" && <td>{row.member?.name ?? "Member"}</td>}
      {admin && <td>{row.trainer?.name ?? "Unassigned"}</td>}
      <td className="details-cell">{row.details}</td>
      <td>{formatDate(row.createdAt, timeZone)}</td>
    </>;
  }
  if (module === "attendance") {
    if (admin) {
      const duration = typeof row.durationMinutes === "number" ? `${row.durationMinutes} min` : "In progress";
      return <>
        {nameCell(row.user?.name ?? "Member")}
        <td>{row.user?.memberCode ?? "—"}</td>
        <td>{row.localDate}</td>
        <td>{row.checkedAt ? formatDateTimeForTimeZone(row.checkedAt, timeZone) : "—"}</td>
        <td>{row.checkedOutAt ? formatDateTimeForTimeZone(row.checkedOutAt, timeZone) : "Open"}</td>
        <td>{duration}</td>
        <td>{row.attendanceMethod === "STATIC_QR" ? "Static QR" : "Manual"}</td>
        <td>{row.locationVerified === true ? "Verified" : row.locationVerified === false ? "Not verified" : "—"}</td>
      </>;
    }
    return <>{nameCell(row.localDate ?? "Check-in")}<td>{row.checkedAt ? formatDateTimeForTimeZone(row.checkedAt, timeZone) : "—"}</td></>;
  }
  if (module === "fees") {
    return <>{nameCell(row.name ?? "Membership")}{<td className="amount-cell">{money(row.amountCents)}<small> / month</small></td>}<td className="details-cell">{row.description || "—"}</td><td>{status(row.active ? "ACTIVE" : "INACTIVE")}</td></>;
  }
  if (module === "payments") {
    const membership = row.clientSubscription?.plan.name ?? row.fee?.name;
    return <>
      {admin && nameCell(row.member?.name ?? "Member")}
      <td>{membership ?? "Monthly fee"}<small className="cell-subtitle">{row.billingMonth}</small></td>
      <td className="amount-cell">{paymentAmount(row.amountCents, row.currency)}</td>
      <td className="amount-cell">{paymentAmount(row.pendingBalanceCents, row.currency)}</td>
      <td>{row.paymentType === "PARTIAL" ? "Partial" : "Full"}</td>
      <td>{status(row.status)}</td>
      <td>{row.recordedAt ? formatDate(row.recordedAt, timeZone) : "—"}</td>
    </>;
  }
  if (module === "offers") {
    return <>
      {nameCell(row.title ?? "Offer")}
      <td className="details-cell">{row.description || "—"}</td>
      <td>{row.startsAt ? formatDate(row.startsAt, timeZone) : "Anytime"}{row.endsAt ? ` – ${formatDate(row.endsAt, timeZone)}` : ""}</td>
      <td>{status(row.enabled ? "ENABLED" : "DISABLED", row.enabled)}</td>
      {admin && <td>{formatDate(row.createdAt, timeZone)}</td>}
    </>;
  }
  return <>{nameCell(row.name ?? "Equipment")}<td className="details-cell">{row.description || "—"}</td></>;
}

function GymSettings({
  gym,
  previewLogoUrl,
  onLogoPreviewChange,
  onSave,
  onUpload,
  onRemoveLogo,
}: {
  gym: GymInfo | null;
  previewLogoUrl: string | null;
  onLogoPreviewChange: (url: string | null) => void;
  onSave: (payload: { name: string; timezone: string }) => Promise<void>;
  onUpload: (file: File) => Promise<void>;
  onRemoveLogo: () => Promise<void>;
}) {
  const name = gym?.name ?? "";
  const [timezone, setTimezone] = useState(gym?.timezone ?? DEFAULT_TIME_ZONE);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setMessage("");
    try { await onSave({ name, timezone }); setMessage("Settings saved."); }
    finally { setWorking(false); }
  }
  async function upload(event: FormEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setWorking(true);
    setMessage("");
    const previewUrl = URL.createObjectURL(file);
    onLogoPreviewChange(previewUrl);
    try { await onUpload(file); setMessage("Logo updated."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Logo upload failed."); }
    finally {
      onLogoPreviewChange(null);
      URL.revokeObjectURL(previewUrl);
      setWorking(false);
      input.value = "";
    }
  }
  return (
    <div className="settings-grid">
      <section className="section-card settings-card">
        <span className="card-kicker">GYM PROFILE</span><h2>Make it yours</h2><p className="muted">Your gym name is managed by the Platform Administrator. Your timezone shapes how your team sees check-ins and daily activity.</p>
        <form className="form-stack settings-form" onSubmit={(event) => void save(event)}>
          <label className="field"><span>Gym ID</span><input value={gym?.code ?? ""} readOnly /></label>
          <label className="field"><span>Gym name</span><input value={name} readOnly /></label>
          <label className="field"><span>Timezone</span><input value={timezone} onChange={(event) => setTimezone(event.target.value)} required placeholder="America/Los_Angeles" /></label>
          <small className="field-hint">Use an IANA timezone, like America/Los_Angeles or Asia/Kolkata.</small>
          <button className="button button-primary" disabled={working}>Save gym settings</button>
        </form>
        {message && <p className="inline-feedback" role="status">{message}</p>}
      </section>
      <section className="section-card settings-card">
        <span className="card-kicker">GYM BRANDING</span><h2>A familiar welcome</h2><p className="muted">Upload a square PNG, JPEG, or WebP logo up to 2 MB. Only your gym can change this image.</p>
        <div className="logo-preview">
          {previewLogoUrl
            ? <Image src={previewLogoUrl} alt={`${name} logo`} width={96} height={96} unoptimized />
            : gym?.logoUrl
              ? <Image src={apiUrl(`/api/branding/${gym.id}?v=${encodeURIComponent(gym.logoUrl)}`)} alt={`${gym.name} logo`} width={96} height={96} unoptimized />
              : <span>{gym?.name?.slice(0, 1).toUpperCase() ?? "C"}</span>}
        </div>
        <div className="logo-actions"><label className="button button-outline upload-label">Choose logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void upload(event)} disabled={working} /></label>{gym?.logoUrl && <button className="button button-quiet" onClick={() => void onRemoveLogo()} disabled={working}>Remove</button>}</div>
        {message && <p className="inline-feedback" role="status">{message}</p>}
      </section>
    </div>
  );
}

function downloadFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadPaymentReceipt(payment: Row, gym: GymInfo | null) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const document = await PDFDocument.create();
  const page = document.addPage([595, 842]);
  const regularFont = await document.embedFont(StandardFonts.Helvetica);
  const boldFont = await document.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 595;
  const margin = 52;
  const contentWidth = pageWidth - margin * 2;
  const red = rgb(0.7, 0.13, 0.14);
  const ink = rgb(0.06, 0.06, 0.07);
  const textColor = rgb(0.13, 0.14, 0.16);
  const muted = rgb(0.4, 0.41, 0.43);
  const rule = rgb(0.65, 0.65, 0.66);
  const white = rgb(1, 1, 1);
  const safeText = (value: string | null | undefined) => {
    const normalized = (value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return normalized.replace(/[^\x20-\x7E]/g, "?") || "-";
  };
  const fitText = (value: string, font: typeof regularFont, size: number, maxWidth: number) => {
    const text = safeText(value);
    if (font.widthOfTextAtSize(text, size) <= maxWidth) return text;
    let trimmed = text;
    while (trimmed.length > 0 && font.widthOfTextAtSize(`${trimmed}...`, size) > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    return `${trimmed.trimEnd()}...`;
  };

  const drawText = (
    value: string,
    x: number,
    y: number,
    size = 10,
    bold = false,
    color = textColor,
    maxWidth = contentWidth,
  ) => {
    const font = bold ? boldFont : regularFont;
    page.drawText(fitText(value, font, size, maxWidth), { x, y, size, font, color });
  };
  const drawRightText = (
    value: string,
    rightX: number,
    y: number,
    size = 10,
    bold = false,
    color = textColor,
    maxWidth = rightX - margin,
  ) => {
    const font = bold ? boldFont : regularFont;
    const text = fitText(value, font, size, maxWidth);
    page.drawText(text, { x: rightX - font.widthOfTextAtSize(text, size), y, size, font, color });
  };
  const drawRule = (y: number) => {
    page.drawLine({ start: { x: margin, y }, end: { x: pageWidth - margin, y }, thickness: 0.7, color: rule });
  };
  const recordedAt = payment.recordedAt
    ? formatDateTimeForTimeZone(payment.recordedAt, gym?.timezone ?? DEFAULT_TIME_ZONE)
    : "-";
  const dueAt = payment.dueAt
    ? formatDate(payment.dueAt, gym?.timezone ?? DEFAULT_TIME_ZONE)
    : "-";
  const membershipName = payment.clientSubscription?.plan.name ?? payment.fee?.name ?? "Membership";
  const membershipDescription = `${membershipName} - ${payment.billingMonth ?? "Membership payment"}`;
  const receiptDate = recordedAt;
  const gymName = gym?.name ?? "Gym";
  const initials = safeText(
    gymName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase(),
  );

  page.drawRectangle({ x: 0, y: 836, width: pageWidth, height: 6, color: red });
  page.drawRectangle({ x: 402, y: 807, width: 193, height: 24, color: red });
  page.drawLine({
    start: { x: 458, y: 831 },
    end: { x: 542, y: 740 },
    thickness: 28,
    color: ink,
  });
  page.drawCircle({ x: 75, y: 779, size: 25, color: ink });
  const initialsWidth = boldFont.widthOfTextAtSize(initials, 12);
  page.drawText(initials, {
    x: 75 - initialsWidth / 2,
    y: 775,
    size: 12,
    font: boldFont,
    color: white,
  });
  drawText(gymName, 112, 787, 17, true, ink, 250);
  drawText(`Gym ID: ${gym?.code ?? "-"}`, 112, 769, 9, false, muted, 250);
  drawText(`Workspace: ${gym?.slug ?? "-"}`, 112, 755, 9, false, muted, 250);
  drawText(`Timezone: ${gym?.timezone ?? DEFAULT_TIME_ZONE}`, 112, 741, 9, false, muted, 250);

  drawText("Payment Receipt", margin, 684, 36, true, red, 290);
  drawRightText(`Receipt No: ${payment.id}`, pageWidth - margin, 704, 9);
  drawRightText(`Receipt Date: ${receiptDate}`, pageWidth - margin, 689, 9);
  drawRightText(`Due Date: ${dueAt}`, pageWidth - margin, 674, 9);

  drawText("BILL TO", margin, 628, 12, true, ink);
  drawText(payment.member?.name ?? "Member", margin, 606, 12, true);
  drawRightText(`Member ID: ${payment.member?.memberCode ?? "-"}`, pageWidth - margin, 606, 10);
  drawText(`Email: ${payment.member?.email ?? "-"}`, margin, 587, 9, false, muted, 230);
  drawRightText(`Phone: ${payment.member?.phone ?? "-"}`, pageWidth - margin, 587, 9, false, muted, 210);
  drawRule(568);

  const tableY = 524;
  const tableHeight = 28;
  page.drawRectangle({ x: margin + 12, y: tableY, width: contentWidth - 24, height: tableHeight, color: red });
  page.drawCircle({ x: margin + 12, y: tableY + tableHeight / 2, size: tableHeight / 2, color: red });
  page.drawCircle({ x: pageWidth - margin - 12, y: tableY + tableHeight / 2, size: tableHeight / 2, color: red });
  drawText("No", margin + 17, tableY + 9, 10, true, white, 25);
  drawText("Description", margin + 56, tableY + 9, 10, true, white, 215);
  drawText("Qty", 347, tableY + 9, 10, true, white, 35);
  drawText("Price", 383, tableY + 9, 10, true, white, 60);
  drawRightText("Total", pageWidth - margin - 18, tableY + 9, 10, true, white);
  drawText("1", margin + 18, 486, 10);
  drawText(membershipDescription, margin + 56, 486, 10, false, textColor, 215);
  drawText("1", 347, 486, 10);
  drawText(paymentAmount(payment.amountCents, payment.currency, "code"), 383, 486, 9, false, textColor, 65);
  drawRightText(paymentAmount(payment.amountCents, payment.currency, "code"), pageWidth - margin - 18, 486, 9, false, textColor, 70);
  drawRule(466);

  drawText("PAYMENT DETAILS", margin, 438, 12, true, ink);
  drawText("Payment date", margin, 416, 9, true, muted);
  drawText(receiptDate, margin, 401, 9, false, textColor, 220);
  drawText("Payment method", margin, 381, 9, true, muted);
  drawText(payment.paymentMethod ? humanize(payment.paymentMethod) : "-", margin, 366, 9, false, textColor, 220);
  drawText("Reference ID", margin, 346, 9, true, muted);
  drawText(payment.transactionRef ?? "-", margin, 331, 9, false, textColor, 220);
  drawText(`Status: ${payment.status ? humanize(payment.status) : "-"}`, margin, 310, 9, true, textColor, 220);

  const summaryX = 310;
  drawText("Total membership fee", summaryX, 416, 9, false, textColor, 145);
  drawRightText(paymentAmount(payment.expectedCents, payment.currency, "code"), pageWidth - margin, 416, 9, false, textColor, 118);
  drawText("Payment type", summaryX, 397, 9, false, textColor, 145);
  drawRightText(payment.paymentType === "PARTIAL" ? "Partial" : "Full", pageWidth - margin, 397, 9);
  page.drawRectangle({ x: summaryX, y: 360, width: pageWidth - margin - summaryX, height: 26, color: red });
  drawText("AMOUNT PAID", summaryX + 10, 369, 9, true, white, 110);
  drawRightText(paymentAmount(payment.amountCents, payment.currency, "code"), pageWidth - margin - 10, 369, 10, true, white, 118);
  drawText("Pending balance", summaryX, 342, 9, false, textColor, 145);
  drawRightText(paymentAmount(payment.pendingBalanceCents, payment.currency, "code"), pageWidth - margin, 342, 9, true, textColor, 118);

  drawRule(285);
  drawText("PAYMENT NOTE", margin, 260, 10, true, ink);
  drawText("This receipt confirms the payment recorded above.", margin, 243, 9, false, muted, 230);
  drawText("Any remaining balance is due according to your membership plan.", margin, 229, 9, false, muted, 230);
  drawText(`Thank you for choosing ${gymName}.`, 315, 249, 10, true, ink, 228);
  drawText("Stay strong and healthy!", 315, 231, 10, true, ink, 228);
  page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: 6, color: red });

  const bytes = await document.save();
  downloadFile(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), `payment-receipt-${payment.id}.pdf`);
}

function downloadCsv(headers: string[], rows: unknown[][], fileName: string) {
  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => {
      const value = String(cell ?? "");
      const safeValue = typeof cell === "string" && /^[\t\r\n ]*[=+\-@]/.test(value)
        ? `'${value}`
        : value;
      return `"${safeValue.replace(/"/g, '""')}"`;
    }).join(","))
    .join("\r\n");
  downloadFile(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), fileName);
}

function matchesSearch(query: string, ...values: Array<string | null | undefined>): boolean {
  const normalizedQuery = query.trim().toLowerCase();
  return !normalizedQuery || values.some((value) => value?.toLowerCase().includes(normalizedQuery));
}

function workspaceSlugFromName(name: string): string {
  return name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

function PlatformPanel({
  data,
  onReload,
  onNotice,
  onError,
}: {
  data: PlatformData;
  onReload: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [gymDraft, setGymDraft] = useState({ name: "", slug: "", timezone: DEFAULT_TIME_ZONE });
  const [accountDraft, setAccountDraft] = useState({ name: "", email: "", password: "", phone: "", role: "ADMIN", gymId: "" });
  const [activeModal, setActiveModal] = useState<"workspace" | "account" | null>(null);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const modalRef = useRef<HTMLDialogElement>(null);
  const [selectedWorkspace, setSelectedWorkspace] = useState<PlatformData["gyms"][number] | null>(null);
  const workspaceDetailsRef = useRef<HTMLDialogElement>(null);
  const [workspaceSearch, setWorkspaceSearch] = useState("");
  const [accountSearch, setAccountSearch] = useState("");
  const [workspaceDateSort, setWorkspaceDateSort] = useState<"asc" | "desc" | null>(null);
  const [accountDateSort, setAccountDateSort] = useState<"asc" | "desc" | null>(null);
  const filteredGyms = data.gyms.filter((gym) =>
    matchesSearch(workspaceSearch, gym.name, gym.code, gym.slug, gym.timezone, gym.status),
  );
  const sortedGyms = workspaceDateSort
    ? [...filteredGyms].sort((left, right) =>
        compareDateValues(left.createdAt, right.createdAt, workspaceDateSort),
      )
    : filteredGyms;
  const filteredAccounts = data.accounts.filter((account) =>
    matchesSearch(
      accountSearch,
      account.name,
      account.email,
      account.memberCode,
      account.trainerCode,
      account.role,
      account.status,
      account.gym?.name,
      account.gym?.code,
    ),
  );
  const sortedAccounts = accountDateSort
    ? [...filteredAccounts].sort((left, right) =>
        compareDateValues(left.createdAt, right.createdAt, accountDateSort),
      )
    : filteredAccounts;

  useEffect(() => {
    const dialog = modalRef.current;
    if (activeModal && dialog && !dialog.open) dialog.showModal();
  }, [activeModal]);

  useEffect(() => {
    const dialog = workspaceDetailsRef.current;
    if (selectedWorkspace && dialog && !dialog.open) dialog.showModal();
  }, [selectedWorkspace]);

  function closeModal() {
    if (busy) return;
    setActiveModal(null);
    setFormError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>, action: "create-gym" | "create-account") {
    event.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      const result = await apiRequest<{ emailSent?: boolean }>(
        "/api/platform",
        "POST",
        action === "create-gym"
          ? { action, ...gymDraft }
          : {
              action,
              ...accountDraft,
              ...(accountDraft.role === "PLATFORM_ADMIN" ? { gymId: undefined } : {}),
              phone: accountDraft.phone.trim() || null,
            },
      );
      if (action === "create-account" && ["ADMIN", "TRAINER"].includes(accountDraft.role) && result.emailSent === false) {
        const accountType = accountDraft.role === "ADMIN" ? "Gym Admin" : "Trainer";
        onError(`Account created, but Resend could not deliver the login email. The ${accountType} has not received their credentials.`);
      } else {
        onNotice(
          action === "create-gym"
            ? "Workspace created."
            : accountDraft.role === "PLATFORM_ADMIN"
              ? "Platform Administrator account created. Share the temporary password securely."
              : accountDraft.role === "ADMIN"
                ? "Account created and login email sent."
                : accountDraft.role === "TRAINER"
                  ? "Trainer account created and login email sent."
                : "Account created.",
        );
      }
      if (action === "create-gym") setGymDraft({ name: "", slug: "", timezone: DEFAULT_TIME_ZONE });
      else setAccountDraft({ name: "", email: "", password: "", phone: "", role: "ADMIN", gymId: "" });
      setActiveModal(null);
      try {
        await onReload();
      } catch (error) {
        onError(error instanceof Error ? `Created successfully, but the platform list could not be refreshed: ${error.message}` : "Created successfully, but the platform list could not be refreshed.");
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Could not create this record.");
    } finally { setBusy(false); }
  }
  return (
    <div className="platform-layout">
      <div className="platform-create-actions">
        <button className="button button-primary" type="button" onClick={() => { setFormError(""); setActiveModal("workspace"); }}>＋ New workspace</button>
        <button className="button button-outline" type="button" onClick={() => { setFormError(""); setActiveModal("account"); }}>＋ New account</button>
      </div>
      {activeModal && (
        <dialog
          ref={modalRef}
          className="platform-modal-card"
          aria-labelledby="platform-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
          onCancel={(event) => {
            if (busy) event.preventDefault();
            else {
              setActiveModal(null);
              setFormError("");
            }
          }}
        >
            <header className="platform-modal-heading">
              <div>
                <span className="card-kicker">{activeModal === "workspace" ? "NEW WORKSPACE" : "NEW ACCOUNT"}</span>
                <h2 id="platform-modal-title">{activeModal === "workspace" ? "Bring a gym on board" : "Give a team member access"}</h2>
                <p className="muted">{activeModal === "workspace" ? "Each workspace is isolated from other gyms." : "Gym Admins and Trainers receive their login email. Platform Administrators and Members use the temporary password you set; share it securely."}</p>
              </div>
              <button className="platform-modal-close" type="button" onClick={closeModal} disabled={busy} aria-label="Close popup">×</button>
            </header>
            {formError && <div className="alert alert-error" role="alert">{formError}</div>}
            {activeModal === "workspace" ? (
              <form className="form-stack" onSubmit={(event) => void submit(event, "create-gym")}>
                <label className="field"><span>Gym name</span><input autoFocus required minLength={2} maxLength={100} value={gymDraft.name} onChange={(event) => {
                  const name = event.target.value;
                  setGymDraft((current) => ({ ...current, name, slug: workspaceSlugFromName(name) }));
                }} placeholder="Northside Strength" /></label>
                <label className="field"><span>Workspace slug</span><input required readOnly pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={60} value={gymDraft.slug} placeholder="northside-strength" /></label>
                <label className="field"><span>Timezone</span><input required readOnly value={gymDraft.timezone} placeholder="Asia/Kolkata" /></label>
                <button className="button button-primary" disabled={busy}>{busy ? "Creating..." : "Create workspace"}</button>
              </form>
            ) : (
              <form className="form-stack" onSubmit={(event) => void submit(event, "create-account")}>
                <label className="field"><span>Full name</span><input autoFocus required minLength={2} maxLength={100} value={accountDraft.name} onChange={(event) => setAccountDraft({ ...accountDraft, name: event.target.value })} /></label>
                <label className="field"><span>Email</span><input required type="email" value={accountDraft.email} onChange={(event) => setAccountDraft({ ...accountDraft, email: event.target.value })} /></label>
                <label className="field"><span>Contact number (optional)</span><input type="tel" autoComplete="tel" inputMode="tel" maxLength={25} value={accountDraft.phone} onChange={(event) => setAccountDraft({ ...accountDraft, phone: event.target.value })} placeholder="+1 555 123 4567" /></label>
                <label className="field"><span>Temporary password</span><input required type="password" minLength={12} autoComplete="new-password" value={accountDraft.password} onChange={(event) => setAccountDraft({ ...accountDraft, password: event.target.value })} /></label>
                <label className="field"><span>Role</span><select value={accountDraft.role} onChange={(event) => setAccountDraft({ ...accountDraft, role: event.target.value, gymId: event.target.value === "PLATFORM_ADMIN" ? "" : accountDraft.gymId })}><option value="PLATFORM_ADMIN">Platform Administrator</option><option value="ADMIN">Gym administrator</option><option value="TRAINER">Trainer</option><option value="USER">Member</option></select></label>
                {accountDraft.role !== "PLATFORM_ADMIN" && <label className="field"><span>Workspace</span><select required value={accountDraft.gymId} onChange={(event) => setAccountDraft({ ...accountDraft, gymId: event.target.value })}><option value="">Choose a gym</option>{data.gyms.filter((gym) => gym.status === "ACTIVE").map((gym) => <option key={gym.id} value={gym.id}>{gym.name}</option>)}</select></label>}
                <button className="button button-primary" disabled={busy || (accountDraft.role !== "PLATFORM_ADMIN" && data.gyms.every((gym) => gym.status !== "ACTIVE"))}>{busy ? "Creating..." : "Create account"}</button>
              </form>
            )}
        </dialog>
      )}
      {selectedWorkspace && (
        <dialog
          ref={workspaceDetailsRef}
          className="platform-modal-card"
          aria-labelledby="workspace-details-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedWorkspace(null);
          }}
          onCancel={() => setSelectedWorkspace(null)}
        >
          <header className="platform-modal-heading">
            <div>
              <span className="card-kicker">WORKSPACE DETAILS</span>
              <h2 id="workspace-details-title">{selectedWorkspace.name}</h2>
            </div>
            <button className="platform-modal-close" type="button" onClick={() => setSelectedWorkspace(null)} aria-label="Close workspace details">×</button>
          </header>
          <div className="workspace-detail-grid">
            <article className="workspace-detail-item">
              <span>User count</span>
              <strong>{selectedWorkspace._count.users} {selectedWorkspace._count.users === 1 ? "user" : "users"}</strong>
            </article>
            <article className="workspace-detail-item">
              <span>Workspace location</span>
              <strong>{selectedWorkspace.timezone}</strong>
              <small>Timezone</small>
            </article>
            <article className="workspace-detail-item">
              <span>Workspace slug</span>
              <strong>{selectedWorkspace.slug}</strong>
            </article>
            <article className="workspace-detail-item">
              <span>Status</span>
              <strong><span className={`status-pill ${selectedWorkspace.status === "ACTIVE" ? "status-good" : "status-muted"}`}><i />{humanize(selectedWorkspace.status)}</span></strong>
            </article>
            <article className="workspace-detail-item">
              <span>Created</span>
              <strong>{formatDate(selectedWorkspace.createdAt, selectedWorkspace.timezone)}</strong>
            </article>
          </div>
        </dialog>
      )}
      <section className="section-card records-card">
        <div className="panel-title-row"><div><span className="card-kicker">PLATFORM WORKSPACES</span><h2>{data.gyms.length} {data.gyms.length === 1 ? "gym" : "gyms"}</h2></div></div>
        <div className="platform-table-tools">
          <input
            className="platform-search-input"
            type="search"
            aria-label="Search platform workspaces"
            placeholder="Search by gym, slug, timezone, or status"
            value={workspaceSearch}
            onChange={(event) => setWorkspaceSearch(event.target.value)}
          />
          <span className="record-count">{filteredGyms.length} shown</span>
        </div>
        {data.gyms.length === 0 ? (
          <div className="empty-state"><strong>No workspaces yet</strong><p>Create a gym to get started.</p></div>
        ) : filteredGyms.length === 0 ? (
          <div className="empty-state"><strong>No workspaces found</strong><p>Try a different search.</p></div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Gym</th>
                  <th>Gym ID</th>
                  <th>Timezone</th>
                  <th>Accounts</th>
                  <th
                    aria-sort={
                      workspaceDateSort === "asc"
                        ? "ascending"
                        : workspaceDateSort === "desc"
                          ? "descending"
                          : "none"
                    }
                  >
                    <button
                      className="date-sort-button"
                      type="button"
                      aria-label="Sort workspaces by Created Date"
                      onClick={() => setWorkspaceDateSort((current) => current === "asc" ? "desc" : "asc")}
                    >
                      Created Date
                      <span aria-hidden="true">{workspaceDateSort === "asc" ? " ↑" : workspaceDateSort === "desc" ? " ↓" : " ↕"}</span>
                    </button>
                  </th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {sortedGyms.map((gym) => (
                  <tr key={gym.id} className="platform-workspace-row" onClick={() => setSelectedWorkspace(gym)}>
                    <td>
                      <button className="workspace-detail-trigger" type="button" onClick={() => setSelectedWorkspace(gym)} aria-haspopup="dialog" aria-label={`View details for ${gym.name}`}>
                        <strong className="cell-title">{gym.name}</strong><small className="cell-subtitle">{gym.slug}</small>
                      </button>
                    </td>
                    <td>{gym.code}</td>
                    <td>{gym.timezone}</td>
                    <td>{gym._count.users}</td>
                    <td>{formatDate(gym.createdAt, gym.timezone)}</td>
                    <td><span className={`status-pill ${gym.status === "ACTIVE" ? "status-good" : "status-muted"}`}><i />{humanize(gym.status)}</span></td>
                    <td>
                      <button className="action-button" onClick={(event) => { event.stopPropagation(); void patchPlatform({ target: "gym", id: gym.id, status: gym.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" }, onReload, onNotice, onError); }}>{gym.status === "ACTIVE" ? "Suspend" : "Reactivate"}</button>
                      <button className="action-button action-danger" onClick={(event) => { event.stopPropagation(); void deletePlatformResource("gym", gym.id, gym.name, onReload, onNotice, onError); }}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="section-card records-card">
        <div className="panel-title-row"><div><span className="card-kicker">PLATFORM ACCOUNTS</span><h2>{data.accounts.length} accounts</h2></div></div>
        <div className="platform-table-tools">
          <input
            className="platform-search-input"
            type="search"
            aria-label="Search platform accounts"
            placeholder="Search by name, email, ID, role, workspace, or status"
            value={accountSearch}
            onChange={(event) => setAccountSearch(event.target.value)}
          />
          <span className="record-count">{filteredAccounts.length} shown</span>
        </div>
        {filteredAccounts.length === 0 ? (
          <div className="empty-state">
            <strong>{data.accounts.length === 0 ? "No accounts yet" : "No accounts found"}</strong>
            <p>{data.accounts.length === 0 ? "Accounts will appear here when created." : "Try a different search."}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Account ID</th>
                  <th>Role</th>
                  <th>Workspace</th>
                  <th
                    aria-sort={
                      accountDateSort === "asc"
                        ? "ascending"
                        : accountDateSort === "desc"
                          ? "descending"
                          : "none"
                    }
                  >
                    <button
                      className="date-sort-button"
                      type="button"
                      aria-label="Sort accounts by Created Date"
                      onClick={() => setAccountDateSort((current) => current === "asc" ? "desc" : "asc")}
                    >
                      Created Date
                      <span aria-hidden="true">{accountDateSort === "asc" ? " ↑" : accountDateSort === "desc" ? " ↓" : " ↕"}</span>
                    </button>
                  </th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {sortedAccounts.map((account) => (
                  <tr key={account.id}>
                    <td><strong className="cell-title">{account.name}</strong><small className="cell-subtitle">{account.email}</small></td>
                    <td>{account.gym?.code ?? "—"}</td>
                    <td>{humanize(account.role)}</td>
                    <td>{account.gym ? `${account.gym.name} (${account.gym.code})` : "—"}</td>
                    <td>{formatDate(account.createdAt, account.gym?.timezone ?? DEFAULT_TIME_ZONE)}</td>
                    <td><span className={`status-pill ${account.status === "ACTIVE" ? "status-good" : "status-muted"}`}><i />{humanize(account.status)}</span></td>
                    <td>
                      <button className="action-button" onClick={() => void patchPlatform({ target: "account", id: account.id, status: account.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" }, onReload, onNotice, onError)}>{account.status === "ACTIVE" ? "Suspend" : "Reactivate"}</button>
                      <button className="action-button action-danger" onClick={() => void deletePlatformResource("account", account.id, account.name, onReload, onNotice, onError)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

async function patchPlatform(payload: unknown, reload: () => Promise<void>, notice: (message: string) => void, error: (message: string) => void) {
  try { await apiRequest("/api/platform", "PATCH", payload); notice("Platform record updated."); await reload(); }
  catch (requestError) { error(requestError instanceof Error ? requestError.message : "Could not update platform record."); }
}

async function deletePlatformResource(
  target: "gym" | "account",
  id: string,
  label: string,
  reload: () => Promise<void>,
  notice: (message: string) => void,
  error: (message: string) => void,
) {
  const confirmMessage =
    target === "gym"
      ? `Permanently delete workspace "${label}"?\n\nThis will delete all training plans, diet plans, attendance records, fees, payments, offers, and equipment for this workspace. Member accounts will become unassigned but are not deleted.\n\nThis cannot be undone.`
      : `Permanently delete account "${label}"?\n\nAll their sessions, attendance records, payments, and assigned training/diet plans will be removed.\n\nThis cannot be undone.`;
  if (!window.confirm(confirmMessage)) return;
  try {
    await apiRequest("/api/platform", "DELETE", { target, id });
    notice(target === "gym" ? "Workspace deleted." : "Account deleted.");
    await reload();
  } catch (requestError) {
    error(requestError instanceof Error ? requestError.message : "Could not delete this record.");
  }
}

function SystemSettings({ data, onReload, onNotice, onError }: { data: PlatformData; onReload: () => Promise<void>; onNotice: (message: string) => void; onError: (message: string) => void }) {
  const values = Object.fromEntries(data.settings.map((setting) => [setting.key, setting.value]));
  const [draft, setDraft] = useState({
    platform_name: values.platform_name ?? "Clieto Fit",
    support_email: values.support_email ?? "",
    maintenance_mode: values.maintenance_mode ?? "false",
  });
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      for (const [key, value] of Object.entries(draft)) {
        if (key === "support_email" && !value) continue;
        await apiRequest("/api/platform", "POST", { action: "set-setting", key, value });
      }
      onNotice("Platform settings saved.");
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to save platform settings.");
    }
  }
  return <section className="section-card settings-card narrow-settings"><span className="card-kicker">PLATFORM CONFIGURATION</span><h2>Set the tone</h2><p className="muted">Only known, non-secret settings can be managed here. Sensitive actions are recorded.</p><form className="form-stack settings-form" onSubmit={(event) => void save(event)}><label className="field"><span>Platform name</span><input required maxLength={80} value={draft.platform_name} onChange={(event) => setDraft({ ...draft, platform_name: event.target.value })} /></label><label className="field"><span>Support email</span><input type="email" value={draft.support_email} onChange={(event) => setDraft({ ...draft, support_email: event.target.value })} placeholder="help@example.com" /></label><label className="field"><span>Maintenance mode</span><select value={draft.maintenance_mode} onChange={(event) => setDraft({ ...draft, maintenance_mode: event.target.value })}><option value="false">Off</option><option value="true">On</option></select><small className="field-hint">This setting is informational; it does not block sign-in.</small></label><button className="button button-primary">Save settings</button></form></section>;
}

function MenuManagementPanel({
  data,
  onReload,
  onNotice,
  onError,
}: {
  data: PlatformData;
  onReload: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const roles: Array<{ id: ManagedRole; label: string }> = [
    { id: "ADMIN", label: "Gym Admin menus" },
    { id: "TRAINER", label: "Trainer menus" },
    { id: "USER", label: "Member menus" },
  ];

  async function setMenuVisibility(role: ManagedRole, menuId: string, enabled: boolean) {
    const key = roleMenuKey(role, menuId);
    setSavingKey(key);
    try {
      await apiRequest("/api/platform", "POST", {
        action: "set-menu-visibility",
        role,
        menuId,
        enabled,
      });
      await onReload();
      onNotice(`${enabled ? "Enabled" : "Hidden"} ${menuId} for ${role === "ADMIN" ? "Gym Admins" : role === "TRAINER" ? "Trainers" : "Members"}.`);
    } catch (requestError) {
      onError(requestError instanceof Error ? requestError.message : "Unable to update menu visibility.");
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <section className="role-menu-management">
      <div className="section-card settings-card role-menu-intro">
        <span className="card-kicker">ROLE MENU VISIBILITY</span>
        <h2>Choose what each role can see</h2>
        <p className="muted">Hide incomplete features from a role without changing their visibility for other roles. Gym Admin, Trainer, and Member settings are independent.</p>
      </div>
      <div className="role-menu-groups">
        {roles.map(({ id: role, label }) => (
          <section className="section-card settings-card role-menu-group" key={role}>
            <div className="role-menu-group-heading">
              <h2>{label}</h2>
              <span>{ROLE_MENUS[role].length} menus</span>
            </div>
            <div className="role-menu-list">
              {ROLE_MENUS[role].map((item) => {
                const key = roleMenuKey(role, item.id);
                const enabled = !data.disabledMenus.includes(key);
                return (
                  <label className="role-menu-row" key={item.id}>
                    <input
                      type="checkbox"
                      checked={enabled}
                      disabled={savingKey !== null}
                      onChange={(event) => void setMenuVisibility(role, item.id, event.target.checked)}
                    />
                    <span className="role-menu-icon" aria-hidden="true">{item.icon}</span>
                    <span className="role-menu-label">{item.label}</span>
                    <span className={`role-menu-state${enabled ? " role-menu-enabled" : ""}`}>
                      {savingKey === key ? "Saving…" : enabled ? "Visible" : "Hidden"}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}

function ActivityPanel({ audits }: { audits: PlatformData["audits"] }) {
  return <section className="section-card records-card"><div className="panel-title-row"><div><span className="card-kicker">SUPER ADMIN ACTIONS</span><h2>Recent platform activity</h2></div><span className="record-count">Latest {audits.length}</span></div>{audits.length === 0 ? <div className="empty-state"><strong>No activity recorded</strong><p>Platform changes will be listed here.</p></div> : <div className="activity-list">{audits.map((audit) => <article className="activity-item" key={audit.id}><span className="activity-icon">◷</span><div><strong>{humanize(audit.action)}</strong><p>{audit.actor?.name ?? "A platform administrator"} · {audit.entityType} · {audit.entityId.slice(0, 10)}</p></div><time>{formatDate(audit.createdAt)}</time></article>)}</div>}<p className="field-hint activity-note">Audit entries record action type and record ID only, not member health or payment details.</p></section>;
}

type MemberProfileTextField =
  | "lastName"
  | "bloodGroup"
  | "occupation"
  | "preferredLanguage"
  | "addressLine1"
  | "addressLine2"
  | "city"
  | "state"
  | "pinCode"
  | "country"
  | "emergencyContactName"
  | "emergencyRelationship"
  | "emergencyContactNumber"
  | "alternateContactNumber"
  | "existingMedicalConditions"
  | "previousInjuries"
  | "recentSurgeries"
  | "heartRelatedConditions"
  | "bloodPressureConditions"
  | "diabetes"
  | "breathingDifficulties"
  | "currentMedications"
  | "allergies"
  | "physicalLimitations"
  | "fitnessExperienceLevel"
  | "currentActivityLevel"
  | "previousGymExperience"
  | "preferredWorkoutTime"
  | "dietaryPreference";

type MemberProfileTextFieldSpec = {
  key: MemberProfileTextField;
  label: string;
  multiline?: boolean;
};

const memberProfileTextFields = {
  personal: [
    { key: "lastName", label: "Last name" },
    { key: "bloodGroup", label: "Blood group" },
    { key: "occupation", label: "Occupation" },
    { key: "preferredLanguage", label: "Preferred language" },
  ],
  address: [
    { key: "addressLine1", label: "Address line 1" },
    { key: "addressLine2", label: "Address line 2" },
    { key: "city", label: "City" },
    { key: "state", label: "State" },
    { key: "pinCode", label: "PIN code" },
    { key: "country", label: "Country" },
  ],
  emergency: [
    { key: "emergencyContactName", label: "Emergency contact name (recommended)" },
    { key: "emergencyRelationship", label: "Relationship (recommended)" },
    { key: "emergencyContactNumber", label: "Emergency contact number (recommended)" },
    { key: "alternateContactNumber", label: "Alternate contact number" },
  ],
  health: [
    { key: "existingMedicalConditions", label: "Existing medical conditions (recommended)", multiline: true },
    { key: "previousInjuries", label: "Previous injuries (recommended)", multiline: true },
    { key: "recentSurgeries", label: "Recent surgeries (if relevant)", multiline: true },
    { key: "heartRelatedConditions", label: "Heart-related conditions (recommended)", multiline: true },
    { key: "bloodPressureConditions", label: "Blood pressure conditions (recommended)", multiline: true },
    { key: "diabetes", label: "Diabetes (recommended)", multiline: true },
    { key: "breathingDifficulties", label: "Asthma or breathing difficulties (recommended)", multiline: true },
    { key: "currentMedications", label: "Current medications (if relevant)", multiline: true },
    { key: "allergies", label: "Allergies", multiline: true },
    { key: "physicalLimitations", label: "Physical limitations (recommended)", multiline: true },
  ],
  fitness: [
    { key: "fitnessExperienceLevel", label: "Fitness experience level" },
    { key: "currentActivityLevel", label: "Current activity level" },
    { key: "previousGymExperience", label: "Previous gym experience", multiline: true },
    { key: "preferredWorkoutTime", label: "Preferred workout time" },
    { key: "dietaryPreference", label: "Dietary preference" },
  ],
} satisfies Record<string, MemberProfileTextFieldSpec[]>;

const memberProfileNumberFields = [
  { key: "heightCm", label: "Height (cm)", max: 300 },
  { key: "currentWeightKg", label: "Current weight (kg)", max: 1000 },
  { key: "targetWeightKg", label: "Target weight (kg)", max: 1000 },
  { key: "bodyFatPercentage", label: "Body fat percentage", max: 100 },
  { key: "muscleMassKg", label: "Muscle mass (kg)", max: 1000 },
  { key: "waistMeasurementCm", label: "Waist measurement (cm)", max: 500 },
] as const;

const fitnessGoalLabels: Record<FitnessGoal, string> = {
  WEIGHT_LOSS: "Weight loss",
  WEIGHT_GAIN: "Weight gain",
  MUSCLE_BUILDING: "Muscle building",
  STRENGTH_IMPROVEMENT: "Strength improvement",
  GENERAL_FITNESS: "General fitness",
  BODY_TONING: "Body toning",
  FLEXIBILITY_MOBILITY: "Flexibility and mobility",
  ENDURANCE_IMPROVEMENT: "Endurance improvement",
  SPORTS_PERFORMANCE: "Sports performance",
  STRESS_MANAGEMENT: "Stress management",
};

const memberGenderOptions = [
  "MALE",
  "FEMALE",
] as const;

function onboardingFieldsForStep(
  step: number,
  profile: MemberProfile,
  mobileNumber: string,
): MemberProfileOnboardingFields {
  if (step === 0) {
    return {
      firstName: profile.firstName,
      lastName: profile.lastName,
      dateOfBirth: profile.dateOfBirth,
      gender: profile.gender,
      mobileNumber,
      bloodGroup: profile.bloodGroup,
      occupation: profile.occupation,
      preferredLanguage: profile.preferredLanguage,
    };
  }
  if (step === 1) {
    return {
      addressLine1: profile.addressLine1,
      addressLine2: profile.addressLine2,
      city: profile.city,
      state: profile.state,
      pinCode: profile.pinCode,
      country: profile.country,
    };
  }
  if (step === 2) {
    return {
      emergencyContactName: profile.emergencyContactName,
      emergencyRelationship: profile.emergencyRelationship,
      emergencyContactNumber: profile.emergencyContactNumber,
      alternateContactNumber: profile.alternateContactNumber,
    };
  }
  if (step === 3) {
    return {
      existingMedicalConditions: profile.existingMedicalConditions,
      previousInjuries: profile.previousInjuries,
      recentSurgeries: profile.recentSurgeries,
      heartRelatedConditions: profile.heartRelatedConditions,
      bloodPressureConditions: profile.bloodPressureConditions,
      diabetes: profile.diabetes,
      breathingDifficulties: profile.breathingDifficulties,
      currentMedications: profile.currentMedications,
      allergies: profile.allergies,
      physicalLimitations: profile.physicalLimitations,
      doctorClearanceStatus: profile.doctorClearanceStatus,
      screeningStatus: profile.screeningStatus,
    };
  }
  if (step === 4) {
    return {
      heightCm: profile.heightCm,
      currentWeightKg: profile.currentWeightKg,
      targetWeightKg: profile.targetWeightKg,
      bodyFatPercentage: profile.bodyFatPercentage,
      muscleMassKg: profile.muscleMassKg,
      waistMeasurementCm: profile.waistMeasurementCm,
      fitnessExperienceLevel: profile.fitnessExperienceLevel,
      currentActivityLevel: profile.currentActivityLevel,
      previousGymExperience: profile.previousGymExperience,
      preferredWorkoutTime: profile.preferredWorkoutTime,
      dietaryPreference: profile.dietaryPreference,
    };
  }
  if (step === 5) return { fitnessGoals: profile.fitnessGoals };
  return {};
}

function ProfilePanel({
  principal,
  initialProfile,
  photoPreviewUrl,
  onPhotoPreviewChange,
  onboardingStep,
  onboardingComplete,
  onProfileSaved,
  onNotice,
  onError,
  onUpdated,
}: {
  principal: Principal;
  initialProfile: MemberProfileResponse;
  photoPreviewUrl: string | null;
  onPhotoPreviewChange: (url: string | null) => void;
  onboardingStep: number;
  onboardingComplete: boolean;
  onProfileSaved: (profile: MemberProfileResponse) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
  onUpdated: () => Promise<void>;
}) {
  const [profile, setProfile] = useState(initialProfile.profile);
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [mobileNumber, setMobileNumber] = useState(initialProfile.mobileNumber ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [wizardError, setWizardError] = useState("");

  function updateTextField<K extends MemberProfileTextField>(key: K, value: MemberProfile[K]) {
    setProfile((current) => ({ ...current, [key]: value }));
  }

  function renderTextFields(fields: readonly MemberProfileTextFieldSpec[]) {
    return fields.map((field) => (
      <label className={`field${field.multiline ? " profile-field-wide" : ""}`} key={field.key}>
        <span>{field.label}</span>
        {field.multiline ? (
          <textarea
            maxLength={4000}
            rows={3}
            value={profile[field.key] ?? ""}
            onChange={(event) => updateTextField(field.key, event.target.value || null)}
          />
        ) : (
          <input
            type={field.key === "emergencyContactNumber" || field.key === "alternateContactNumber" ? "tel" : "text"}
            value={profile[field.key] ?? ""}
            onChange={(event) => updateTextField(field.key, event.target.value || null)}
          />
        )}
      </label>
    ));
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profile.fitnessGoals.length === 0) {
      onError("Select at least one fitness goal before saving your profile.");
      return;
    }
    setBusy(true);
    onError("");
    try {
      const saved = await apiRequest<MemberProfileResponse>("/api/member-profile", "PATCH", {
        ...profile,
        mobileNumber,
      });
      setProfile(saved.profile);
      setMobileNumber(saved.mobileNumber ?? "");
      onProfileSaved(saved);
      onNotice(saved.profileComplete ? "Your profile is updated." : "Profile saved. Complete the required fields to continue.");
      try {
        await onUpdated();
      } catch (error) {
        onError(
          error instanceof Error
            ? `Profile saved, but the portal information could not be refreshed: ${error.message}`
            : "Profile saved, but the portal information could not be refreshed.",
        );
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to update your profile.");
    } finally {
      setBusy(false);
    }
  }

  async function submitOnboardingStep(skip: boolean, event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (
      !skip &&
      onboardingStep === MEMBER_PROFILE_DECLARATION_STEP_INDEX &&
      !declarationAccepted
    ) {
      setWizardError("Accept the member declaration to continue.");
      onError("Accept the member declaration to continue.");
      return;
    }
    if (
      !skip &&
      onboardingStep === MEMBER_PROFILE_ONBOARDING_SECTIONS.length - 1 &&
      profile.fitnessGoals.length === 0
    ) {
      setWizardError("Select at least one fitness goal to continue.");
      onError("Select at least one fitness goal to continue.");
      return;
    }
    setBusy(true);
    setWizardError("");
    onError("");
    try {
      const saved = await apiRequest<MemberProfileResponse>(
        "/api/member-profile/onboarding",
        "PATCH",
        {
          stepIndex: onboardingStep,
          skip,
          ...(onboardingStep === MEMBER_PROFILE_DECLARATION_STEP_INDEX
            ? { declarationAccepted }
            : {}),
          profile: skip
            ? {}
            : onboardingFieldsForStep(onboardingStep, profile, mobileNumber),
        },
      );
      setProfile(saved.profile);
      setMobileNumber(saved.mobileNumber ?? "");
      onProfileSaved(saved);
      onNotice(
        saved.onboardingComplete
          ? "Profile complete. Welcome to your member portal."
          : `${MEMBER_PROFILE_ONBOARDING_SECTIONS[saved.onboardingStep - 1]} saved.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to save this profile section.";
      setWizardError(message);
      onError(message);
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    onError("");
    try {
      await apiRequest("/api/account", "PATCH", { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      onNotice("Your password is updated.");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to update your password.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadPhoto(event: FormEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    onError("");
    const previewUrl = URL.createObjectURL(file);
    onPhotoPreviewChange(previewUrl);
    try {
      const form = new FormData();
      form.append("photo", file);
      const response = await fetch(apiUrl("/api/member-profile/photo"), {
        method: "PUT",
        credentials: "include",
        body: form,
      });
      const result = await readApiJson<{ error?: string; profilePhotoUrl?: string; warning?: string }>(response);
      if (!response.ok) throw new Error(result.error ?? "Unable to upload your profile photo.");
      const updatedProfile = { ...profile, profilePhotoUrl: result.profilePhotoUrl ?? profile.profilePhotoUrl };
      setProfile(updatedProfile);
      onProfileSaved({ ...initialProfile, profile: updatedProfile });
      onNotice(result.warning ?? "Profile photo updated.");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to upload your profile photo.");
    } finally {
      onPhotoPreviewChange(null);
      URL.revokeObjectURL(previewUrl);
      setPhotoBusy(false);
      input.value = "";
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    onError("");
    try {
      const response = await fetch(apiUrl("/api/member-profile/photo"), {
        method: "DELETE",
        credentials: "include",
      });
      const result = await readApiJson<{ error?: string; warning?: string }>(response);
      if (!response.ok) throw new Error(result.error ?? "Unable to remove your profile photo.");
      const updatedProfile = { ...profile, profilePhotoUrl: null };
      setProfile(updatedProfile);
      onProfileSaved({ ...initialProfile, profile: updatedProfile });
      onNotice(result.warning ?? "Profile photo removed.");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to remove your profile photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  const bmi = profile.heightCm && profile.currentWeightKg
    ? Number((profile.currentWeightKg / ((profile.heightCm / 100) ** 2)).toFixed(1))
    : null;

  const sectionContent = [
    <section className="section-card settings-card profile-section-card" key="personal">
      <span className="card-kicker">PERSONAL INFORMATION</span>
      <h2>Your profile</h2>
      <div className="profile-fields-grid">
        <label className="field"><span>Member ID</span><input value={profile.memberId} readOnly /></label>
        <label className="field"><span>Email address</span><input type="email" value={initialProfile.email} readOnly /></label>
        <label className="field"><span>First name <b>Required</b></span><input required minLength={1} maxLength={100} value={profile.firstName} onChange={(event) => setProfile({ ...profile, firstName: event.target.value })} /></label>
        {renderTextFields(memberProfileTextFields.personal.slice(0, 1))}
        <label className="field"><span>Date of birth (must be 18 or older) <b>Required</b></span><input required type="date" max={latestAdultDateOfBirth(new Date(), DEFAULT_TIME_ZONE)} value={profile.dateOfBirth ?? ""} onChange={(event) => setProfile({ ...profile, dateOfBirth: event.target.value || null })} /></label>
        <label className="field"><span>Gender</span><select value={profile.gender ?? ""} onChange={(event) => setProfile({ ...profile, gender: memberGenderOptions.find((gender) => gender === event.target.value) ?? null })}><option value="">Select if you wish</option><option value="MALE">Male</option><option value="FEMALE">Female</option></select></label>
        <label className="field"><span>Mobile number <b>Required</b></span><input required type="tel" autoComplete="tel" inputMode="tel" maxLength={25} value={mobileNumber} onChange={(event) => setMobileNumber(event.target.value)} placeholder="+1 555 123 4567" /></label>
        {renderTextFields(memberProfileTextFields.personal.slice(1))}
        <div className="profile-photo-field">
          <span className="field-label">Profile photo</span>
          <div className="profile-photo-controls">
            {photoPreviewUrl
              ? <Image src={photoPreviewUrl} alt="Your profile photo" width={76} height={76} unoptimized />
              : profile.profilePhotoUrl
                ? <Image src={apiUrl(profile.profilePhotoUrl)} alt="Your profile photo" width={76} height={76} unoptimized />
                : <div className="profile-photo-placeholder">Photo</div>}
            <label className="button button-outline upload-label">{photoBusy ? "Uploading..." : "Choose photo"}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void uploadPhoto(event)} disabled={photoBusy} /></label>
            {profile.profilePhotoUrl && <button className="button button-quiet" type="button" onClick={() => void removePhoto()} disabled={photoBusy}>Remove</button>}
          </div>
          <small className="field-hint">PNG, JPEG, or WebP up to 2 MB.</small>
        </div>
      </div>
    </section>,
    <section className="section-card settings-card profile-section-card" key="address">
      <span className="card-kicker">ADDRESS INFORMATION</span>
      <h2>Where to find you</h2>
      <div className="profile-fields-grid">{renderTextFields(memberProfileTextFields.address)}</div>
    </section>,
    <section className="section-card settings-card profile-section-card" key="emergency">
      <span className="card-kicker">EMERGENCY CONTACT</span>
      <h2>Someone we can reach</h2>
      <div className="profile-fields-grid">{renderTextFields(memberProfileTextFields.emergency)}</div>
    </section>,
    <section className="section-card settings-card profile-section-card" key="health">
      <span className="card-kicker">HEALTH & MEDICAL</span>
      <h2>Share only what you’re comfortable sharing</h2>
      <p className="muted">These details are sensitive and are visible only to you and Gym Admins at your gym. They are optional. Complete the official PAR-Q+ questionnaire with your gym or health professional; this portal stores completion and follow-up status only.</p>
      <div className="profile-fields-grid">
        {renderTextFields(memberProfileTextFields.health)}
        <label className="field"><span>Doctor’s clearance (if required)</span><select value={profile.doctorClearanceStatus ?? ""} onChange={(event) => setProfile({ ...profile, doctorClearanceStatus: event.target.value ? DOCTOR_CLEARANCE_STATUSES.find((status) => status === event.target.value) ?? null : null })}><option value="">Not provided</option><option value="NOT_REQUIRED">Not required</option><option value="PENDING">Pending</option><option value="CLEARED">Cleared</option></select></label>
        <label className="field"><span>Health screening questionnaire (PAR-Q+) (recommended)</span><select value={profile.screeningStatus} onChange={(event) => setProfile({ ...profile, screeningStatus: PROFILE_SCREENING_STATUSES.find((status) => status === event.target.value) ?? "NOT_COMPLETED" })}><option value="NOT_COMPLETED">Not completed</option><option value="COMPLETED_NO_FOLLOW_UP">Completed, no follow-up indicated</option><option value="FOLLOW_UP_RECOMMENDED">Completed, follow-up recommended</option></select></label>
      </div>
    </section>,
    <section className="section-card settings-card profile-section-card" key="fitness">
      <span className="card-kicker">FITNESS PROFILE</span>
      <h2>Your starting point</h2>
      <div className="profile-fields-grid">
        {memberProfileNumberFields.map(({ key, label, max }) => (
          <label className="field" key={key}>
            <span>{label}</span>
            <input type="number" min="0" max={max} step="any" value={profile[key] ?? ""} onChange={(event) => setProfile({ ...profile, [key]: event.target.value ? Number(event.target.value) : null })} />
          </label>
        ))}
        <label className="field"><span>BMI (calculated)</span><input value={bmi ?? "Enter height and current weight"} readOnly /></label>
        {renderTextFields(memberProfileTextFields.fitness)}
      </div>
    </section>,
    <section className="section-card settings-card profile-section-card" key="goals">
      <span className="card-kicker">FITNESS GOALS</span>
      <h2>What would you like to work toward? <b className="required-field-mark">Required</b></h2>
      {profile.fitnessGoals.length === 0 && <p className="profile-required-notice muted">Select at least one fitness goal.</p>}
      <div className="fitness-goals-grid">
        {FITNESS_GOALS.map((goal) => (
          <label className="fitness-goal-option" key={goal}>
            <input
              type="checkbox"
              checked={profile.fitnessGoals.includes(goal)}
              onChange={() => setProfile({
                ...profile,
                fitnessGoals: profile.fitnessGoals.includes(goal)
                  ? profile.fitnessGoals.filter((selected) => selected !== goal)
                  : [...profile.fitnessGoals, goal],
              })}
            />
            <span>{fitnessGoalLabels[goal]}</span>
          </label>
        ))}
      </div>
    </section>,
  ];

  if (!onboardingComplete) {
    const activeStep = Math.min(onboardingStep, MEMBER_PROFILE_ONBOARDING_SECTIONS.length - 1);
    return (
      <div className="member-profile-onboarding">
        <section className="section-card settings-card profile-section-card member-profile-wizard" aria-labelledby="member-profile-wizard-title">
          <header className="platform-modal-heading">
            <div>
              <span className="card-kicker">MEMBER ONBOARDING · STEP {activeStep + 1} OF {MEMBER_PROFILE_ONBOARDING_SECTIONS.length}</span>
              <h2 id="member-profile-wizard-title">{MEMBER_PROFILE_ONBOARDING_SECTIONS[activeStep]}</h2>
              <p className="muted">Save this section to continue. Optional sections can be skipped, and you’ll resume here next time.</p>
            </div>
          </header>
          <div className="profile-wizard-progress" role="progressbar" aria-valuemin={1} aria-valuemax={MEMBER_PROFILE_ONBOARDING_SECTIONS.length} aria-valuenow={activeStep + 1}>
            <span style={{ width: `${((activeStep + 1) / MEMBER_PROFILE_ONBOARDING_SECTIONS.length) * 100}%` }} />
          </div>
          {wizardError && <div className="alert alert-error" role="alert">{wizardError}</div>}
          <form onSubmit={(event) => void submitOnboardingStep(false, event)}>
            {sectionContent[activeStep]}
            {activeStep === MEMBER_PROFILE_DECLARATION_STEP_INDEX && (
              <label className="member-declaration-checkbox member-declaration-submit">
                <input
                  type="checkbox"
                  required
                  checked={declarationAccepted}
                  onChange={(event) => setDeclarationAccepted(event.target.checked)}
                />
                <span>I hereby confirm that the information provided is accurate and complete. I agree to follow the gym rules, safety guidelines, and trainer instructions. I understand that fitness activities involve physical risks and participate at my own responsibility.</span>
              </label>
            )}
            <div className="profile-wizard-actions">
              {activeStep > 0 &&
                activeStep < MEMBER_PROFILE_ONBOARDING_SECTIONS.length - 1 &&
                activeStep !== MEMBER_PROFILE_DECLARATION_STEP_INDEX && (
                <button className="button button-quiet" type="button" disabled={busy} onClick={() => void submitOnboardingStep(true)}>
                  Skip section
                </button>
              )}
              <button className="button button-primary" disabled={busy || photoBusy}>
                {busy
                  ? "Saving..."
                  : activeStep === MEMBER_PROFILE_ONBOARDING_SECTIONS.length - 1
                    ? "Finish and open portal"
                    : "Save & continue"}
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="member-profile-layout">
      <form className="member-profile-form" onSubmit={(event) => void saveProfile(event)}>
        {sectionContent[0]}
        {sectionContent[5]}
        {sectionContent.slice(1, 5)}
        <button className="button button-primary profile-save-button" disabled={busy}>
          {busy ? "Saving profile..." : "Save profile"}
        </button>
      </form>

      <section className="section-card settings-card profile-section-card password-section">
        <span className="card-kicker">CHANGE PASSWORD</span>
        <form className="form-stack settings-form" onSubmit={(event) => void changePassword(event)}>
          <label className="field"><span>Current password</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label>
          <label className="field"><span>New password</span><input type="password" autoComplete="new-password" minLength={12} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required /></label>
          <button className="button button-outline" disabled={busy}>{busy ? "Saving..." : "Update password"}</button>
        </form>
        <p className="field-hint">Account email: {initialProfile.email} · {principal.gymName ?? "Clieto Fit"}</p>
      </section>
    </div>
  );
}

function pageDescription(module: Module, role: Role, gymName?: string): string {
  if (module === "overview") return role === "PLATFORM_ADMIN" ? "A clear view across every workspace, with the right boundaries." : role === "ADMIN" ? `A little structure goes a long way at ${gymName ?? "your gym"}.` : role === "TRAINER" ? `Build training plans for members at ${gymName ?? "your gym"}.` : "Your next small step is waiting for you.";
  if (module === "shift-management") return role === "ADMIN" ? "Assign gym Members to Trainers and manage those assignments." : "Assign Members to yourself and manage your roster.";
  if (module === "member-shift-management") return "Create and manage member schedules for your gym.";
  if (module === "members" && role === "TRAINER") return "Create member accounts and view active members at your gym.";
  if (module === "expenditure-management") return "Record, monitor, and report gym expenses, vendors, recurring payments, and budgets.";
  if (module === "monthly-revenue") return "Review monthly membership revenue, refunds, payment methods, and transaction-level reports.";
  if (module === "client-subscriptions") return "Assign membership plans to gym members and manage subscription access.";
  if (module === "trainer-attendance") return "Check in and out, review your attendance history, and track your working hours for a selected date range.";
  if (module === "trainer-management") return "Create Trainer accounts for your gym, update their details, and manage access.";
  if (module === "payments") return role === "USER" ? "A transparent history of membership payments and remaining balances." : "Record full or partial member payments and track each installment.";
  if (module === "attendance") return role === "USER" ? "Your check-ins, in your gym’s local time." : role === "ADMIN" ? "Switch between member and trainer attendance to monitor your gym." : "A quick view of gym check-ins and daily momentum.";
  if (module === "platform") return "Set up gyms and keep platform accounts in the right hands.";
  if (module === "gym-settings") return "View your gym name and manage the timezone and member-facing logo.";
  if (module === "system-settings") return "A small set of platform-wide operational preferences.";
  if (module === "activity") return "A traceable history of sensitive platform-level changes.";
  if (module === "tickets") return role === "PLATFORM_ADMIN" ? "Review, prioritize, and resolve support requests from across the platform." : "Report an issue and track updates from the Platform Administrator.";
  if (module === "profile") return "Manage the details and password for your own account.";
  if (module === "smart-explorer") return "Explore muscle groups, exercise ideas, and your trainer-assigned workouts.";
  if (module === "admin-profile") return "View and update your personal and address details.";
  return "Everything you need, with access scoped to the right people.";
}

function recordHeading(module: Module, count: number): string {
  if (module === "members") return `${count} ${count === 1 ? "member" : "members"}`;
  if (module === "trainer-management") return `${count} ${count === 1 ? "trainer" : "trainers"}`;
  if (module === "training") return "Training plans";
  if (module === "diets") return "Diet guidance";
  if (module === "attendance") return "Check-in history";
  if (module === "fees") return "Membership fees";
  if (module === "payments") return "Payment history";
  if (module === "offers") return "Offers";
  return "Gym equipment";
}

function submitLabel(module: Module): string {
  const labels: Partial<Record<Module, string>> = {
    members: "Create member",
    "trainer-management": "Create Trainer",
    training: "Add training plan",
    diets: "Add diet guidance",
    attendance: "Record check-in",
    fees: "Create fee structure",
    payments: "Add payment record",
    offers: "Create offer",
    equipment: "Add equipment",
  };
  return labels[module] ?? "Add record";
}

function singularLabel(module: Module): string {
  const labels: Partial<Record<Module, string>> = {
    members: "member",
    "trainer-management": "Trainer",
    training: "training plan",
    diets: "diet guidance",
    fees: "fee structure",
    payments: "payment record",
    offers: "offer",
    equipment: "equipment",
  };
  return labels[module] ?? "record";
}

function humanize(value: string): string {
  return value.toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function membershipPlanAccessSummary(plan: Record<string, unknown>) {
  const access = plan.accessType === "LIMITED_ACCESS" ? "Limited access" : "Full access";
  const timing = plan.gymAccessTiming === "MORNING"
    ? "Morning"
    : plan.gymAccessTiming === "EVENING"
      ? "Evening"
      : "All day";
  const accessDays = Array.isArray(plan.accessDays)
    ? plan.accessDays.filter((day): day is string => typeof day === "string")
    : [];
  const schedule = plan.weeklyAccess === "WEEKDAYS"
    ? "Weekdays"
    : plan.weeklyAccess === "SELECTED_DAYS"
      ? `Selected days: ${accessDays.length > 0 ? accessDays.map(humanize).join(", ") : "None"}`
      : "All days";
  const benefits = [
    { label: "Personal training", included: plan.personalTrainingIncluded },
    { label: "Group classes", included: plan.groupClassesIncluded },
    { label: "Locker access", included: plan.lockerAccessIncluded },
  ].filter((benefit) => benefit.included === true).map((benefit) => benefit.label);

  return {
    access: `${access} · ${timing}`,
    schedule,
    benefits: benefits.length > 0 ? `Included: ${benefits.join(", ")}` : "No additional benefits included",
  };
}

function membershipPlanPricing(plan: Record<string, unknown>) {
  const membershipPriceMinor = Number(plan.promotionalAmountMinor ?? plan.amountMinor ?? 0);
  const joiningFeeMinor = Number(plan.joiningFeeMinor ?? 0);
  const personalTrainingIncluded = plan.personalTrainingIncluded === true;
  const personalTrainingFeeMinor = personalTrainingIncluded ? Number(plan.personalTrainingFeeMinor ?? 0) : 0;
  const subtotalMinor = membershipPriceMinor + joiningFeeMinor + personalTrainingFeeMinor;
  const taxMinor = Math.round(subtotalMinor * Number(plan.taxPercentMinor ?? 0) / 100000);

  return {
    membershipPriceMinor,
    joiningFeeMinor,
    personalTrainingIncluded,
    personalTrainingFeeMinor,
    subtotalMinor,
    taxMinor,
    totalMinor: subtotalMinor + taxMinor,
  };
}

function membershipPlanBenefitItems(plan: Record<string, unknown>) {
  const benefits = [
    { label: "Personal training", included: plan.personalTrainingIncluded === true },
    { label: "Group classes", included: plan.groupClassesIncluded === true },
    { label: "Locker access", included: plan.lockerAccessIncluded === true },
  ];
  const standardBenefitLabels = new Set(benefits.map((benefit) => benefit.label.toLowerCase()));
  const services = Array.isArray(plan.includedServices)
    ? plan.includedServices
      .filter((service): service is string => typeof service === "string")
      .map((service) => service.trim())
      .filter((service) => service.length > 0 && !standardBenefitLabels.has(service.toLowerCase()))
    : [];

  return [
    ...benefits,
    ...services.map((label) => ({ label, included: true })),
  ];
}

function initials(name: string): string {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase();
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "there";
}

function greeting(timeZone = DEFAULT_TIME_ZONE): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  return hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
}
