import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  checkInSelfManually,
  checkInTrainerWithQr,
  checkInWithQr,
  requestMobileApi,
} from "./api";
import AttendanceQrScanner from "./AttendanceQrScanner";
import type { MobileModuleProps, Role } from "./types";

// Endpoint-specific API objects share nested fields but have no common mobile response type.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type ShiftDraft = {
  name: string;
  trainerId: string;
  startTime: string;
  endTime: string;
  scheduledDate: string;
  weekdays: string[];
  notes: string;
};
type TicketDraft = {
  subject: string;
  description: string;
  category: string;
  subcategory: string;
  priority: string;
  contactPhone: string;
};
type AdminProfileDraft = {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: string;
  mobileNumber: string;
  bloodGroup: string;
  occupation: string;
  preferredLanguage: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pinCode: string;
  country: string;
};

const WEEKDAYS = [
  ["MONDAY", "Mon"],
  ["TUESDAY", "Tue"],
  ["WEDNESDAY", "Wed"],
  ["THURSDAY", "Thu"],
  ["FRIDAY", "Fri"],
  ["SATURDAY", "Sat"],
  ["SUNDAY", "Sun"],
] as const;
const TICKET_CATEGORIES = [
  ["ACCOUNT_ACCESS", "Account & access"],
  ["BILLING_PAYMENT", "Billing & payments"],
  ["ATTENDANCE", "Attendance"],
  ["TRAINING_DIET", "Training & diet"],
  ["EQUIPMENT_FACILITY", "Equipment & facilities"],
  ["APP_TECHNICAL", "App or technical issue"],
  ["OTHER", "Other"],
] as const;
const TICKET_PRIORITIES = ["LOW", "MEDIUM", "HIGH"];
const TICKET_TRANSITIONS: Record<string, string[]> = {
  NEW: ["NEW", "IN_PROGRESS", "ON_HOLD", "RESOLVED"],
  IN_PROGRESS: ["IN_PROGRESS", "ON_HOLD", "RESOLVED"],
  ON_HOLD: ["ON_HOLD", "IN_PROGRESS", "RESOLVED"],
  RESOLVED: ["RESOLVED", "IN_PROGRESS", "CLOSED"],
  CLOSED: ["CLOSED"],
};

const EMPTY_SHIFT: ShiftDraft = {
  name: "",
  trainerId: "",
  startTime: "09:00",
  endTime: "10:00",
  scheduledDate: "",
  weekdays: [],
  notes: "",
};
const EMPTY_TICKET: TicketDraft = {
  subject: "",
  description: "",
  category: "",
  subcategory: "",
  priority: "MEDIUM",
  contactPhone: "",
};
const EMPTY_ADMIN_PROFILE: AdminProfileDraft = {
  firstName: "",
  lastName: "",
  dateOfBirth: "",
  gender: "",
  mobileNumber: "",
  bloodGroup: "",
  occupation: "",
  preferredLanguage: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  pinCode: "",
  country: "",
};
const GENDERS = [
  ["FEMALE", "Female"],
  ["MALE", "Male"],
  ["NON_BINARY", "Non-binary"],
  ["OTHER", "Other"],
  ["PREFER_NOT_TO_SAY", "Prefer not to say"],
] as const;

function records(data: Record<string, unknown> | null, key: string): Row[] {
  const value = data?.[key];
  return Array.isArray(value) ? value.filter((item) => item && typeof item === "object") as Row[] : [];
}

function text(value: unknown, fallback = "—"): string {
  return typeof value === "string" && value.length ? value : fallback;
}

function titleCase(value: unknown): string {
  return text(value, "").toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()) || "—";
}

function money(amount: unknown, currency = "INR"): string {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) return "—";
  return `${currency} ${(numeric / 100).toFixed(2)}`;
}

function displayDate(value: unknown): string {
  if (typeof value !== "string") return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function scheduleText(shift: Row): string {
  const schedule = [
    shift.scheduledDate ? `Date ${shift.scheduledDate}` : "",
    Array.isArray(shift.weekdays) && shift.weekdays.length
      ? shift.weekdays.map(titleCase).join(", ")
      : "",
  ].filter(Boolean).join(" · ") || "Flexible schedule";
  const start = text(shift.startTime);
  const end = text(shift.endTime);
  return `${schedule} · ${start}–${end}${end < start ? " (+1 day)" : ""}`;
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
  keyboardType,
  maxLength,
  editable = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "numeric" | "phone-pad" | "email-address";
  maxLength?: number;
  editable?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        editable={editable}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#82908b"
        multiline={multiline}
        keyboardType={keyboardType}
        maxLength={maxLength}
        style={[styles.input, multiline && styles.multiline]}
        textAlignVertical={multiline ? "top" : "center"}
      />
    </View>
  );
}

function Action({
  label,
  onPress,
  disabled,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondaryButton,
        disabled && styles.disabledButton,
        pressed && !disabled && styles.pressedButton,
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{label}</Text>
    </Pressable>
  );
}

function ChoiceRow({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  options: readonly (readonly [string, string])[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.choiceWrap}>
        {options.map(([option, caption]) => (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === option, disabled }}
            disabled={disabled}
            onPress={() => onChange(option)}
            style={[styles.choice, value === option && styles.choiceActive, disabled && styles.disabledChoice]}
          >
            <Text style={[styles.choiceText, value === option && styles.choiceTextActive]}>{caption}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function WeekdayPicker({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (days: string[]) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>Repeats on (optional)</Text>
      <View style={styles.choiceWrap}>
        {WEEKDAYS.map(([day, caption]) => {
          const active = selected.includes(day);
          return (
            <Pressable
              key={day}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: active }}
              onPress={() => onChange(active ? selected.filter((item) => item !== day) : [...selected, day])}
              style={[styles.choice, active && styles.choiceActive]}
            >
              <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{caption}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function SectionTitle({ kicker, title, detail }: { kicker?: string; title: string; detail?: string }) {
  return (
    <View style={styles.titleBlock}>
      {kicker ? <Text style={styles.kicker}>{kicker}</Text> : null}
      <Text style={styles.heading}>{title}</Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
    </View>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

function ShiftDetails({ shift, trainerMode = false }: { shift: Row; trainerMode?: boolean }) {
  return (
    <>
      <Text style={styles.subheading}>{text(shift.name, "Shift")}</Text>
      <Text style={styles.detail}>{scheduleText(shift)}</Text>
      <Text style={styles.detail}>
        {shift.active === false ? "Inactive" : "Active"}
        {trainerMode && shift.trainer?.name ? ` · Trainer: ${shift.trainer.name}` : ""}
        {shift.createdBy?.name ? ` · Created by ${shift.createdBy.name}` : ""}
      </Text>
      {shift.notes ? <Text style={styles.bodyText}>{shift.notes}</Text> : null}
    </>
  );
}

export function StaffMemberMobileModule(props: MobileModuleProps): React.ReactElement | null {
  if (props.section === "smart-explorer") return null;
  return <ModuleScreen {...props} />;
}

export default StaffMemberMobileModule;

function ModuleScreen({
  token,
  section,
  data,
  onReload,
  onNotice,
  onError,
}: MobileModuleProps): React.ReactElement {
  const [role, setRole] = useState<Role | null>(null);
  const [principal, setPrincipal] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [shifts, setShifts] = useState<Row[]>(records(data, "shifts"));
  const [members, setMembers] = useState<Row[]>([]);
  const [trainers, setTrainers] = useState<Row[]>([]);
  const [attendance, setAttendance] = useState<Row | null>(null);
  const [attendanceRows, setAttendanceRows] = useState<Row[]>([]);
  const [attendanceFrom, setAttendanceFrom] = useState("");
  const [attendanceTo, setAttendanceTo] = useState("");
  const [attendanceModes, setAttendanceModes] = useState({
    manualAttendanceEnabled: false,
    staticQrEnabled: false,
    gpsValidationEnabled: false,
  });
  const [showAttendanceScanner, setShowAttendanceScanner] = useState(false);
  const [plans, setPlans] = useState<Row[]>(records(data, "plans"));
  const [subscriptions, setSubscriptions] = useState<Row[]>(records(data, "subscriptions"));
  const [payments, setPayments] = useState<Row[]>(records(data, "payments"));
  const [adminProfile, setAdminProfile] = useState<Row | null>(null);
  const [adminProfileDraft, setAdminProfileDraft] = useState<AdminProfileDraft>(EMPTY_ADMIN_PROFILE);
  const [tickets, setTickets] = useState<Row[]>(records(data, "tickets"));
  const [selectedTicketId, setSelectedTicketId] = useState("");
  const [comment, setComment] = useState("");
  const [ticketStatus, setTicketStatus] = useState("NEW");
  const [ticketPriority, setTicketPriority] = useState("MEDIUM");
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [ticketDraft, setTicketDraft] = useState<TicketDraft>({
    ...EMPTY_TICKET,
    contactPhone: text(principal?.phone, ""),
  });
  const [cancelReason, setCancelReason] = useState("");
  const [selectedSubscriptionId, setSelectedSubscriptionId] = useState("");
  const [shiftDraft, setShiftDraft] = useState<ShiftDraft>(EMPTY_SHIFT);
  const [editingShift, setEditingShift] = useState<Row | null>(null);
  const [assignmentDrafts, setAssignmentDrafts] = useState<Record<string, string>>({});
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [discountCode, setDiscountCode] = useState("");

  useEffect(() => {
    let active = true;
    requestMobileApi<{ user: Row }>(token, "/api/auth/me")
      .then(({ user }) => {
        if (!active) return;
        setPrincipal(user);
        setRole(user.role as Role);
        setTicketDraft((current) => ({ ...current, contactPhone: text(user.phone, current.contactPhone) }));
      })
      .catch((error: unknown) => {
        if (active) onError(error instanceof Error ? error.message : "Unable to load your account.");
      });
    return () => { active = false; };
  }, [token, onError]);

  const loadSection = useCallback(async () => {
    if (!role) return;
    if (section === "shift-management") {
      const shiftResult = await requestMobileApi<{ shifts: Row[] }>(token, "/api/shifts");
      setShifts(shiftResult.shifts);
      if (role === "ADMIN") {
        const trainerResult = await requestMobileApi<{ records: Row[] }>(token, "/api/records/trainers");
        setTrainers(trainerResult.records);
      } else if (role === "TRAINER") {
        const memberResult = await requestMobileApi<{ records: Row[] }>(token, "/api/records/members");
        setMembers(memberResult.records);
      }
    } else if (section === "member-shift-management") {
      const memberShiftResult = await requestMobileApi<{ shifts: Row[] }>(token, "/api/member-shifts");
      setShifts(memberShiftResult.shifts);
      if (role === "USER") {
        const trainerShiftResult = await requestMobileApi<{ shifts: Row[] }>(token, "/api/shifts");
        setShifts([...trainerShiftResult.shifts, ...memberShiftResult.shifts]);
      } else {
        const memberResult = await requestMobileApi<{ records: Row[] }>(token, "/api/records/members");
        setMembers(memberResult.records);
      }
    } else if (section === "trainer-attendance" || (section === "attendance" && role === "USER")) {
      const attendancePath = section === "trainer-attendance" ? "/api/trainer/attendance" : "/api/member/attendance";
      const result = await requestMobileApi<Row>(token, attendancePath);
      setAttendance(result.openAttendance ?? null);
      setAttendanceRows(Array.isArray(result.records) ? result.records : []);
      setAttendanceFrom(text(result.from, ""));
      setAttendanceTo(text(result.to, ""));
      setAttendanceModes({
        manualAttendanceEnabled: result.manualAttendanceEnabled === true,
        staticQrEnabled: result.staticQrEnabled === true,
        gpsValidationEnabled: result.gpsValidationEnabled === true,
      });
    } else if (section === "available-memberships") {
      const result = await requestMobileApi<{ plans: Row[] }>(token, "/api/member/subscriptions?discovery=true");
      setPlans(result.plans);
    } else if (section === "my-subscription") {
      const result = await requestMobileApi<{ subscriptions: Row[]; payments: Row[] }>(token, "/api/member/subscriptions");
      setSubscriptions(result.subscriptions);
      setPayments(result.payments);
    } else if (section === "tickets") {
      const result = await requestMobileApi<{ tickets: Row[] }>(token, "/api/tickets");
      setTickets(result.tickets);
      setSelectedTicketId((current) => result.tickets.some((ticket) => ticket.id === current)
        ? current
        : result.tickets[0]?.id ?? "");
    } else if (section === "admin-profile" && (role === "ADMIN" || role === "TRAINER")) {
      const result = await requestMobileApi<Row>(token, "/api/admin-profile");
      setAdminProfile(result);
      setAdminProfileDraft({
        firstName: text(result.profile?.firstName, ""),
        lastName: text(result.profile?.lastName, ""),
        dateOfBirth: text(result.profile?.dateOfBirth, ""),
        gender: text(result.profile?.gender, ""),
        mobileNumber: text(result.mobileNumber, ""),
        bloodGroup: text(result.profile?.bloodGroup, ""),
        occupation: text(result.profile?.occupation, ""),
        preferredLanguage: text(result.profile?.preferredLanguage, ""),
        addressLine1: text(result.profile?.addressLine1, ""),
        addressLine2: text(result.profile?.addressLine2, ""),
        city: text(result.profile?.city, ""),
        state: text(result.profile?.state, ""),
        pinCode: text(result.profile?.pinCode, ""),
        country: text(result.profile?.country, ""),
      });
    }
  }, [role, section, token]);

  useEffect(() => {
    if (!role) return;
    let active = true;
    loadSection()
      .catch((error: unknown) => {
        if (active) onError(error instanceof Error ? error.message : "Unable to load this module.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [loadSection, onError, role]);

  const runAction = useCallback(async (action: () => Promise<void>, successMessage: string) => {
    setBusy(true);
    onError("");
    try {
      await action();
      onNotice(successMessage);
      try {
        await loadSection();
        await onReload();
      } catch (error) {
        onError(error instanceof Error ? error.message : "The change succeeded, but the latest data could not be loaded.");
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : "The action could not be completed.");
    } finally {
      setBusy(false);
    }
  }, [loadSection, onError, onNotice, onReload]);

  const selectedTicket = useMemo(
    () => tickets.find((ticket) => ticket.id === selectedTicketId) ?? null,
    [selectedTicketId, tickets],
  );

  async function saveShift() {
    const body = {
      ...shiftDraft,
      scheduledDate: shiftDraft.scheduledDate || null,
      weekdays: WEEKDAYS.map(([day]) => day).filter((day) => shiftDraft.weekdays.includes(day)),
    };
    const editingId = editingShift?.id;
    await runAction(
      async () => {
        await requestMobileApi(
          token,
          editingId ? `/api/${section === "shift-management" ? "shifts" : "member-shifts"}/${editingId}` : `/api/${section === "shift-management" ? "shifts" : "member-shifts"}`,
          { method: editingId ? "PATCH" : "POST", body },
        );
        setShiftDraft(EMPTY_SHIFT);
        setEditingShift(null);
      },
      editingId ? "Shift updated." : "Shift created.",
    );
  }

  async function toggleActive(shift: Row) {
    const resource = section === "shift-management" ? "shifts" : "member-shifts";
    await runAction(
      async () => { await requestMobileApi(token, `/api/${resource}/${shift.id}`, { method: "PATCH", body: { active: !shift.active } }); },
      shift.active ? "Shift deactivated." : "Shift activated.",
    );
  }

  async function assignMember(shift: Row, removeMemberId?: string) {
    const resource = section === "shift-management" ? "shifts" : "member-shifts";
    const memberId = removeMemberId ?? assignmentDrafts[shift.id];
    if (!memberId) return;
    await runAction(
      async () => {
        await requestMobileApi(token, `/api/${resource}/${shift.id}/members`, {
          method: removeMemberId ? "DELETE" : "POST",
          body: { memberId },
        });
        if (!removeMemberId) setAssignmentDrafts((current) => ({ ...current, [shift.id]: "" }));
      },
      removeMemberId ? "Member removed from shift." : "Member assigned to shift.",
    );
  }

  async function loadAttendanceRange() {
    const query = `?from=${encodeURIComponent(attendanceFrom)}&to=${encodeURIComponent(attendanceTo)}`;
    const attendancePath = section === "trainer-attendance" ? "/api/trainer/attendance" : "/api/member/attendance";
    const result = await requestMobileApi<Row>(token, `${attendancePath}${query}`);
    setAttendance(result.openAttendance ?? null);
    setAttendanceRows(Array.isArray(result.records) ? result.records : []);
    setAttendanceModes({
      manualAttendanceEnabled: result.manualAttendanceEnabled === true,
      staticQrEnabled: result.staticQrEnabled === true,
      gpsValidationEnabled: result.gpsValidationEnabled === true,
    });
  }

  async function saveAdminProfile() {
    await runAction(async () => {
      const saved = await requestMobileApi<Row>(token, "/api/admin-profile", {
        method: "PATCH",
        body: {
          ...adminProfileDraft,
          lastName: adminProfileDraft.lastName || null,
          occupation: adminProfileDraft.occupation || null,
          preferredLanguage: adminProfileDraft.preferredLanguage || null,
          addressLine2: adminProfileDraft.addressLine2 || null,
        },
      });
      setAdminProfile(saved);
    }, "Profile changes saved.");
  }

  async function createTicket() {
    await runAction(
      async () => {
        await requestMobileApi(token, "/api/tickets", {
          method: "POST",
          body: {
            ...ticketDraft,
            subcategory: ticketDraft.subcategory || undefined,
            contactPhone: ticketDraft.contactPhone || undefined,
          },
        });
        setTicketDraft({ ...EMPTY_TICKET, contactPhone: text(principal?.phone, "") });
      },
      "Support ticket submitted.",
    );
  }

  async function addTicketComment() {
    if (!selectedTicket || !comment.trim()) return;
    await runAction(
      async () => {
        await requestMobileApi(token, `/api/tickets/${selectedTicket.id}`, {
          method: "PATCH",
          body: { comment: comment.trim() },
        });
        setComment("");
      },
      "Ticket update added.",
    );
  }

  async function updateTicket() {
    if (!selectedTicket) return;
    await runAction(
      async () => {
        await requestMobileApi(token, `/api/tickets/${selectedTicket.id}`, {
          method: "PATCH",
          body: {
            status: ticketStatus,
            priority: ticketPriority,
            ...(resolutionNotes.trim() ? { resolutionNotes: resolutionNotes.trim() } : {}),
          },
        });
      },
      "Ticket updated.",
    );
  }

  if (!role || loading) {
    return <View style={styles.loading}><ActivityIndicator color="#18785a" /><Text style={styles.detail}>Loading module…</Text></View>;
  }

  const admin = role === "ADMIN";
  const trainer = role === "TRAINER";
  const platformAdmin = role === "PLATFORM_ADMIN";
  const activeMembers = members.filter((member) => !member.status || member.status === "ACTIVE");
  const activeTrainers = trainers.filter((item) => item.status === "ACTIVE");

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {section === "shift-management" && (admin || trainer) ? (
        <>
          {admin ? (
            <Card>
              <SectionTitle kicker={editingShift ? "EDIT SHIFT" : "TRAINER SHIFTS"} title={editingShift ? "Update shift" : "Create a Trainer shift"} detail="Shift dates and times follow your gym schedule." />
              <Field label="Shift name" value={shiftDraft.name} onChange={(name) => setShiftDraft({ ...shiftDraft, name })} placeholder="e.g. Morning strength" maxLength={100} />
              <Field label="Start time (HH:MM)" value={shiftDraft.startTime} onChange={(startTime) => setShiftDraft({ ...shiftDraft, startTime })} placeholder="09:00" maxLength={5} />
              <Field label="End time (HH:MM)" value={shiftDraft.endTime} onChange={(endTime) => setShiftDraft({ ...shiftDraft, endTime })} placeholder="10:00" maxLength={5} />
              <Field label="Specific date (YYYY-MM-DD, optional)" value={shiftDraft.scheduledDate} onChange={(scheduledDate) => setShiftDraft({ ...shiftDraft, scheduledDate })} placeholder="2026-12-30" maxLength={10} />
              <ChoiceRow label="Trainer" options={activeTrainers.map((item) => [String(item.id), text(item.name, text(item.email, "Trainer"))] as const)} value={shiftDraft.trainerId} onChange={(trainerId) => setShiftDraft({ ...shiftDraft, trainerId })} />
              <WeekdayPicker selected={shiftDraft.weekdays} onChange={(weekdays) => setShiftDraft({ ...shiftDraft, weekdays })} />
              <Field label="Notes (optional)" value={shiftDraft.notes} onChange={(notes) => setShiftDraft({ ...shiftDraft, notes })} multiline maxLength={2000} />
              <Action label={busy ? "Saving…" : editingShift ? "Save shift" : "Create shift"} disabled={busy || !shiftDraft.name.trim() || !shiftDraft.trainerId} onPress={() => void saveShift()} />
              {editingShift ? <Action label="Cancel edit" secondary onPress={() => { setEditingShift(null); setShiftDraft(EMPTY_SHIFT); }} /> : null}
            </Card>
          ) : null}
          <SectionTitle kicker="SCHEDULE" title={admin ? "Trainer shifts" : "Shifts assigned to you"} />
          {shifts.length ? shifts.map((shift) => {
            const assignedIds = new Set((shift.assignments ?? []).map((assignment: Row) => assignment.memberId));
            const available = activeMembers.filter((member) => !assignedIds.has(member.id));
            return (
              <Card key={shift.id}>
                <ShiftDetails shift={shift} trainerMode />
                {admin ? (
                  <View style={styles.actionRow}>
                    <Action label="Edit" secondary onPress={() => {
                      setEditingShift(shift);
                      setShiftDraft({
                        name: shift.name,
                        trainerId: shift.trainerId,
                        startTime: shift.startTime,
                        endTime: shift.endTime,
                        scheduledDate: shift.scheduledDate ?? "",
                        weekdays: shift.weekdays ?? [],
                        notes: shift.notes ?? "",
                      });
                    }} />
                    <Action label={shift.active ? "Deactivate" : "Activate"} disabled={busy} onPress={() => void toggleActive(shift)} />
                  </View>
                ) : (
                  <>
                    <Text style={styles.fieldLabel}>Assigned members ({shift.assignments?.length ?? 0})</Text>
                    {shift.active ? (
                      <>
                        <ChoiceRow
                          label="Member to assign"
                          options={available.map((member) => [String(member.id), text(member.name, "Member")] as const)}
                          value={assignmentDrafts[shift.id] ?? ""}
                          onChange={(memberId) => setAssignmentDrafts({ ...assignmentDrafts, [shift.id]: memberId })}
                        />
                        <Action label="Assign member" disabled={busy || !assignmentDrafts[shift.id]} onPress={() => void assignMember(shift)} />
                      </>
                    ) : null}
                    {(shift.assignments ?? []).map((assignment: Row) => (
                      <View key={assignment.id} style={styles.listRow}>
                        <Text style={styles.bodyText}>{text(assignment.member?.name, "Member")}</Text>
                        <Action label="Remove" secondary disabled={busy} onPress={() => void assignMember(shift, assignment.memberId)} />
                      </View>
                    ))}
                  </>
                )}
              </Card>
            );
          }) : <Text style={styles.empty}>No shifts to show.</Text>}
        </>
      ) : null}

      {section === "member-shift-management" && (admin || trainer || role === "USER") ? (
        <>
          {role !== "USER" ? (
            <Card>
              <SectionTitle kicker={editingShift ? "EDIT MEMBER SHIFT" : "MEMBER SCHEDULE"} title={editingShift ? "Update member shift" : "Create a member shift"} detail="Shift dates and times follow your gym schedule." />
              <Field label="Shift name" value={shiftDraft.name} onChange={(name) => setShiftDraft({ ...shiftDraft, name })} placeholder="e.g. Evening conditioning" maxLength={100} />
              <Field label="Start time (HH:MM)" value={shiftDraft.startTime} onChange={(startTime) => setShiftDraft({ ...shiftDraft, startTime })} placeholder="09:00" maxLength={5} />
              <Field label="End time (HH:MM)" value={shiftDraft.endTime} onChange={(endTime) => setShiftDraft({ ...shiftDraft, endTime })} placeholder="10:00" maxLength={5} />
              <Field label="Specific date (YYYY-MM-DD, optional)" value={shiftDraft.scheduledDate} onChange={(scheduledDate) => setShiftDraft({ ...shiftDraft, scheduledDate })} placeholder="2026-12-30" maxLength={10} />
              <WeekdayPicker selected={shiftDraft.weekdays} onChange={(weekdays) => setShiftDraft({ ...shiftDraft, weekdays })} />
              <Field label="Notes (optional)" value={shiftDraft.notes} onChange={(notes) => setShiftDraft({ ...shiftDraft, notes })} multiline maxLength={2000} />
              <Action label={busy ? "Saving…" : editingShift ? "Save shift" : "Create member shift"} disabled={busy || !shiftDraft.name.trim()} onPress={() => void saveShift()} />
              {editingShift ? <Action label="Cancel edit" secondary onPress={() => { setEditingShift(null); setShiftDraft(EMPTY_SHIFT); }} /> : null}
            </Card>
          ) : null}
          <SectionTitle kicker="SCHEDULE" title={role === "USER" ? "Your assigned shifts" : "Member shifts"} />
          {shifts.length ? shifts.map((shift) => {
            const assignedIds = new Set((shift.assignments ?? []).map((assignment: Row) => assignment.memberId));
            const available = activeMembers.filter((member) => !assignedIds.has(member.id));
            return (
              <Card key={`${shift.createdBy ? "member" : "trainer"}-${shift.id}`}>
                <ShiftDetails shift={shift} trainerMode={!shift.createdBy} />
                {role !== "USER" ? (
                  <>
                    <View style={styles.actionRow}>
                      <Action label="Edit" secondary onPress={() => {
                        setEditingShift(shift);
                        setShiftDraft({
                          ...EMPTY_SHIFT,
                          name: shift.name,
                          startTime: shift.startTime,
                          endTime: shift.endTime,
                          scheduledDate: shift.scheduledDate ?? "",
                          weekdays: shift.weekdays ?? [],
                          notes: shift.notes ?? "",
                        });
                      }} />
                      <Action label={shift.active ? "Deactivate" : "Activate"} disabled={busy} onPress={() => void toggleActive(shift)} />
                    </View>
                    <ChoiceRow label="Member to assign" options={available.map((member) => [String(member.id), text(member.name, "Member")] as const)} value={assignmentDrafts[shift.id] ?? ""} onChange={(memberId) => setAssignmentDrafts({ ...assignmentDrafts, [shift.id]: memberId })} />
                    <Action label="Assign member" disabled={busy || !shift.active || !assignmentDrafts[shift.id]} onPress={() => void assignMember(shift)} />
                    {(shift.assignments ?? []).map((assignment: Row) => (
                      <View key={assignment.id} style={styles.listRow}>
                        <Text style={styles.bodyText}>{text(assignment.member?.name, "Member")}</Text>
                        <Action label="Remove" secondary disabled={busy} onPress={() => void assignMember(shift, assignment.memberId)} />
                      </View>
                    ))}
                  </>
                ) : null}
              </Card>
            );
          }) : <Text style={styles.empty}>No shifts assigned yet.</Text>}
        </>
      ) : null}

      {(section === "trainer-attendance" && trainer) || (section === "attendance" && role === "USER") ? (
        <>
          <Card>
            <SectionTitle
              kicker="MY ATTENDANCE"
              title={attendance ? "Check-in in progress" : section === "trainer-attendance" ? "Trainer attendance" : "Member attendance"}
              detail={attendance ? `Checked in at ${displayDate(attendance.checkedInAt)}` : "Choose an attendance option enabled by your gym."}
            />
            {attendance ? (
              <Action label={busy ? "Checking out…" : "Check out"} disabled={busy} onPress={() => void runAction(async () => {
                const path = section === "trainer-attendance" ? "/api/trainer/attendance" : "/api/member/attendance";
                await requestMobileApi(token, `${path}/${attendance.id}`, { method: "PATCH" });
              }, "Checked out successfully.")} />
            ) : (
              <>
                {attendanceModes.manualAttendanceEnabled ? (
                  <Action label={busy ? "Checking in…" : "Manual check-in"} disabled={busy} onPress={() => void runAction(async () => {
                    await checkInSelfManually(token, section === "trainer-attendance");
                  }, "Checked in successfully.")} />
                ) : null}
                {attendanceModes.staticQrEnabled ? (
                  <Action label="Scan QR to check in" secondary disabled={busy} onPress={() => setShowAttendanceScanner(true)} />
                ) : null}
                {!attendanceModes.manualAttendanceEnabled && !attendanceModes.staticQrEnabled ? (
                  <Text style={styles.empty}>Attendance check-in is currently unavailable. Contact your gym.</Text>
                ) : null}
              </>
            )}
          </Card>
          <Card>
            <SectionTitle kicker="HISTORY" title="Attendance records" />
            <Field label="From (YYYY-MM-DD)" value={attendanceFrom} onChange={setAttendanceFrom} maxLength={10} />
            <Field label="To (YYYY-MM-DD)" value={attendanceTo} onChange={setAttendanceTo} maxLength={10} />
            <Action label="Apply date range" disabled={busy || !attendanceFrom || !attendanceTo} onPress={() => void (async () => {
              setBusy(true);
              try { await loadAttendanceRange(); }
              catch (error) { onError(error instanceof Error ? error.message : "Unable to load attendance history."); }
              finally { setBusy(false); }
            })()} />
            {attendanceRows.map((row) => (
              <View key={row.id} style={styles.listItem}>
                <Text style={styles.subheading}>{row.localDate}</Text>
                <Text style={styles.detail}>In: {displayDate(row.checkedInAt)}</Text>
                <Text style={styles.detail}>Out: {row.checkedOutAt ? displayDate(row.checkedOutAt) : "Still checked in"}</Text>
              </View>
            ))}
            {!attendanceRows.length ? <Text style={styles.empty}>No attendance records in this range.</Text> : null}
          </Card>
        </>
      ) : null}

      {showAttendanceScanner && (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => setShowAttendanceScanner(false)}
        >
          <AttendanceQrScanner
            roleLabel={section === "trainer-attendance" ? "Trainer" : "Member"}
            gpsRequired={attendanceModes.gpsValidationEnabled}
            onClose={() => setShowAttendanceScanner(false)}
            onScan={async (qrToken, location) => {
              setBusy(true);
              onError("");
              try {
                if (section === "trainer-attendance") {
                  await checkInTrainerWithQr(token, qrToken, location);
                } else {
                  await checkInWithQr(token, qrToken, location);
                }
                onNotice("Checked in successfully.");
                setShowAttendanceScanner(false);
                await loadSection();
                await onReload();
              } catch (error) {
                onError(error instanceof Error ? error.message : "Unable to check in with this QR code.");
                throw error;
              } finally {
                setBusy(false);
              }
            }}
          />
        </Modal>
      )}

      {section === "available-memberships" && role === "USER" ? (
        <>
          <SectionTitle kicker="MEMBERSHIPS" title="Available memberships" detail="Choosing a plan starts checkout and creates a pending subscription." />
          {plans.length ? plans.map((plan) => (
            <Card key={plan.id}>
              <Text style={styles.subheading}>{text(plan.name, "Membership plan")}</Text>
              <Text style={styles.detail}>{money(plan.promotionalAmountMinor ?? plan.amountMinor, text(plan.currency, "INR"))} · {titleCase(plan.billingCycle)}</Text>
              <Text style={styles.detail}>{plan.durationDays ? `${plan.durationDays} days` : ""}{plan.renewalPolicy ? ` · ${titleCase(plan.renewalPolicy)} renewal` : ""}</Text>
              {plan.description ? <Text style={styles.bodyText}>{plan.description}</Text> : null}
              {plan.services ? <Text style={styles.bodyText}>Includes: {Array.isArray(plan.services) ? plan.services.join(", ") : String(plan.services)}</Text> : null}
              <Action label={busy ? "Starting checkout…" : selectedPlanId === plan.id ? "Selected plan" : "Choose plan"} disabled={busy} onPress={() => {
                setSelectedPlanId(plan.id);
                void runAction(async () => {
                  await requestMobileApi(token, "/api/member/subscriptions", {
                    method: "POST",
                    body: { planId: plan.id, ...(discountCode.trim() ? { discountCode: discountCode.trim() } : {}) },
                  });
                }, "Checkout initialized. Your subscription is pending payment confirmation.");
              }} />
            </Card>
          )) : <Text style={styles.empty}>No active membership plans are available.</Text>}
          <Card>
            <Field label="Discount code (optional)" value={discountCode} onChange={setDiscountCode} maxLength={100} />
          </Card>
        </>
      ) : null}

      {section === "my-subscription" && role === "USER" ? (
        <>
          <Card>
            <SectionTitle kicker="CANCELLATION REQUEST" title="Request membership cancellation" detail="A reason is required. Requests are available only for plans that permit member requests." />
            <ChoiceRow
              label="Subscription"
              options={subscriptions.map((subscription) => {
                const plan = subscription.plan as Row | undefined;
                return [String(subscription.id), `${text(plan?.name, "Membership")} · ${titleCase(subscription.status)}`] as const;
              })}
              value={selectedSubscriptionId}
              onChange={setSelectedSubscriptionId}
            />
            <Field label="Reason" value={cancelReason} onChange={setCancelReason} multiline maxLength={2000} />
            <Action label={busy ? "Submitting…" : "Submit cancellation request"} disabled={busy || !cancelReason.trim() || !subscriptions.some((item) => item.id === selectedSubscriptionId && item.status !== "CANCELLED" && item.plan?.cancellationPolicy !== "IMMEDIATE")} onPress={() => void runAction(async () => {
              await requestMobileApi(token, `/api/member/subscriptions/${selectedSubscriptionId}`, {
                method: "POST",
                body: { reason: cancelReason.trim() },
              });
              setCancelReason("");
            }, "Cancellation request submitted.")} />
          </Card>
          <SectionTitle kicker="SUBSCRIPTION HISTORY" title="Your memberships" />
          {subscriptions.length ? subscriptions.map((subscription) => (
            <Card key={subscription.id}>
              <Text style={styles.subheading}>{text(subscription.plan?.name, "Membership")}</Text>
              <Text style={styles.detail}>Status: {titleCase(subscription.status)}</Text>
              <Text style={styles.detail}>Starts: {displayDate(subscription.startAt)}</Text>
              {subscription.endAt ? <Text style={styles.detail}>Ends: {displayDate(subscription.endAt)}</Text> : null}
            </Card>
          )) : <Text style={styles.empty}>No membership subscriptions yet.</Text>}
          {payments.length ? (
            <Card>
              <SectionTitle kicker="PAYMENTS" title="Payment history" />
              {payments.map((payment) => (
                <View key={payment.id} style={styles.listItem}>
                  <Text style={styles.bodyText}>{money(payment.amountMinor, text(payment.currency, "INR"))} · {titleCase(payment.status)}</Text>
                  <Text style={styles.detail}>{displayDate(payment.createdAt)}</Text>
                </View>
              ))}
            </Card>
          ) : null}
        </>
      ) : null}

      {section === "admin-profile" && (admin || trainer) ? (
        <>
          <Card>
            <SectionTitle kicker="STAFF PROFILE" title="Personal information" detail={adminProfile?.onboardingComplete ? "Update your account and contact details." : "Complete the required fields in your staff profile."} />
            {adminProfile?.email ? <Text style={styles.detail}>Email: {adminProfile.email}</Text> : null}
            <Field label="First name" value={adminProfileDraft.firstName} onChange={(firstName) => setAdminProfileDraft({ ...adminProfileDraft, firstName })} maxLength={100} />
            <Field label="Last name (optional)" value={adminProfileDraft.lastName} onChange={(lastName) => setAdminProfileDraft({ ...adminProfileDraft, lastName })} maxLength={100} />
            <Field label="Date of birth (YYYY-MM-DD)" value={adminProfileDraft.dateOfBirth} onChange={(dateOfBirth) => setAdminProfileDraft({ ...adminProfileDraft, dateOfBirth })} maxLength={10} />
            <ChoiceRow label="Gender" options={GENDERS} value={adminProfileDraft.gender} onChange={(gender) => setAdminProfileDraft({ ...adminProfileDraft, gender })} />
            <Field label="Mobile number" value={adminProfileDraft.mobileNumber} onChange={(mobileNumber) => setAdminProfileDraft({ ...adminProfileDraft, mobileNumber })} keyboardType="phone-pad" maxLength={25} />
            <Field label="Blood group" value={adminProfileDraft.bloodGroup} onChange={(bloodGroup) => setAdminProfileDraft({ ...adminProfileDraft, bloodGroup })} maxLength={8} />
            <Field label="Occupation (optional)" value={adminProfileDraft.occupation} onChange={(occupation) => setAdminProfileDraft({ ...adminProfileDraft, occupation })} maxLength={100} />
            <Field label="Preferred language (optional)" value={adminProfileDraft.preferredLanguage} onChange={(preferredLanguage) => setAdminProfileDraft({ ...adminProfileDraft, preferredLanguage })} maxLength={80} />
          </Card>
          <Card>
            <SectionTitle kicker="ADDRESS INFORMATION" title="Where to find you" />
            <Field label="Address line 1" value={adminProfileDraft.addressLine1} onChange={(addressLine1) => setAdminProfileDraft({ ...adminProfileDraft, addressLine1 })} maxLength={200} />
            <Field label="Address line 2 (optional)" value={adminProfileDraft.addressLine2} onChange={(addressLine2) => setAdminProfileDraft({ ...adminProfileDraft, addressLine2 })} maxLength={200} />
            <Field label="City" value={adminProfileDraft.city} onChange={(city) => setAdminProfileDraft({ ...adminProfileDraft, city })} maxLength={100} />
            <Field label="State" value={adminProfileDraft.state} onChange={(state) => setAdminProfileDraft({ ...adminProfileDraft, state })} maxLength={100} />
            <Field label="PIN code" value={adminProfileDraft.pinCode} onChange={(pinCode) => setAdminProfileDraft({ ...adminProfileDraft, pinCode })} maxLength={20} />
            <Field label="Country" value={adminProfileDraft.country} onChange={(country) => setAdminProfileDraft({ ...adminProfileDraft, country })} maxLength={100} />
            <Action
              label={busy ? "Saving profile…" : "Save profile"}
              disabled={busy || !adminProfileDraft.firstName.trim() || !adminProfileDraft.dateOfBirth || !adminProfileDraft.gender || !adminProfileDraft.mobileNumber.trim() || !adminProfileDraft.bloodGroup.trim() || !adminProfileDraft.addressLine1.trim() || !adminProfileDraft.city.trim() || !adminProfileDraft.state.trim() || !adminProfileDraft.pinCode.trim() || !adminProfileDraft.country.trim()}
              onPress={() => void saveAdminProfile()}
            />
          </Card>
        </>
      ) : null}

      {section === "tickets" ? (
        <>
          {!platformAdmin ? (
            <Card>
              <SectionTitle kicker="SUPPORT REQUEST" title="Report an issue" detail="Submit a support request to the Platform Administrator." />
              <Field label="Short description" value={ticketDraft.subject} onChange={(subject) => setTicketDraft({ ...ticketDraft, subject })} maxLength={120} />
              <ChoiceRow label="Category" options={TICKET_CATEGORIES} value={ticketDraft.category} onChange={(category) => setTicketDraft({ ...ticketDraft, category })} />
              <Field label="Subcategory (optional)" value={ticketDraft.subcategory} onChange={(subcategory) => setTicketDraft({ ...ticketDraft, subcategory })} maxLength={80} />
              <ChoiceRow label="Priority" options={TICKET_PRIORITIES.map((value) => [value, titleCase(value)] as const)} value={ticketDraft.priority} onChange={(priority) => setTicketDraft({ ...ticketDraft, priority })} />
              <Field label="Contact number" value={ticketDraft.contactPhone} onChange={(contactPhone) => setTicketDraft({ ...ticketDraft, contactPhone })} keyboardType="phone-pad" maxLength={25} editable={!principal?.phone} />
              <Field label="What happened?" value={ticketDraft.description} onChange={(description) => setTicketDraft({ ...ticketDraft, description })} multiline maxLength={5000} />
              <Action label={busy ? "Submitting…" : "Submit ticket"} disabled={busy || ticketDraft.subject.trim().length < 4 || !ticketDraft.category || ticketDraft.description.trim().length < 10 || (!principal?.phone && !ticketDraft.contactPhone.trim())} onPress={() => void createTicket()} />
            </Card>
          ) : null}
          <SectionTitle kicker={platformAdmin ? "PLATFORM SUPPORT" : "TICKET HISTORY"} title={platformAdmin ? "Incident queue" : "Your tickets"} />
          {tickets.length ? tickets.map((ticket) => (
            <Pressable key={ticket.id} onPress={() => {
              setSelectedTicketId(ticket.id);
              setTicketStatus(ticket.status);
              setTicketPriority(ticket.priority);
              setResolutionNotes(ticket.resolutionNotes ?? "");
              setComment("");
            }}>
              <Card>
                <Text style={styles.kicker}>INC{String(ticket.ticketNumber).padStart(6, "0")} · {titleCase(ticket.status)}</Text>
                <Text style={styles.subheading}>{text(ticket.subject)}</Text>
                <Text style={styles.detail}>{titleCase(ticket.category)} · {titleCase(ticket.priority)}</Text>
                <Text style={styles.detail}>{text(ticket.gym?.name, displayDate(ticket.updatedAt))}</Text>
              </Card>
            </Pressable>
          )) : <Text style={styles.empty}>No tickets yet.</Text>}
          {selectedTicket ? (
            <Card>
              <SectionTitle kicker="TICKET DETAILS" title={text(selectedTicket.subject)} detail={`INC${String(selectedTicket.ticketNumber).padStart(6, "0")} · ${titleCase(selectedTicket.status)}`} />
              <Text style={styles.bodyText}>{selectedTicket.description}</Text>
              {platformAdmin && selectedTicket.status !== "CLOSED" ? (
                <>
                  <ChoiceRow label="Status" options={(TICKET_TRANSITIONS[selectedTicket.status] ?? [selectedTicket.status]).map((value) => [value, titleCase(value)] as const)} value={ticketStatus} onChange={setTicketStatus} />
                  <ChoiceRow label="Priority" options={TICKET_PRIORITIES.map((value) => [value, titleCase(value)] as const)} value={ticketPriority} onChange={setTicketPriority} />
                  <Field label="Resolution notes (required to resolve or close)" value={resolutionNotes} onChange={setResolutionNotes} multiline maxLength={4000} />
                  <Action label="Save ticket update" disabled={busy || ((ticketStatus === "RESOLVED" || ticketStatus === "CLOSED") && resolutionNotes.trim().length < 2)} onPress={() => void updateTicket()} />
                </>
              ) : null}
              {Array.isArray(selectedTicket.comments) ? selectedTicket.comments.map((item: Row) => (
                <View key={item.id} style={styles.listItem}>
                  <Text style={styles.fieldLabel}>{text(item.author?.name, "Support")} · {displayDate(item.createdAt)}</Text>
                  <Text style={styles.bodyText}>{item.body}</Text>
                </View>
              )) : null}
              {selectedTicket.status !== "CLOSED" ? (
                <>
                  <Field label="Add an update" value={comment} onChange={setComment} multiline maxLength={2000} />
                  <Action label={busy ? "Sending…" : "Add update"} disabled={busy || !comment.trim()} onPress={() => void addTicketComment()} />
                </>
              ) : <Text style={styles.detail}>Closed tickets are read-only.</Text>}
            </Card>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 36, gap: 12, backgroundColor: "#f4f7f5" },
  loading: { minHeight: 180, justifyContent: "center", alignItems: "center", gap: 10 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#e1e9e4", gap: 12 },
  titleBlock: { gap: 5, marginBottom: 2 },
  kicker: { color: "#18785a", fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  heading: { color: "#13251d", fontSize: 20, fontWeight: "800" },
  subheading: { color: "#172820", fontSize: 17, fontWeight: "700" },
  detail: { color: "#63736a", fontSize: 13, lineHeight: 19 },
  bodyText: { color: "#26382f", fontSize: 14, lineHeight: 21 },
  field: { gap: 7 },
  fieldLabel: { color: "#34473d", fontSize: 13, fontWeight: "700" },
  input: { minHeight: 46, borderWidth: 1, borderColor: "#d5e0d9", borderRadius: 10, paddingHorizontal: 12, color: "#172820", backgroundColor: "#fff", fontSize: 15 },
  multiline: { minHeight: 92, paddingTop: 12 },
  choiceWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { borderWidth: 1, borderColor: "#d5e0d9", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fff" },
  choiceActive: { backgroundColor: "#e5f4ed", borderColor: "#18785a" },
  disabledChoice: { opacity: 0.55 },
  choiceText: { color: "#3d5147", fontSize: 13, fontWeight: "600" },
  choiceTextActive: { color: "#126143" },
  button: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 10, backgroundColor: "#18785a", alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontSize: 14, fontWeight: "700", textAlign: "center" },
  secondaryButton: { backgroundColor: "#edf3ef", borderWidth: 1, borderColor: "#d5e0d9" },
  secondaryButtonText: { color: "#28503e" },
  disabledButton: { opacity: 0.55 },
  pressedButton: { opacity: 0.82 },
  actionRow: { flexDirection: "row", gap: 8 },
  listRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 6 },
  listItem: { borderTopWidth: 1, borderTopColor: "#e8eeea", paddingTop: 10, gap: 4 },
  empty: { color: "#6d7b73", textAlign: "center", paddingVertical: 16, fontSize: 14 },
});
