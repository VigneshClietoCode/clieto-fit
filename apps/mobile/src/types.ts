export type Role = "PLATFORM_ADMIN" | "ADMIN" | "TRAINER" | "USER";

export type Principal = {
  id: string;
  email: string;
  name: string;
  role: Role;
  gymId: string | null;
  gymName: string | null;
  gymTimezone: string | null;
  feeId: string | null;
};

export type PortalMetrics = {
  gyms?: number;
  admins?: number;
  members?: number;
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

export type PortalResponse = {
  user: Principal;
  gym?: {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    logoUrl: string | null;
  };
  metrics: PortalMetrics;
  disabledMenus: string[];
};

export type RecordSummary = {
  id: string;
  name?: string;
  email?: string;
  status?: string;
  fee?: { id?: string; name: string; amountCents: number } | null;
  feeId?: string | null;
  memberId?: string;
  memberCode?: string | null;
  phone?: string | null;
  title?: string;
  details?: string;
  member?: { id: string; name: string; memberCode?: string | null; email?: string | null; phone?: string | null };
  user?: { id: string; name: string };
  localDate?: string;
  checkedAt?: string;
  amountCents?: number;
  expectedCents?: number;
  pendingBalanceCents?: number;
  paymentType?: "FULL" | "PARTIAL";
  paymentMethod?: string | null;
  transactionRef?: string | null;
  currency?: string;
  clientSubscriptionId?: string | null;
  clientSubscription?: {
    expectedAmountMinor: number;
    plan: { id: string; name: string };
  } | null;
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
  billingMonth?: string;
  dueAt?: string | null;
  recordedAt?: string;
  active?: boolean;
  description?: string;
  enabled?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  createdAt?: string;
};

export type Section =
  | "overview"
  | "members"
  | "trainer-management"
  | "shift-management"
  | "member-shift-management"
  | "training"
  | "diets"
  | "attendance"
  | "attendance-qr"
  | "fees"
  | "payments"
  | "offers"
  | "equipment"
  | "membership-plans"
  | "client-subscriptions"
  | "gym-payments"
  | "gym-platform-plan"
  | "monthly-revenue"
  | "expenditure-management"
  | "platform"
  | "platform-subscriptions"
  | "menu-management"
  | "system-settings"
  | "activity"
  | "tickets"
  | "gym-settings"
  | "my-subscription"
  | "available-memberships"
  | "trainer-attendance"
  | "smart-explorer"
  | "admin-profile"
  | "profile"

export type SectionConfig = {
  id: Section;
  label: string;
  resource?: Exclude<Section, "overview">;
};

export type MobileModuleProps = {
  token: string;
  section: Section;
  data: Record<string, unknown> | null;
  onReload: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
  onLogout?: () => Promise<void>;
};
