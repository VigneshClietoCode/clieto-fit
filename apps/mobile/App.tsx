import { StatusBar } from "expo-status-bar";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  Component,
  type ErrorInfo,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import {
  ApiError,
  checkIn,
  checkInWithQr,
  getCurrentUser,
  getMemberProfile,
  getMobileSection,
  getPortal,
  getRecords,
  signIn,
  signInWithGoogle,
  signOut,
} from "./src/api";
import MemberProfileScreen from "./src/MemberProfileScreen";
import AttendanceQrScanner from "./src/AttendanceQrScanner";
import MobileRecordManager from "./src/MobileRecordManager";
import { PlatformAdminMobileModule } from "./src/PlatformAdminMobileModules";
import GymAdminMobileModule from "./src/GymAdminMobileModules";
import StaffMemberMobileModule from "./src/StaffMemberMobileModules";
import MobileSmartMuscleExplorer from "./src/MobileSmartMuscleExplorer";
import type { MemberProfileResponse } from "@clieto-fit/shared/member-profile";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import type {
  PortalMetrics,
  PortalResponse,
  Principal,
  RecordSummary,
  Role,
  Section,
  SectionConfig,
} from "./src/types";

const TOKEN_KEY = "clieto-fit.session-token";
const THEME_KEY = "clieto-fit-theme";
type Theme = "dark" | "light";

WebBrowser.maybeCompleteAuthSession();

const sectionsByRole: Record<Role, SectionConfig[]> = {
  PLATFORM_ADMIN: [
    { id: "overview", label: "Platform Overview" },
    { id: "platform", label: "Gyms & Accounts" },
    { id: "platform-subscriptions", label: "Subscriptions" },
    { id: "menu-management", label: "Menu management" },
    { id: "system-settings", label: "System settings" },
    { id: "activity", label: "Audit activity" },
    { id: "tickets", label: "Tickets" },
  ],
  ADMIN: [
    { id: "overview", label: "Overview" },
    { id: "members", label: "Members", resource: "members" },
    { id: "trainer-management", label: "Trainers", resource: "trainer-management" },
    { id: "shift-management", label: "Trainer shifts" },
    { id: "member-shift-management", label: "Member shifts" },
    { id: "membership-plans", label: "Membership plans" },
    { id: "client-subscriptions", label: "Subscriptions" },
    { id: "gym-payments", label: "Payments & receipts" },
    { id: "gym-platform-plan", label: "Platform plan" },
    { id: "monthly-revenue", label: "Monthly revenue" },
    { id: "expenditure-management", label: "Expenditure" },
    { id: "training", label: "Training", resource: "training" },
    { id: "diets", label: "Diet guidance", resource: "diets" },
    { id: "attendance", label: "Attendance", resource: "attendance" },
    { id: "fees", label: "Fees", resource: "fees" },
    { id: "payments", label: "Payments", resource: "payments" },
    { id: "offers", label: "Offers", resource: "offers" },
    { id: "equipment", label: "Equipment", resource: "equipment" },
    { id: "attendance-qr", label: "Attendance QR" },
    { id: "admin-profile", label: "My profile" },
    { id: "gym-settings", label: "Gym settings" },
    { id: "tickets", label: "Tickets" },
  ],
  TRAINER: [
    { id: "overview", label: "Overview" },
    { id: "members", label: "Members", resource: "members" },
    { id: "shift-management", label: "My shifts" },
    { id: "member-shift-management", label: "Member shifts" },
    { id: "trainer-attendance", label: "Attendance" },
    { id: "training", label: "Training", resource: "training" },
    { id: "diets", label: "Diet guidance", resource: "diets" },
    { id: "tickets", label: "Tickets" },
  ],
  USER: [
    { id: "overview", label: "Overview" },
    { id: "profile", label: "My profile" },
    { id: "available-memberships", label: "Memberships" },
    { id: "my-subscription", label: "My subscription" },
    { id: "member-shift-management", label: "My shifts" },
    { id: "training", label: "My training", resource: "training" },
    { id: "smart-explorer", label: "Smart Muscle Explorer" },
    { id: "diets", label: "Diet guidance", resource: "diets" },
    { id: "attendance", label: "Attendance", resource: "attendance" },
    { id: "fees", label: "Membership fee", resource: "fees" },
    { id: "payments", label: "Payments", resource: "payments" },
    { id: "offers", label: "Offers", resource: "offers" },
    { id: "equipment", label: "Equipment", resource: "equipment" },
    { id: "tickets", label: "Support tickets" },
  ],
};

const roleOptions: { value: Role; label: string }[] = [
  { value: "USER", label: "Member" },
  { value: "ADMIN", label: "Gym admin" },
  { value: "TRAINER", label: "Trainer" },
  { value: "PLATFORM_ADMIN", label: "Platform administrator" },
];

const sectionTitles: Record<Section, string> = {
  overview: "Your overview",
  members: "Gym members",
  "trainer-management": "Trainers",
  "shift-management": "Shift management",
  "member-shift-management": "Member shifts",
  training: "Training plans",
  diets: "Diet guidance",
  attendance: "Attendance",
  "attendance-qr": "Attendance QR",
  fees: "Fee structures",
  payments: "Payment history",
  offers: "Gym offers",
  equipment: "Equipment",
  "membership-plans": "Membership plans",
  "client-subscriptions": "Membership subscriptions",
  "gym-payments": "Payments & receipts",
  "gym-platform-plan": "Gym platform plan",
  "monthly-revenue": "Monthly revenue",
  "expenditure-management": "Expenditure management",
  platform: "Gyms & accounts",
  "platform-subscriptions": "Subscription plans",
  "menu-management": "Menu management",
  "system-settings": "System settings",
  activity: "Audit activity",
  tickets: "Support tickets",
  "gym-settings": "Gym settings",
  "my-subscription": "My subscription",
  "available-memberships": "Available memberships",
  "trainer-attendance": "My attendance",
  "smart-explorer": "Smart muscle explorer",
  "admin-profile": "My profile",
  profile: "My profile",
};

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

function money(cents?: number | null): string {
  if (typeof cents !== "number") return "—";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

function moneyMinor(amount?: number | null): string {
  if (typeof amount !== "number") return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount / 100);
}

function humanizeMobile(value: unknown): string {
  return String(value ?? "—")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function displayDate(value?: string | null, timeZone = DEFAULT_TIME_ZONE): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone }).format(date);
}

function roleName(role: Role): string {
  return roleOptions.find((option) => option.value === role)?.label ?? "Member";
}

async function getSavedSession(): Promise<{
  token: string;
  user: Principal;
} | null> {
  const savedToken = await SecureStore.getItemAsync(TOKEN_KEY);
  if (!savedToken) return null;
  try {
    const { user } = await getCurrentUser(savedToken);
    return { token: savedToken, user };
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 401) {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
      return null;
    }
    throw caught;
  }
}

function LoginScreen({
  onLogin,
  onGoogleLogin,
  theme,
  onToggleTheme,
  themeError,
  error,
  startupError,
  onRetry,
}: {
  onLogin: (email: string, password: string, role: Role) => Promise<void>;
  onGoogleLogin: (idToken: string) => Promise<void>;
  theme: Theme;
  onToggleTheme: () => void;
  themeError: string;
  error: string;
  startupError: string;
  onRetry: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [role, setRole] = useState<Role>("USER");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const handledGoogleResponse = useRef(false);
  const backgroundPlayer = useVideoPlayer(
    require("../web/public/videos/login-gym-background.mp4"),
    (player) => {
      player.loop = true;
      player.muted = true;
    },
  );
  const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const googleAndroidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID?.trim();
  const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  const googleConfigured =
    Platform.OS === "ios"
      ? Boolean(googleIosClientId)
      : Platform.OS === "android"
        ? Boolean(googleAndroidClientId)
        : Boolean(googleWebClientId);
  const [googleRequest, googleResponse, promptGoogle] = Google.useIdTokenAuthRequest(
    {
      iosClientId: googleIosClientId || "not-configured.apps.googleusercontent.com",
      androidClientId: googleAndroidClientId || "not-configured.apps.googleusercontent.com",
      webClientId: googleWebClientId || "not-configured.apps.googleusercontent.com",
    },
  );

  useEffect(() => {
    let active = true;
    const syncPlayback = (reduceMotion: boolean) => {
      if (!active) return;
      if (reduceMotion) backgroundPlayer.pause();
      else backgroundPlayer.play();
    };
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", syncPlayback);
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(syncPlayback)
      .catch((caught: unknown) => {
        console.warn("Login background video motion preference could not be read.", caught);
      });
    return () => {
      active = false;
      subscription.remove();
      backgroundPlayer.pause();
    };
  }, [backgroundPlayer]);

  useEffect(() => {
    if (googleResponse?.type !== "success") return;
    if (handledGoogleResponse.current) return;
    const idToken =
      googleResponse.authentication?.idToken
      ?? googleResponse.params?.id_token;
    if (!idToken) return;
    handledGoogleResponse.current = true;
    setGoogleBusy(true);
    void onGoogleLogin(idToken).finally(() => setGoogleBusy(false));
  }, [googleResponse, onGoogleLogin]);

  const submit = async () => {
    setBusy(true);
    try {
      await onLogin(email.trim(), password, role);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <VideoView
        accessibilityElementsHidden
        allowsVideoFrameAnalysis={false}
        contentFit="cover"
        nativeControls={false}
        player={backgroundPlayer}
        pointerEvents="none"
        surfaceType="textureView"
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.loginVideoOverlay,
          { backgroundColor: theme === "dark" ? "rgba(0,0,0,0.72)" : "rgba(255,255,255,0.76)" },
        ]}
      />
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <KeyboardAvoidingView
        style={styles.loginKeyboard}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.loginScroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.loginCard}>
            <View style={styles.loginTopRow}>
              <View style={styles.brandMark}>
                <Text style={styles.brandMarkText}>C</Text>
              </View>
              <ThemeButton theme={theme} onPress={onToggleTheme} />
            </View>
            <Text style={styles.brandName}>clieto<Text style={styles.brandAccent}>fit</Text></Text>
            <Text style={styles.loginEyebrow}>WELCOME BACK</Text>
            <Text style={styles.loginTitle}>Sign in to your account</Text>
            <Text style={styles.mutedText}>Enter your credentials or continue with Google.</Text>

            {googleConfigured ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !googleRequest || googleBusy }}
                  disabled={!googleRequest || googleBusy}
                  onPress={() => void promptGoogle()}
                  style={({ pressed }) => [
                    styles.googleButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  {googleBusy ? (
                    <ActivityIndicator color={COLORS.ink} />
                  ) : (
                    <Text style={styles.googleButtonText}>G  Continue with Google</Text>
                  )}
                </Pressable>
                <View style={styles.loginDivider}>
                  <View style={styles.loginDividerLine} />
                  <Text style={styles.loginDividerText}>or</Text>
                  <View style={styles.loginDividerLine} />
                </View>
              </>
            ) : null}

            <Text style={styles.fieldLabel}>Sign in as</Text>
            <View style={styles.roleChoices}>
              {roleOptions.map((option) => (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: role === option.value }}
                  key={option.value}
                  onPress={() => setRole(option.value)}
                  style={[
                    styles.roleChoice,
                    role === option.value && styles.roleChoiceSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.roleChoiceText,
                      role === option.value && styles.roleChoiceTextSelected,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.fieldLabel}>Email address</Text>
            <TextInput
              accessibilityLabel="Email"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              keyboardType="email-address"
              onChangeText={setEmail}
              placeholder="you@yourgym.com"
              placeholderTextColor={COLORS.muted}
              style={styles.input}
              textContentType="emailAddress"
              value={email}
            />
            <Text style={styles.fieldLabel}>Password</Text>
            <View style={styles.passwordRow}>
              <TextInput
                accessibilityLabel="Password"
                autoCapitalize="none"
                autoComplete="password"
                onChangeText={setPassword}
                onSubmitEditing={submit}
                placeholder="Your password"
                placeholderTextColor={COLORS.muted}
                returnKeyType="go"
                secureTextEntry={!passwordVisible}
                style={[styles.input, styles.passwordInput]}
                textContentType="password"
                value={password}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
                onPress={() => setPasswordVisible((visible) => !visible)}
                style={styles.passwordToggle}
              >
                <Text style={styles.passwordToggleText}>{passwordVisible ? "Hide" : "Show"}</Text>
              </Pressable>
            </View>
            {startupError ? (
              <View style={styles.alert}>
                <Text style={styles.alertText}>{startupError}</Text>
                <Pressable accessibilityRole="button" onPress={onRetry}>
                  <Text style={styles.alertAction}>Retry saved session</Text>
                </Pressable>
              </View>
            ) : null}
            {themeError ? <Text accessibilityRole="alert" style={styles.errorText}>{themeError}</Text> : null}
            {error ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {error}
              </Text>
            ) : null}
            <PrimaryButton
              disabled={busy || googleBusy || !email.trim() || !password}
              label={busy ? "Signing in..." : "Sign in"}
              onPress={submit}
              trailing="→"
            />
            <Text style={styles.loginHelp}>Need access? Ask your gym administrator to set up your account.</Text>
            <View style={styles.loginSecurity}>
              <Text style={styles.loginSecurityIcon}>◈</Text>
              <Text style={styles.loginFootnote}>Secure sign-in · Your gym data stays private</Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function PrimaryButton({
  label,
  onPress,
  disabled = false,
  trailing,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  trailing?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        disabled && styles.buttonDisabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
    >
      {disabled && label.includes("...") ? (
        <ActivityIndicator color={COLORS.ink} />
      ) : (
        <View style={styles.primaryButtonContent}>
          <Text style={styles.primaryButtonText}>{label}</Text>
          {trailing ? <Text style={styles.primaryButtonTrailing}>{trailing}</Text> : null}
        </View>
      )}
    </Pressable>
  );
}

function ThemeButton({ theme, onPress }: { theme: Theme; onPress: () => void }) {
  const targetTheme = theme === "dark" ? "light" : "dark";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Switch to ${targetTheme} theme`}
      onPress={onPress}
      style={styles.themeButton}
    >
      <Text style={styles.themeButtonText}>
        {theme === "dark" ? "☀  Light" : "☾  Dark"}
      </Text>
    </Pressable>
  );
}

function MetricCard({
  label,
  value,
  hint,
  onPress,
}: {
  label: string;
  value: string | number;
  hint?: string;
  onPress?: () => void;
}) {
  const content = (
    <>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
      {hint ? <Text style={styles.metricHint}>{hint}</Text> : null}
    </>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.metricCard}>
      {content}
    </Pressable>
  ) : (
    <View style={styles.metricCard}>{content}</View>
  );
}

function Metrics({
  role,
  metrics,
  onNavigate,
}: {
  role: Role;
  metrics: PortalMetrics;
  onNavigate: (section: Section) => void;
}) {
  let items: { label: string; value: string | number; hint?: string; section: Section }[] = [];

  if (role === "PLATFORM_ADMIN") {
    items = [
      { label: "Gyms", value: metrics.gyms ?? 0, section: "platform" },
      { label: "Active gyms", value: metrics.activeGyms ?? 0, section: "platform" },
      { label: "Gym admins", value: metrics.admins ?? 0, section: "platform" },
      { label: "Active trainers", value: metrics.trainers ?? 0, section: "platform" },
      { label: "Members", value: metrics.members ?? 0, section: "platform" },
    ];
  } else if (role === "ADMIN") {
    items = [
      { label: "Members", value: metrics.members ?? 0, section: "members" },
      { label: "Active trainers", value: metrics.trainers ?? 0, section: "trainer-management" },
      { label: "Today's check-ins", value: metrics.attendanceToday ?? 0, section: "attendance" },
      {
        label: "Paid this month",
        value: metrics.paidMembers ?? 0,
        hint: metrics.billingMonth,
        section: "payments",
      },
      {
        label: "Awaiting payment",
        value: metrics.unpaidMembers ?? 0,
        hint: metrics.unassignedFees
          ? `${metrics.unassignedFees} without an active fee`
          : undefined,
        section: "payments",
      },
    ];
  } else if (role === "TRAINER") {
    items = [
      { label: "Active members", value: metrics.members ?? 0, section: "members" },
      { label: "Training plans", value: metrics.trainingPlans ?? 0, section: "training" },
    ];
  } else {
    items = [
      {
        label: "Monthly fee",
        value: metrics.fee ? money(metrics.fee.amountCents) : "Not assigned",
        hint: metrics.fee?.name,
        section: "fees",
      },
      {
        label: "Payment status",
        value: metrics.paymentStatus ?? "Unrecorded",
        hint: metrics.billingMonth,
        section: "payments",
      },
      { label: "Training plans", value: metrics.trainingPlans ?? 0, section: "training" },
      { label: "Diet plans", value: metrics.dietPlans ?? 0, section: "diets" },
      { label: "Check-ins", value: metrics.attendanceCount ?? 0, section: "attendance" },
    ];
  }

  return (
    <View style={styles.metricsGrid}>
      {items.map((item) => (
        <MetricCard key={item.label} {...item} onPress={() => onNavigate(item.section)} />
      ))}
    </View>
  );
}

function MobileModuleView({
  section,
  data,
}: {
  section: Section;
  data: Record<string, unknown> | null;
}) {
  if (!data) return <EmptyState message="No information is available for this module." />;

  const summaryEntries: { label: string; value: string }[] = [];
  const summary = (data.summary ?? data.dashboard) as Record<string, unknown> | undefined;
  if (summary) {
    const summaryLabels: Record<string, string> = {
      totalMinor: "Total revenue",
      memberFeeMinor: "Member fees",
      subscriptionMinor: "Membership revenue",
      refundsMinor: "Refunds",
      growthPercent: "Growth",
      totalExpensesMinor: "Total expenses",
      paidExpensesMinor: "Paid expenses",
      outstandingMinor: "Outstanding",
      overdueMinor: "Overdue",
      upcomingMinor: "Upcoming",
      recurringMinor: "Recurring",
      totalRevenueMinor: "Total revenue",
      netOperatingProfitMinor: "Operating profit",
      expenseToRevenuePercent: "Expense / revenue",
      capitalExpenditureMinor: "Capital expenditure",
    };
    for (const [key, label] of Object.entries(summaryLabels)) {
      if (typeof summary[key] === "number") {
        summaryEntries.push({
          label,
          value: key === "growthPercent" || key === "expenseToRevenuePercent"
            ? `${summary[key]}%`
            : moneyMinor(Number(summary[key])),
        });
      }
    }
  }

  const arrayKeys = [
    "gyms",
    "plans",
    "subscriptions",
    "payments",
    "transactions",
    "expenses",
    "recurring",
    "budgets",
    "shifts",
    "tickets",
    "records",
    "vendors",
    "categories",
    "histories",
    "attendance",
    "features",
  ];
  const key = arrayKeys.find((candidate) => Array.isArray(data[candidate]));
  const rows = key
    ? (data[key] as Array<Record<string, unknown>>)
    : data.subscription && typeof data.subscription === "object"
      ? [data.subscription as Record<string, unknown>]
      : data.gym && typeof data.gym === "object"
        ? [data.gym as Record<string, unknown>]
        : [];

  return (
    <View>
      {summaryEntries.length ? (
        <View style={styles.metricsGrid}>
          {summaryEntries.map((item) => (
            <MetricCard key={item.label} label={item.label} value={item.value} />
          ))}
        </View>
      ) : null}

      {rows.length ? (
        <View style={styles.recordsList}>
          {rows.slice(0, 100).map((row, index) => {
            const nestedPlan = row.plan as Record<string, unknown> | undefined;
            const nestedMember = row.member as Record<string, unknown> | undefined;
            const nestedGym = row.gym as Record<string, unknown> | undefined;
            const title = String(
              row.name
              ?? row.title
              ?? row.subject
              ?? nestedMember?.name
              ?? nestedGym?.name
              ?? nestedPlan?.name
              ?? row.expenseNumber
              ?? row.memberName
              ?? "Record",
            );
            const description = String(
              row.description
              ?? row.details
              ?? row.email
              ?? row.resolutionNotes
              ?? row.category
              ?? row.source
              ?? "",
            );
            const status = row.status ?? row.active ?? row.paymentStatus;
            const amount =
              typeof row.amountMinor === "number"
                ? moneyMinor(row.amountMinor)
                : typeof row.amountCents === "number"
                  ? money(row.amountCents)
                  : typeof row.totalAmountMinor === "number"
                    ? moneyMinor(row.totalAmountMinor)
                    : typeof row.allocatedMinor === "number"
                      ? moneyMinor(row.allocatedMinor)
                      : typeof row.amount === "number"
                        ? moneyMinor(row.amount)
                        : "";
            const date = row.confirmedAt ?? row.createdAt ?? row.expenseDate ?? row.nextDueDate ?? row.updatedAt;

            return (
              <View style={styles.recordCard} key={String(row.id ?? index)}>
                <View style={styles.recordHeader}>
                  <Text style={styles.recordTitle}>{title}</Text>
                  {status !== undefined ? (
                    <View style={styles.statusDot} />
                  ) : null}
                </View>
                {description ? <Text style={styles.recordDetail}>{description}</Text> : null}
                {amount ? <Text style={styles.recordMeta}>{amount}</Text> : null}
                {status !== undefined ? (
                  <Text style={styles.recordMeta}>{humanizeMobile(status)}</Text>
                ) : null}
                {typeof date === "string" ? (
                  <Text style={styles.recordMeta}>{displayDate(date)}</Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : (
        <EmptyState message={section === "monthly-revenue" ? "No revenue transactions for this view." : "Nothing to show yet."} />
      )}
    </View>
  );
}

function Dashboard({
  principal,
  token,
  onLogout,
  theme,
  onToggleTheme,
  themeError,
}: {
  principal: Principal;
  token: string;
  onLogout: () => Promise<void>;
  theme: Theme;
  onToggleTheme: () => void;
  themeError: string;
}) {
  const { width } = useWindowDimensions();
  const timeZone = principal.gymTimezone ?? DEFAULT_TIME_ZONE;
  const [section, setSection] = useState<Section>("overview");
  const [portal, setPortal] = useState<PortalResponse | null>(null);
  const [memberProfile, setMemberProfile] = useState<MemberProfileResponse | null>(null);
  const [records, setRecords] = useState<RecordSummary[]>([]);
  const [moduleData, setModuleData] = useState<Record<string, unknown> | null>(null);
  const [members, setMembers] = useState<RecordSummary[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [loadingPortal, setLoadingPortal] = useState(true);
  const [loadingProfile, setLoadingProfile] = useState(principal.role === "USER");
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [expired, setExpired] = useState(false);
  const sections = portal
    ? sectionsByRole[principal.role].filter(
        (item) =>
          !portal.disabledMenus.includes(`${principal.role}:${item.id}`) &&
          (principal.role !== "USER" ||
            memberProfile?.onboardingComplete ||
            item.id === "profile"),
      )
    : [];
  const activeSection = sections.some((item) => item.id === section)
    ? section
    : sections[0]?.id ?? section;
  const selectedResource = sectionsByRole[principal.role].find(
    (item) => item.id === activeSection,
  )?.resource;
  const customSection =
    !!activeSection &&
    !selectedResource &&
    activeSection !== "overview" &&
    activeSection !== "profile" &&
    activeSection !== "smart-explorer";

  const handleError = useCallback(
    async (caught: unknown) => {
      if (caught instanceof ApiError && caught.status === 401) {
        setExpired(true);
        await SecureStore.deleteItemAsync(TOKEN_KEY);
      }
      setError(errorMessage(caught));
    },
    [],
  );

  const loadPortal = useCallback(async () => {
    try {
      setPortal(await getPortal(token));
    } catch (caught) {
      await handleError(caught);
    } finally {
      setLoadingPortal(false);
    }
  }, [handleError, token]);

  const loadMemberProfile = useCallback(async () => {
    if (principal.role !== "USER") return;
    try {
      const profile = await getMemberProfile(token);
      setMemberProfile(profile);
      setProfileLoadFailed(false);
      if (!profile.onboardingComplete) setSection("profile");
    } catch (caught) {
      setProfileLoadFailed(true);
      await handleError(caught);
    } finally {
      setLoadingProfile(false);
    }
  }, [handleError, principal.role, token]);

  const loadRecords = useCallback(async () => {
    if (!selectedResource) return;
    try {
      setRecords(await getRecords(token, selectedResource));
    } catch (caught) {
      await handleError(caught);
    } finally {
      setLoadingRecords(false);
    }
  }, [handleError, selectedResource, token]);

  const loadMobileSection = useCallback(async () => {
    if (!customSection) return;
    try {
      setLoadingRecords(true);
      setModuleData(await getMobileSection(token, activeSection));
    } catch (caught) {
      await handleError(caught);
    } finally {
      setLoadingRecords(false);
    }
  }, [activeSection, customSection, handleError, token]);

  const navigateSection = (target: Section) => {
    setSection(target);
    const item = sectionsByRole[principal.role].find((candidate) => candidate.id === target);
    if (item?.resource) {
      setRecords([]);
      setLoadingRecords(true);
    } else if (
      target !== "overview" &&
      target !== "profile" &&
      target !== "smart-explorer"
    ) {
      setModuleData(null);
      setLoadingRecords(true);
    }
    setError("");
    setNotice("");
  };

  useEffect(() => {
    let active = true;
    getPortal(token)
      .then((result) => {
        if (active) setPortal(result);
      })
      .catch(async (caught: unknown) => {
        if (active) await handleError(caught);
      })
      .finally(() => {
        if (active) setLoadingPortal(false);
      });
    return () => {
      active = false;
    };
  }, [handleError, token]);

  useEffect(() => {
    if (principal.role !== "USER") return;
    let active = true;
    getMemberProfile(token)
      .then((profile) => {
        if (!active) return;
        setMemberProfile(profile);
        setProfileLoadFailed(false);
        if (!profile.onboardingComplete) setSection("profile");
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setProfileLoadFailed(true);
        void handleError(caught);
      })
      .finally(() => {
        if (active) setLoadingProfile(false);
      });
    return () => {
      active = false;
    };
  }, [handleError, principal.role, token]);

  useEffect(() => {
    if (!selectedResource) return;
    let active = true;
    getRecords(token, selectedResource)
      .then((result) => {
        if (active) setRecords(result);
      })
      .catch(async (caught: unknown) => {
        if (active) await handleError(caught);
      })
      .finally(() => {
        if (active) setLoadingRecords(false);
      });
    return () => {
      active = false;
    };
  }, [handleError, selectedResource, token]);

  useEffect(() => {
    if (!customSection) return;
    let active = true;
    setLoadingRecords(true);
    getMobileSection(token, activeSection)
      .then((result) => {
        if (active) setModuleData(result);
      })
      .catch(async (caught: unknown) => {
        if (active) await handleError(caught);
      })
      .finally(() => {
        if (active) setLoadingRecords(false);
      });
    return () => {
      active = false;
    };
  }, [activeSection, customSection, handleError, token]);

  useEffect(() => {
    if (activeSection !== "attendance" || principal.role !== "ADMIN") return;
    let active = true;
    getRecords(token, "members")
      .then((result) => {
        if (active) setMembers(result.filter((member) => member.status === "ACTIVE"));
      })
      .catch((caught: unknown) => {
        if (active) void handleError(caught);
      });
    return () => {
      active = false;
    };
  }, [activeSection, handleError, principal.role, token]);

  useEffect(() => {
    if (expired) {
      void onLogout().catch((caught: unknown) => setError(errorMessage(caught)));
    }
  }, [expired, onLogout]);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([
      loadPortal(),
      loadRecords(),
      loadMobileSection(),
      principal.role === "USER" ? loadMemberProfile() : Promise.resolve(),
    ]);
    setRefreshing(false);
  };

  const handleManualCheckIn = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await checkIn(
        token,
        selectedMemberId,
      );
      setNotice("Member attendance checked in successfully.");
      setSelectedMemberId("");
      await Promise.all([loadRecords(), loadPortal()]);
    } catch (caught) {
      await handleError(caught);
    } finally {
      setBusy(false);
    }
  };

  const handleQrCheckIn = async (
    qrToken: string,
    location?: {
      latitude: number;
      longitude: number;
      accuracyMeters: number;
      locationTimestamp: string;
    },
  ) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await checkInWithQr(token, qrToken, location);
      setNotice("Attendance checked in successfully.");
      await Promise.all([loadRecords(), loadPortal()]);
    } catch (caught) {
      await handleError(caught);
      throw caught;
    } finally {
      setBusy(false);
    }
  };

  const doLogout = async () => {
    setError("");
    try {
      await onLogout();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const contentWidth = Math.min(width - 36, 840);

  if (principal.role === "USER" && loadingProfile) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style={theme === "dark" ? "light" : "dark"} />
        <LoadingIndicator />
      </SafeAreaView>
    );
  }

  if (principal.role === "USER" && (profileLoadFailed || !memberProfile)) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style={theme === "dark" ? "light" : "dark"} />
        <View style={[styles.dashboardContent, { width: contentWidth }]}>
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error || "Your member profile could not be loaded. Portal access is unavailable until it can be verified."}
          </Text>
          <PrimaryButton
            label="Retry"
            onPress={() => {
              setLoadingProfile(true);
              void loadMemberProfile();
            }}
          />
          <Pressable onPress={doLogout} style={styles.signOutButton}>
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <View style={styles.appShell}>
        <View style={[styles.topBar, { width: contentWidth }]}>
          <View style={styles.brandRow}>
            <View style={styles.brandMarkSmall}>
              <Text style={styles.brandMarkSmallText}>CF</Text>
            </View>
            <View>
              <Text style={styles.topBrand}>CLIETO FIT</Text>
              <Text style={styles.topGym}>
                {portal?.gym?.name ?? principal.gymName ?? roleName(principal.role)}
              </Text>
            </View>
          </View>
          <View style={styles.topActions}>
            <ThemeButton theme={theme} onPress={onToggleTheme} />
            <Pressable
              accessibilityRole="button"
              onPress={doLogout}
              style={styles.signOutButton}
            >
              <Text style={styles.signOutText}>Sign out</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={[styles.dashboardContent, { width: contentWidth }]}
          refreshControl={
            <RefreshControl
              colors={[COLORS.accent]}
              onRefresh={refresh}
              refreshing={refreshing}
              tintColor={COLORS.accent}
            />
          }
        >
          <View style={styles.welcomePanel}>
            <Text style={styles.eyebrow}>{roleName(principal.role)}</Text>
            <Text style={styles.welcomeTitle}>Welcome, {principal.name.split(" ")[0]}</Text>
            <Text style={styles.welcomeSubtitle}>
              {portal?.gym?.name
                ? `Your ${portal.gym.name} fitness space.`
                : "Your fitness progress, all in one place."}
            </Text>
          </View>

          <ScrollView
            contentContainerStyle={styles.sectionNav}
            horizontal
            showsHorizontalScrollIndicator={false}
          >
            {sections.map((item) => (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: activeSection === item.id }}
                key={item.id}
                onPress={() => navigateSection(item.id)}
                style={[
                  styles.sectionTab,
                  activeSection === item.id && styles.sectionTabSelected,
                ]}
              >
                <Text
                  style={[
                    styles.sectionTabText,
                    activeSection === item.id && styles.sectionTabTextSelected,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {error ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {error}
            </Text>
          ) : null}
          {themeError ? <Text accessibilityRole="alert" style={styles.errorText}>{themeError}</Text> : null}
          {notice ? <Text style={styles.successText}>{notice}</Text> : null}

          {activeSection === "profile" && memberProfile && principal.role === "USER" ? (
            <MemberProfileScreen
              initialProfile={memberProfile}
              onSaved={(updated) => {
                setMemberProfile(updated);
                if (updated.onboardingComplete) setSection("overview");
              }}
              onLogout={doLogout}
              token={token}
            />
          ) : activeSection === "overview" ? (
            <View>
              <Text style={styles.sectionHeading}>Your snapshot</Text>
              {loadingPortal ? (
                <LoadingIndicator />
              ) : portal ? (
                <Metrics
                  role={principal.role}
                  metrics={portal.metrics}
                  onNavigate={(target) => {
                    if (sections.some((item) => item.id === target)) navigateSection(target);
                  }}
                />
              ) : (
                <EmptyState message="Overview data is not available." />
              )}
              {principal.role === "USER" && portal?.metrics.dueAt ? (
                <Text style={styles.dueText}>
                  Payment due · {displayDate(portal.metrics.dueAt, timeZone)}
                </Text>
              ) : null}
              <Text style={styles.privacyNote}>
                Account access and data are protected by your portal role.
              </Text>
            </View>
          ) : (
            <View>
              <View style={styles.sectionHeadingRow}>
                <View style={styles.sectionHeadingCopy}>
                  <Text style={styles.sectionHeading}>{sectionTitles[activeSection]}</Text>
                  <Text style={styles.sectionSubheading}>
                    {activeSection === "attendance" && principal.role === "USER"
                      ? "Your check-ins at this gym."
                      : "Information provided by your gym."}
                  </Text>
                </View>
                {activeSection === "attendance" && principal.role === "USER" ? (
                  <PrimaryButton
                    disabled={busy}
                    label={busy ? "Checking in..." : "Scan gym QR"}
                    onPress={() => setQrScannerOpen(true)}
                  />
                ) : null}
                {activeSection === "attendance" && principal.role === "ADMIN" ? (
                  <PrimaryButton
                    disabled={busy || !selectedMemberId}
                    label={busy ? "Checking in..." : "Check in member"}
                    onPress={handleManualCheckIn}
                  />
                ) : null}
              </View>
              {activeSection === "attendance" && principal.role === "ADMIN" ? (
                <ScrollView
                  contentContainerStyle={styles.memberChoices}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                >
                  {members.map((member) => (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{
                        selected: selectedMemberId === member.id,
                      }}
                      key={member.id}
                      onPress={() => setSelectedMemberId(member.id)}
                      style={[
                        styles.memberChoice,
                        selectedMemberId === member.id &&
                          styles.memberChoiceSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.memberChoiceText,
                          selectedMemberId === member.id &&
                            styles.memberChoiceTextSelected,
                        ]}
                      >
                        {member.name ?? member.email ?? "Member"}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
              {customSection ? (
                loadingRecords ? (
                  <LoadingIndicator />
                ) : principal.role === "PLATFORM_ADMIN" ? (
                  <PlatformAdminMobileModule
                    section={activeSection}
                    token={token}
                    data={moduleData}
                    onReload={loadMobileSection}
                    onNotice={setNotice}
                    onError={setError}
                  />
                ) : principal.role === "ADMIN" && activeSection !== "tickets" ? (
                  <GymAdminMobileModule
                    section={activeSection}
                    token={token}
                    data={moduleData}
                    onReload={loadMobileSection}
                    onNotice={setNotice}
                    onError={setError}
                    onLogout={doLogout}
                  />
                ) : (
                  <StaffMemberMobileModule
                    section={activeSection}
                    token={token}
                    data={moduleData}
                    onReload={loadMobileSection}
                    onNotice={setNotice}
                    onError={setError}
                    onLogout={doLogout}
                  />
                )
              ) : null}
              {activeSection === "smart-explorer" ? (
                <MobileSmartMuscleExplorer section={activeSection} token={token} />
              ) : null}
              {!customSection ? (
                selectedResource && loadingRecords ? (
                  <LoadingIndicator />
                ) : selectedResource ? (
                  activeSection === "attendance" && principal.role === "USER" ? (
                    <StaffMemberMobileModule
                      section={activeSection}
                      token={token}
                      data={moduleData}
                      onReload={loadRecords}
                      onNotice={setNotice}
                      onError={setError}
                      onLogout={doLogout}
                    />
                  ) : (
                    <MobileRecordManager
                      role={principal.role}
                      section={selectedResource}
                      records={records}
                      token={token}
                      onReload={loadRecords}
                      onNotice={setNotice}
                      onError={setError}
                    />
                  )
                ) : null
              ) : null}
            </View>
          )}

          <Text style={styles.footerText}>CLIETO FIT · TRAIN WITH PURPOSE</Text>
        </ScrollView>
        {qrScannerOpen ? (
          <AttendanceQrScanner
            onClose={() => setQrScannerOpen(false)}
            onScan={handleQrCheckIn}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function LoadingIndicator() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={COLORS.accent} />
      <Text style={styles.loadingText}>Loading your information...</Text>
    </View>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyStateText}>{message}</Text>
    </View>
  );
}

class MobileErrorBoundary extends Component<
  { children: ReactNode },
  { error: string }
> {
  state = { error: "" };

  static getDerivedStateFromError(error: unknown) {
    return {
      error: error instanceof Error ? error.message : "The mobile app encountered a rendering error.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("mobile_render_error", error.message, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="light" />
        <View style={[styles.dashboardContent, { width: "100%" }]}>
          <Text accessibilityRole="alert" style={styles.errorText}>
            {this.state.error}
          </Text>
          <PrimaryButton
            label="Reload app"
            onPress={() => this.setState({ error: "" })}
          />
        </View>
      </SafeAreaView>
    );
  }
}

function AppContent() {
  const [token, setToken] = useState<string | null>(null);
  const [principal, setPrincipal] = useState<Principal | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<Theme>("dark");
  const [themeError, setThemeError] = useState("");
  const [loginError, setLoginError] = useState("");
  const [startupError, setStartupError] = useState("");

  const applyTheme = useCallback((nextTheme: Theme) => {
    COLORS = themePalettes[nextTheme];
    styles = createStyles(COLORS);
    setTheme(nextTheme);
  }, []);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(THEME_KEY)
      .then((savedTheme) => {
        if (!active || (savedTheme !== "dark" && savedTheme !== "light")) return;
        applyTheme(savedTheme);
      })
      .catch((caught: unknown) => {
        if (active) setThemeError(`Theme preference could not be loaded: ${errorMessage(caught)}`);
      });
    return () => {
      active = false;
    };
  }, [applyTheme]);

  const toggleTheme = useCallback(() => {
    const nextTheme: Theme = theme === "dark" ? "light" : "dark";
    setThemeError("");
    applyTheme(nextTheme);
    void SecureStore.setItemAsync(THEME_KEY, nextTheme).catch((caught: unknown) => {
      setThemeError(`Theme changed for this session but could not be saved: ${errorMessage(caught)}`);
    });
  }, [applyTheme, theme]);

  const restoreSession = useCallback(async () => {
    setStartupError("");
    try {
      const savedSession = await getSavedSession();
      if (savedSession) {
        setToken(savedSession.token);
        setPrincipal(savedSession.user);
      }
    } catch (caught) {
      setStartupError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getSavedSession()
      .then((savedSession) => {
        if (!active) return;
        if (savedSession) {
          setToken(savedSession.token);
          setPrincipal(savedSession.user);
        }
      })
      .catch((caught: unknown) => {
        if (active) setStartupError(errorMessage(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (
    email: string,
    password: string,
    role: Role,
  ) => {
    setLoginError("");
    setStartupError("");
    try {
      const { accessToken } = await signIn(email, password, role);
      await SecureStore.setItemAsync(TOKEN_KEY, accessToken);
      try {
        const { user } = await getCurrentUser(accessToken);
        setToken(accessToken);
        setPrincipal(user);
      } catch (caught) {
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        throw caught;
      }
    } catch (caught) {
      setLoginError(errorMessage(caught));
    }
  };

  const handleGoogleLogin = useCallback(async (idToken: string) => {
    setLoginError("");
    setStartupError("");
    try {
      const { accessToken } = await signInWithGoogle(idToken);
      await SecureStore.setItemAsync(TOKEN_KEY, accessToken);
      try {
        const { user } = await getCurrentUser(accessToken);
        setToken(accessToken);
        setPrincipal(user);
      } catch (caught) {
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        throw caught;
      }
    } catch (caught) {
      setLoginError(errorMessage(caught));
    }
  }, [token]);

  const handleLogout = useCallback(async () => {
    const activeToken = token;
    setToken(null);
    setPrincipal(null);
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    if (activeToken) {
      try {
        await signOut(activeToken);
      } catch (caught) {
        setLoginError(
          `Signed out on this device, but the API session could not be revoked: ${errorMessage(caught)}`,
        );
      }
    }
  }, [token]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style={theme === "dark" ? "light" : "dark"} />
        <LoadingIndicator />
      </SafeAreaView>
    );
  }

  if (!principal || !token) {
    return (
      <LoginScreen
        error={loginError}
        theme={theme}
        onToggleTheme={toggleTheme}
        themeError={themeError}
        onLogin={handleLogin}
        onGoogleLogin={handleGoogleLogin}
        onRetry={restoreSession}
        startupError={startupError}
      />
    );
  }

  return (
    <Dashboard
      key={principal.id}
      onLogout={handleLogout}
      theme={theme}
      onToggleTheme={toggleTheme}
      themeError={themeError}
      principal={principal}
      token={token}
    />
  );
}

const themePalettes: Record<Theme, {
  background: string;
  panel: string;
  panelRaised: string;
  border: string;
  accent: string;
  ink: string;
  secondary: string;
  muted: string;
  danger: string;
  success: string;
  accentInk: string;
}> = {
  dark: {
    background: "#0b0b0b",
    panel: "#151518",
    panelRaised: "#1c1c20",
    border: "#303036",
    accent: "#f97316",
    ink: "#f4f4f5",
    secondary: "#d4d4d8",
    muted: "#a1a1aa",
    danger: "#fca5a5",
    success: "#fdba74",
    accentInk: "#18181b",
  },
  light: {
    background: "#f7f8f7",
    panel: "#ffffff",
    panelRaised: "#f1f3f2",
    border: "#e4e7e5",
    accent: "#f97316",
    ink: "#18181b",
    secondary: "#3f3f46",
    muted: "#71717a",
    danger: "#b42318",
    success: "#18785a",
    accentInk: "#18181b",
  },
};

let COLORS = themePalettes.dark;

function createStyles(colors: typeof themePalettes.dark) {
  const COLORS = colors;
  return StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  appShell: {
    flex: 1,
    alignItems: "center",
    backgroundColor: COLORS.background,
  },
  loginKeyboard: {
    flex: 1,
    justifyContent: "center",
  },
  loginScroll: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  loginVideoOverlay: {
    zIndex: 0,
  },
  loginCard: {
    width: "100%",
    maxWidth: 480,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.panel,
    padding: 28,
  },
  loginTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  brandMark: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: COLORS.accent,
    marginBottom: 18,
  },
  brandMarkText: {
    color: COLORS.accentInk,
    fontSize: 20,
    fontWeight: "900",
  },
  brandName: {
    color: COLORS.ink,
    fontSize: 19,
    fontWeight: "900",
    letterSpacing: -0.5,
    marginTop: 4,
  },
  brandAccent: {
    color: COLORS.accent,
  },
  loginEyebrow: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
    marginTop: 22,
  },
  loginTitle: {
    color: COLORS.ink,
    fontSize: 27,
    fontWeight: "800",
    marginTop: 8,
  },
  mutedText: {
    color: COLORS.muted,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 25,
  },
  googleButton: {
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 15,
    backgroundColor: "#FFFFFF",
  },
  googleButtonText: {
    color: "#18181b",
    fontSize: 14,
    fontWeight: "800",
  },
  loginDivider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 18,
  },
  loginDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.border,
  },
  loginDividerText: {
    color: COLORS.muted,
    fontSize: 11,
  },
  fieldLabel: {
    color: COLORS.secondary,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 16,
    marginBottom: 8,
  },
  roleChoices: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  roleChoice: {
    minHeight: 42,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 13,
  },
  roleChoiceSelected: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  roleChoiceText: {
    color: COLORS.secondary,
    fontSize: 13,
    fontWeight: "700",
  },
  roleChoiceTextSelected: {
    color: COLORS.accentInk,
  },
  input: {
    height: 52,
    color: COLORS.ink,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 15,
    fontSize: 15,
  },
  passwordRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  passwordInput: {
    flex: 1,
    minWidth: 0,
  },
  passwordToggle: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
  },
  passwordToggleText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: "700",
  },
  primaryButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.accent,
    borderRadius: 15,
    paddingHorizontal: 18,
  },
  primaryButtonContent: {
    width: "100%",
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  primaryButtonText: {
    color: COLORS.accentInk,
    fontSize: 14,
    fontWeight: "800",
  },
  primaryButtonTrailing: {
    color: COLORS.accentInk,
    fontSize: 19,
    fontWeight: "700",
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  loginFootnote: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  loginHelp: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 17,
    textAlign: "center",
  },
  loginSecurity: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 7,
    marginTop: 23,
  },
  loginSecurityIcon: {
    color: COLORS.accent,
    fontSize: 14,
  },
  alert: {
    gap: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 13,
    marginTop: 16,
  },
  alertText: {
    color: COLORS.secondary,
    fontSize: 13,
    lineHeight: 19,
  },
  alertAction: {
    color: COLORS.accent,
    fontWeight: "700",
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    lineHeight: 19,
    marginVertical: 12,
  },
  successText: {
    color: COLORS.success,
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 12,
  },
  topBar: {
    minHeight: 76,
    width: "100%",
    maxWidth: 840,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  topActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  themeButton: {
    minHeight: 38,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 10,
  },
  themeButtonText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: "700",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  brandMarkSmall: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: COLORS.accent,
  },
  brandMarkSmallText: {
    color: COLORS.accentInk,
    fontWeight: "900",
    fontSize: 14,
  },
  topBrand: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1.5,
  },
  topGym: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 3,
  },
  signOutButton: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  signOutText: {
    color: COLORS.secondary,
    fontSize: 13,
    fontWeight: "700",
  },
  dashboardContent: {
    flexGrow: 1,
    alignSelf: "center",
    paddingHorizontal: 18,
    paddingTop: 23,
    paddingBottom: 36,
  },
  welcomePanel: {
    backgroundColor: COLORS.panel,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 24,
    padding: 22,
    marginBottom: 18,
  },
  eyebrow: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.3,
    textTransform: "uppercase",
  },
  welcomeTitle: {
    color: COLORS.ink,
    fontSize: 27,
    fontWeight: "800",
    marginTop: 9,
  },
  welcomeSubtitle: {
    color: COLORS.muted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
  },
  sectionNav: {
    flexDirection: "row",
    gap: 9,
    paddingBottom: 20,
  },
  sectionTab: {
    minHeight: 42,
    justifyContent: "center",
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 15,
    paddingHorizontal: 15,
  },
  sectionTabSelected: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  sectionTabText: {
    color: COLORS.secondary,
    fontSize: 13,
    fontWeight: "700",
  },
  sectionTabTextSelected: {
    color: COLORS.accentInk,
  },
  sectionHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 14,
    marginBottom: 14,
  },
  sectionHeadingCopy: {
    flexShrink: 1,
  },
  sectionHeading: {
    color: COLORS.ink,
    fontSize: 19,
    fontWeight: "800",
    marginBottom: 13,
  },
  sectionSubheading: {
    color: COLORS.muted,
    fontSize: 13,
    marginTop: -7,
  },
  memberChoices: {
    flexDirection: "row",
    gap: 8,
    paddingBottom: 14,
  },
  memberChoice: {
    minHeight: 40,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 13,
    paddingHorizontal: 13,
  },
  memberChoiceSelected: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accent,
  },
  memberChoiceText: {
    color: COLORS.secondary,
    fontSize: 13,
    fontWeight: "700",
  },
  memberChoiceTextSelected: {
    color: COLORS.accentInk,
  },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 11,
  },
  metricCard: {
    flexGrow: 1,
    flexBasis: "47%",
    minWidth: 142,
    minHeight: 116,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.panel,
    borderRadius: 19,
    padding: 17,
  },
  metricValue: {
    color: COLORS.ink,
    fontSize: 22,
    fontWeight: "800",
  },
  metricLabel: {
    color: COLORS.secondary,
    fontSize: 13,
    marginTop: 5,
  },
  metricHint: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 5,
  },
  dueText: {
    color: COLORS.secondary,
    fontSize: 13,
    marginTop: 16,
  },
  privacyNote: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 22,
  },
  recordsList: {
    gap: 10,
  },
  recordCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.panel,
    borderRadius: 17,
    padding: 16,
    gap: 6,
  },
  recordHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  recordTitle: {
    flex: 1,
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: "800",
  },
  recordDetail: {
    color: COLORS.secondary,
    fontSize: 13,
    lineHeight: 19,
  },
  recordMeta: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 2,
  },
  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.accent,
  },
  statusDotMuted: {
    backgroundColor: COLORS.muted,
  },
  loading: {
    minHeight: 130,
    alignItems: "center",
    justifyContent: "center",
    gap: 11,
  },
  loadingText: {
    color: COLORS.muted,
    fontSize: 13,
  },
  emptyState: {
    minHeight: 116,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: "dashed",
    borderRadius: 18,
    padding: 20,
  },
  emptyStateText: {
    color: COLORS.muted,
    fontSize: 14,
    textAlign: "center",
  },
  footerText: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.5,
    textAlign: "center",
    marginTop: 30,
  },
  });
}

let styles = createStyles(COLORS);

export default function App() {
  return (
    <MobileErrorBoundary>
      <AppContent />
    </MobileErrorBoundary>
  );
}
