import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { requestMobileApi } from "./api";
import type { MobileModuleProps } from "./types";

type RecordMap = Record<string, unknown>;

const TICKET_STATUSES = ["NEW", "IN_PROGRESS", "ON_HOLD", "RESOLVED", "CLOSED"] as const;
const TICKET_PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;

const ROLE_MENUS: Record<"ADMIN" | "TRAINER" | "USER", Array<{ id: string; label: string }>> = {
  ADMIN: [
    { id: "overview", label: "Overview" }, { id: "members", label: "Member management" },
    { id: "trainer-management", label: "Trainer management" }, { id: "shift-management", label: "Trainer shift management" },
    { id: "member-shift-management", label: "Member shift management" }, { id: "gym-platform-plan", label: "Platform subscription" },
    { id: "membership-plans", label: "Membership plans" }, { id: "client-subscriptions", label: "Membership subscriptions" },
    { id: "gym-payments", label: "Payments & receipts" }, { id: "monthly-revenue", label: "Monthly revenue" },
    { id: "expenditure-management", label: "Expenditure management" }, { id: "training", label: "Training plans" },
    { id: "diets", label: "Diet guidance" }, { id: "attendance", label: "Attendance" },
    { id: "attendance-qr", label: "Attendance QR & settings" }, { id: "payments", label: "Payments" },
    { id: "offers", label: "Offers" }, { id: "equipment", label: "Equipment" },
    { id: "admin-profile", label: "My profile" }, { id: "gym-settings", label: "Gym settings" },
    { id: "tickets", label: "Support tickets" },
  ],
  TRAINER: [
    { id: "overview", label: "Overview" }, { id: "members", label: "Member management" },
    { id: "shift-management", label: "Trainer shift management" }, { id: "member-shift-management", label: "Member shift management" },
    { id: "training", label: "Training plans" }, { id: "diets", label: "Diet guidance" },
    { id: "trainer-attendance", label: "My attendance" }, { id: "tickets", label: "Support tickets" },
  ],
  USER: [
    { id: "overview", label: "Overview" }, { id: "available-memberships", label: "Available memberships" },
    { id: "my-subscription", label: "My subscription" }, { id: "training", label: "My training" },
    { id: "smart-explorer", label: "Smart muscle explorer" }, { id: "diets", label: "Diet guidance" },
    { id: "attendance", label: "My attendance" }, { id: "fees", label: "Membership fee" },
    { id: "payments", label: "Payment history" }, { id: "offers", label: "Gym offers" },
    { id: "equipment", label: "Equipment" }, { id: "profile", label: "My account" },
    { id: "tickets", label: "Support tickets" },
  ],
};

function obj(value: unknown): RecordMap {
  return value && typeof value === "object" ? value as RecordMap : {};
}

function list(value: unknown): RecordMap[] {
  return Array.isArray(value) ? value.map(obj) : [];
}

function text(value: unknown, fallback = ""): string {
  return value == null ? fallback : String(value);
}

function title(value: unknown): string {
  return text(value).toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: unknown): string {
  if (!value) return "—";
  const date = new Date(text(value));
  return Number.isNaN(date.getTime()) ? text(value) : date.toLocaleString();
}

function Card({ title: heading, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{heading}</Text>
      {children}
    </View>
  );
}

function Button({
  label,
  onPress,
  disabled,
  danger,
  outline,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
  outline?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        outline && styles.buttonOutline,
        danger && styles.buttonDanger,
        disabled && styles.buttonDisabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
    >
      <Text style={[styles.buttonText, (outline || danger) && styles.buttonTextDark]}>{label}</Text>
    </Pressable>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  secure,
  keyboardType,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  secure?: boolean;
  keyboardType?: "default" | "email-address" | "numeric" | "phone-pad";
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        multiline={multiline}
        secureTextEntry={secure}
        keyboardType={keyboardType}
        style={[styles.input, multiline && styles.textArea]}
      />
    </View>
  );
}

function ChoiceRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.choiceRow}>
        {options.map((option) => (
          <Pressable
            key={option}
            onPress={() => onChange(option)}
            style={[styles.choice, value === option && styles.choiceActive]}
          >
            <Text style={[styles.choiceText, value === option && styles.choiceTextActive]}>{title(option)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function PlatformScreen({ token, data, onReload, onNotice, onError }: MobileModuleProps) {
  const gyms = list(data?.gyms);
  const accounts = list(data?.accounts);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<"gym" | "account" | null>(null);
  const [gymName, setGymName] = useState("");
  const [gymSlug, setGymSlug] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [accountName, setAccountName] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [accountPhone, setAccountPhone] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [accountRole, setAccountRole] = useState("ADMIN");
  const [accountGymId, setAccountGymId] = useState("");

  const normalizedQuery = query.trim().toLowerCase();
  const filteredGyms = gyms.filter((gym) =>
    [gym.name, gym.slug, gym.timezone, gym.status].some((value) => text(value).toLowerCase().includes(normalizedQuery)),
  );
  const filteredAccounts = accounts.filter((account) =>
    [account.name, account.email, account.role, account.status, obj(account.gym).name].some((value) =>
      text(value).toLowerCase().includes(normalizedQuery),
    ),
  );

  async function reloadAfter(message: string) {
    onNotice(message);
    try {
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? `Saved, but reload failed: ${error.message}` : "Saved, but reload failed.");
    }
  }

  async function createResource() {
    setBusy(true);
    try {
      if (modal === "gym") {
        await requestMobileApi(token, "/api/platform", {
          method: "POST",
          body: { action: "create-gym", name: gymName.trim(), slug: gymSlug.trim().toLowerCase(), timezone: timezone.trim() },
        });
        setGymName(""); setGymSlug(""); setTimezone("Asia/Kolkata");
        setModal(null);
        await reloadAfter("Workspace created.");
      } else if (modal === "account") {
        const result = await requestMobileApi<{ emailSent?: boolean }>(token, "/api/platform", {
          method: "POST",
          body: {
            action: "create-account",
            name: accountName.trim(),
            email: accountEmail.trim().toLowerCase(),
            phone: accountPhone.trim() || null,
            password: accountPassword,
            role: accountRole,
            ...(accountRole !== "PLATFORM_ADMIN" ? { gymId: accountGymId } : {}),
          },
        });
        if ((accountRole === "ADMIN" || accountRole === "TRAINER") && result.emailSent === false) {
          onError("Account created, but the welcome email could not be delivered.");
          try {
            await onReload();
          } catch (error) {
            onError(error instanceof Error ? `Reload failed: ${error.message}` : "Reload failed.");
          }
        } else {
          await reloadAfter("Account created.");
        }
        setAccountName(""); setAccountEmail(""); setAccountPhone(""); setAccountPassword(""); setAccountRole("ADMIN"); setAccountGymId("");
        setModal(null);
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to create platform record.");
    } finally {
      setBusy(false);
    }
  }

  async function patchResource(payload: RecordMap, success: string) {
    setBusy(true);
    try {
      await requestMobileApi(token, "/api/platform", { method: "PATCH", body: payload });
      await reloadAfter(success);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to update platform record.");
    } finally {
      setBusy(false);
    }
  }

  function deleteResource(target: "gym" | "account", id: string, label: string) {
    Alert.alert(
      `Delete ${target === "gym" ? "workspace" : "account"}?`,
      `Permanently delete "${label}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => void (async () => {
            setBusy(true);
            try {
              await requestMobileApi(token, "/api/platform", { method: "DELETE", body: { target, id } });
              await reloadAfter(target === "gym" ? "Workspace deleted." : "Account deleted.");
            } catch (error) {
              onError(error instanceof Error ? error.message : "Unable to delete platform record.");
            } finally {
              setBusy(false);
            }
          })(),
        },
      ],
    );
  }

  return (
    <View>
      <View style={styles.actionRow}>
        <Button label="+ New workspace" onPress={() => setModal("gym")} disabled={busy} />
        <Button label="+ New account" onPress={() => setModal("account")} outline disabled={busy} />
      </View>
      <Field label="Search workspaces and accounts" value={query} onChange={setQuery} placeholder="Name, email, status, workspace..." />

      <Card title={`Workspaces (${filteredGyms.length})`}>
        {filteredGyms.length === 0 ? <Text style={styles.muted}>No workspaces found.</Text> : filteredGyms.map((gym) => (
          <View key={text(gym.id)} style={styles.record}>
            <Text style={styles.recordTitle}>{text(gym.name)}</Text>
            <Text style={styles.recordMeta}>{text(gym.slug)} · {text(gym.code)} · {text(gym.timezone)}</Text>
            <Text style={styles.recordMeta}>Accounts: {text(obj(gym._count).users ?? 0)} · {title(gym.status)}</Text>
            <View style={styles.actionRow}>
              <Button
                label={gym.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                onPress={() => void patchResource(
                  { target: "gym", id: gym.id, status: gym.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" },
                  "Platform record updated.",
                )}
                outline disabled={busy}
              />
              <Button label="Delete" danger onPress={() => deleteResource("gym", text(gym.id), text(gym.name))} disabled={busy} />
            </View>
          </View>
        ))}
      </Card>

      <Card title={`Accounts (${filteredAccounts.length})`}>
        {filteredAccounts.length === 0 ? <Text style={styles.muted}>No accounts found.</Text> : filteredAccounts.map((account) => {
          const gym = obj(account.gym);
          return (
            <View key={text(account.id)} style={styles.record}>
              <Text style={styles.recordTitle}>{text(account.name)}</Text>
              <Text style={styles.recordMeta}>{text(account.email)} · {title(account.role)}</Text>
              <Text style={styles.recordMeta}>{gym.name ? `${text(gym.name)} (${text(gym.code)})` : "No workspace"} · {title(account.status)}</Text>
              <View style={styles.actionRow}>
                <Button
                  label={account.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                  onPress={() => void patchResource(
                    { target: "account", id: account.id, status: account.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" },
                    "Platform record updated.",
                  )}
                  outline disabled={busy}
                />
                <Button label="Delete" danger onPress={() => deleteResource("account", text(account.id), text(account.name))} disabled={busy} />
              </View>
            </View>
          );
        })}
      </Card>

      <Modal visible={modal !== null} transparent animationType="slide" onRequestClose={() => { if (!busy) setModal(null); }}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{modal === "gym" ? "Create workspace" : "Create account"}</Text>
            <ScrollView>
              {modal === "gym" ? (
                <>
                  <Field label="Gym name" value={gymName} onChange={setGymName} placeholder="Northside Strength" />
                  <Field label="Workspace slug" value={gymSlug} onChange={(value) => setGymSlug(value.trim().toLowerCase().replace(/\s+/g, "-"))} placeholder="northside-strength" />
                  <Field label="Timezone" value={timezone} onChange={setTimezone} placeholder="Asia/Kolkata" />
                </>
              ) : (
                <>
                  <Field label="Full name" value={accountName} onChange={setAccountName} />
                  <Field label="Email" value={accountEmail} onChange={setAccountEmail} keyboardType="email-address" />
                  <Field label="Contact number" value={accountPhone} onChange={setAccountPhone} keyboardType="phone-pad" />
                  <Field label="Temporary password" value={accountPassword} onChange={setAccountPassword} secure />
                  <ChoiceRow label="Role" options={["PLATFORM_ADMIN", "ADMIN", "TRAINER", "USER"]} value={accountRole} onChange={setAccountRole} />
                  {accountRole !== "PLATFORM_ADMIN" && (
                    <ChoiceRow
                      label="Workspace"
                      options={gyms.filter((gym) => gym.status === "ACTIVE").map((gym) => text(gym.id))}
                      value={accountGymId}
                      onChange={setAccountGymId}
                    />
                  )}
                </>
              )}
              <View style={styles.actionRow}>
                <Button label={busy ? "Saving..." : "Create"} onPress={() => void createResource()} disabled={busy ||
                  (modal === "gym" ? !gymName.trim() || !gymSlug.trim() || !timezone.trim() : !accountName.trim() || !accountEmail.trim() || accountPassword.length < 12 ||
                    (accountRole !== "PLATFORM_ADMIN" && !accountGymId))} />
                <Button label="Cancel" outline onPress={() => setModal(null)} disabled={busy} />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function TicketsScreen({ token, onReload, onNotice, onError }: MobileModuleProps) {
  const [tickets, setTickets] = useState<RecordMap[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [status, setStatus] = useState("NEW");
  const [priority, setPriority] = useState("MEDIUM");
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const result = await requestMobileApi<{ tickets: RecordMap[] }>(token, "/api/tickets");
      setTickets(result.tickets ?? []);
      setSelectedId((current) => {
        if (result.tickets.some((ticket) => ticket.id === current)) return current;
        return result.tickets[0]?.id ? text(result.tickets[0].id) : "";
      });
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to load tickets.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [token]);

  const selected = useMemo(() => tickets.find((ticket) => text(ticket.id) === selectedId) ?? null, [tickets, selectedId]);

  function selectTicket(ticket: RecordMap) {
    setSelectedId(text(ticket.id));
    setStatus(text(ticket.status, "NEW"));
    setPriority(text(ticket.priority, "MEDIUM"));
    setResolutionNotes(text(ticket.resolutionNotes));
    setComment("");
  }

  function nextStatuses(current: string): string[] {
    const transitions: Record<string, string[]> = {
      NEW: ["NEW", "IN_PROGRESS", "ON_HOLD", "RESOLVED"],
      IN_PROGRESS: ["IN_PROGRESS", "ON_HOLD", "RESOLVED"],
      ON_HOLD: ["ON_HOLD", "IN_PROGRESS", "RESOLVED"],
      RESOLVED: ["RESOLVED", "IN_PROGRESS", "CLOSED"],
      CLOSED: ["CLOSED"],
    };
    return transitions[current] ?? [current];
  }

  async function updateTicket(body: RecordMap, success: string) {
    if (!selected) return;
    setBusy(true);
    try {
      await requestMobileApi(token, `/api/tickets/${text(selected.id)}`, { method: "PATCH", body });
      onNotice(success);
      await load();
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to update ticket.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      {loading && <ActivityIndicator style={styles.loader} />}
      <Card title={`Incident queue (${tickets.length})`}>
        <Button label="Refresh tickets" outline onPress={() => void load()} disabled={loading || busy} />
        {tickets.length === 0 ? <Text style={styles.muted}>No tickets yet.</Text> : tickets.map((ticket) => (
          <Pressable
            key={text(ticket.id)}
            onPress={() => selectTicket(ticket)}
            style={[styles.ticketRow, text(ticket.id) === selectedId && styles.ticketSelected]}
          >
            <Text style={styles.recordTitle}>INC{text(ticket.ticketNumber).padStart(6, "0")} · {title(ticket.status)}</Text>
            <Text style={styles.recordMeta}>{text(ticket.subject)}</Text>
            <Text style={styles.recordMeta}>{title(ticket.category)} · {title(ticket.priority)}</Text>
          </Pressable>
        ))}
      </Card>

      {selected ? (
        <Card title={text(selected.subject)}>
          <Text style={styles.recordMeta}>INC{text(selected.ticketNumber).padStart(6, "0")} · {title(selected.category)}</Text>
          <Text style={styles.description}>{text(selected.description)}</Text>
          {selected.resolutionNotes ? (
            <View style={styles.resolution}>
              <Text style={styles.fieldLabel}>Resolution</Text>
              <Text style={styles.description}>{text(selected.resolutionNotes)}</Text>
            </View>
          ) : null}

          {text(selected.status) !== "CLOSED" ? (
            <>
              <ChoiceRow label="Status" options={nextStatuses(text(selected.status))} value={status} onChange={setStatus} />
              <ChoiceRow label="Priority" options={[...TICKET_PRIORITIES]} value={priority} onChange={setPriority} />
              <Field label="Resolution notes" value={resolutionNotes} onChange={setResolutionNotes} multiline />
              <View style={styles.actionRow}>
                <Button
                  label={busy ? "Saving..." : "Save ticket update"}
                  onPress={() => void updateTicket({
                    status,
                    priority,
                    ...(resolutionNotes.trim() ? { resolutionNotes: resolutionNotes.trim() } : {}),
                  }, `INC${text(selected.ticketNumber).padStart(6, "0")} was updated.`)}
                  disabled={busy}
                />
              </View>
            </>
          ) : <Text style={styles.muted}>Closed tickets are read-only.</Text>}

          <Card title={`Updates (${list(selected.comments).length})`}>
            {list(selected.comments).length === 0 ? <Text style={styles.muted}>No updates yet.</Text> : list(selected.comments).slice().reverse().map((item) => (
              <View key={text(item.id)} style={styles.comment}>
                <Text style={styles.recordTitle}>{text(obj(item.author).name)}</Text>
                <Text style={styles.recordMeta}>{formatDate(item.createdAt)}</Text>
                <Text style={styles.description}>{text(item.body)}</Text>
              </View>
            ))}
            {text(selected.status) !== "CLOSED" ? (
              <>
                <Field label="Add an update" value={comment} onChange={setComment} multiline />
                <Button
                  label={busy ? "Sending..." : "Add update"}
                  outline
                  onPress={() => void updateTicket({ comment: comment.trim() }, "Your update was added to the ticket.")}
                  disabled={busy || !comment.trim()}
                />
              </>
            ) : null}
          </Card>
        </Card>
      ) : (
        <Card title="Ticket details">
          <Text style={styles.muted}>Select a ticket to view details and update it.</Text>
        </Card>
      )}
    </View>
  );
}

export function PlatformAdminMobileModule(props: MobileModuleProps): React.ReactElement | null {
  const section = props.section as string;
  if (section === "platform") return <PlatformScreen {...props} />;
  if (section === "platform-subscriptions") return <PlatformSubscriptionsScreen {...props} />;
  if (section === "tickets") return <TicketsScreen {...props} />;
  if (section === "menu-management") return <MenuManagementScreen {...props} />;
  if (section === "system-settings") return <SystemSettingsScreen {...props} />;
  if (section === "activity") return <ActivityScreen {...props} />;
  return null;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fff",
    borderColor: "#dfe5e1",
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
    padding: 14,
  },
  cardTitle: { color: "#17211b", fontSize: 17, fontWeight: "700", marginBottom: 10 },
  field: { marginBottom: 12 },
  fieldLabel: { color: "#4e5a53", fontSize: 13, fontWeight: "600", marginBottom: 6 },
  input: {
    borderColor: "#ccd6cf",
    borderRadius: 8,
    borderWidth: 1,
    color: "#17211b",
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  textArea: { minHeight: 92, textAlignVertical: "top" },
  button: {
    alignItems: "center",
    backgroundColor: "#246b45",
    borderRadius: 8,
    justifyContent: "center",
    marginBottom: 4,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  buttonOutline: { backgroundColor: "#fff", borderColor: "#246b45", borderWidth: 1 },
  buttonDanger: { backgroundColor: "#fff", borderColor: "#b84b4b", borderWidth: 1 },
  buttonDisabled: { opacity: 0.45 },
  buttonPressed: { opacity: 0.75 },
  buttonText: { color: "#fff", fontSize: 14, fontWeight: "700", textAlign: "center" },
  buttonTextDark: { color: "#246b45" },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  record: { borderTopColor: "#edf0ed", borderTopWidth: 1, paddingVertical: 12 },
  recordTitle: { color: "#17211b", fontSize: 15, fontWeight: "700", marginBottom: 3 },
  recordMeta: { color: "#667268", fontSize: 13, lineHeight: 19, marginBottom: 4 },
  muted: { color: "#667268", fontSize: 13, lineHeight: 20, marginVertical: 8 },
  modalBackdrop: { backgroundColor: "rgba(23,33,27,0.45)", flex: 1, justifyContent: "center", padding: 16 },
  modalCard: { backgroundColor: "#fff", borderRadius: 14, maxHeight: "88%", padding: 16 },
  modalTitle: { color: "#17211b", fontSize: 20, fontWeight: "800", marginBottom: 14 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  choice: { borderColor: "#ccd6cf", borderRadius: 18, borderWidth: 1, marginBottom: 4, paddingHorizontal: 9, paddingVertical: 7 },
  choiceActive: { backgroundColor: "#eaf4ee", borderColor: "#246b45" },
  choiceText: { color: "#667268", fontSize: 12 },
  choiceTextActive: { color: "#246b45", fontWeight: "700" },
  loader: { marginVertical: 12 },
  menuRow: { alignItems: "center", borderRadius: 8, borderWidth: 1, flexDirection: "row", justifyContent: "space-between", marginBottom: 7, paddingHorizontal: 10, paddingVertical: 12 },
  menuEnabled: { backgroundColor: "#f6faf7", borderColor: "#c7dacf" },
  menuDisabled: { backgroundColor: "#fafafa", borderColor: "#dfe5e1" },
  menuLabel: { color: "#17211b", flex: 1, fontSize: 14, fontWeight: "600" },
  menuState: { color: "#667268", fontSize: 12, marginLeft: 8 },
  entitlementRow: { alignItems: "flex-start", backgroundColor: "#f8fafc", borderColor: "#e0e5ec", borderRadius: 10, borderWidth: 1, flexDirection: "row", gap: 10, marginBottom: 7, padding: 11 },
  entitlementSelected: { backgroundColor: "#eef9f0", borderColor: "#80c992" },
  entitlementCheck: { color: "#18785a", fontSize: 16, fontWeight: "800" },
  entitlementCopy: { flex: 1, gap: 3 },
  description: { color: "#344139", fontSize: 14, lineHeight: 21, marginBottom: 10 },
  resolution: { backgroundColor: "#f2f7f4", borderRadius: 8, marginBottom: 10, padding: 10 },
  ticketRow: { borderColor: "#dfe5e1", borderRadius: 8, borderWidth: 1, marginBottom: 8, padding: 10 },
  ticketSelected: { backgroundColor: "#eef6f1", borderColor: "#246b45" },
  comment: { borderTopColor: "#edf0ed", borderTopWidth: 1, paddingVertical: 10 },
});

function SystemSettingsScreen({ token, data, onReload, onNotice, onError }: MobileModuleProps) {
  const settings = list(data?.settings);
  const values = Object.fromEntries(settings.map((setting) => [text(setting.key), text(setting.value)]));
  const [platformName, setPlatformName] = useState(text(values.platform_name, "Clieto Fit"));
  const [supportEmail, setSupportEmail] = useState(text(values.support_email));
  const [maintenance, setMaintenance] = useState(text(values.maintenance_mode, "false") === "true" ? "true" : "false");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPlatformName(text(values.platform_name, "Clieto Fit"));
    setSupportEmail(text(values.support_email));
    setMaintenance(text(values.maintenance_mode, "false") === "true" ? "true" : "false");
  }, [data]);

  async function save() {
    setBusy(true);
    try {
      await requestMobileApi(token, "/api/platform", { method: "POST", body: { action: "set-setting", key: "platform_name", value: platformName.trim() } });
      if (supportEmail.trim()) {
        await requestMobileApi(token, "/api/platform", { method: "POST", body: { action: "set-setting", key: "support_email", value: supportEmail.trim() } });
      }
      await requestMobileApi(token, "/api/platform", { method: "POST", body: { action: "set-setting", key: "maintenance_mode", value: maintenance } });
      onNotice("Platform settings saved.");
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to save platform settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Platform configuration">
      <Text style={styles.muted}>Only known, non-secret settings can be managed here.</Text>
      <Field label="Platform name" value={platformName} onChange={setPlatformName} />
      <Field label="Support email" value={supportEmail} onChange={setSupportEmail} keyboardType="email-address" />
      <ChoiceRow label="Maintenance mode" options={["false", "true"]} value={maintenance} onChange={setMaintenance} />
      <Button label={busy ? "Saving..." : "Save settings"} onPress={() => void save()} disabled={busy || !platformName.trim()} />
    </Card>
  );
}

function MenuManagementScreen({ token, data, onReload, onNotice, onError }: MobileModuleProps) {
  const disabledMenus = listDataStrings(data?.disabledMenus);
  const [busyKey, setBusyKey] = useState("");

  async function setVisibility(role: "ADMIN" | "TRAINER" | "USER", menuId: string, enabled: boolean) {
    const key = `${role}:${menuId}`;
    setBusyKey(key);
    try {
      await requestMobileApi(token, "/api/platform", {
        method: "POST",
        body: { action: "set-menu-visibility", role, menuId, enabled },
      });
      await onReload();
      onNotice(`${enabled ? "Enabled" : "Hidden"} ${menuId} for ${role === "ADMIN" ? "Gym Admins" : role === "TRAINER" ? "Trainers" : "Members"}.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to update menu visibility.");
    } finally {
      setBusyKey("");
    }
  }

  return (
    <View>
      {(["ADMIN", "TRAINER", "USER"] as const).map((role) => (
        <Card key={role} title={role === "ADMIN" ? "Gym Admin menus" : role === "TRAINER" ? "Trainer menus" : "Member menus"}>
          {ROLE_MENUS[role].map((item) => {
            const key = `${role}:${item.id}`;
            const enabled = !disabledMenus.includes(key);
            return (
              <Pressable
                key={key}
                disabled={busyKey !== ""}
                onPress={() => void setVisibility(role, item.id, !enabled)}
                style={[styles.menuRow, enabled ? styles.menuEnabled : styles.menuDisabled]}
              >
                <Text style={styles.menuLabel}>{item.label}</Text>
                <Text style={styles.menuState}>{busyKey === key ? "Saving..." : enabled ? "Visible" : "Hidden"}</Text>
              </Pressable>
            );
          })}
        </Card>
      ))}
    </View>
  );
}

function listDataStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function ActivityScreen({ data }: MobileModuleProps) {
  const audits = list(data?.audits);
  return (
    <Card title={`Recent platform activity (${audits.length})`}>
      {audits.length === 0 ? <Text style={styles.muted}>No activity recorded.</Text> : audits.map((audit) => (
        <View key={text(audit.id)} style={styles.record}>
          <Text style={styles.recordTitle}>{title(audit.action)}</Text>
          <Text style={styles.recordMeta}>{text(obj(audit.actor).name, "Platform administrator")} · {text(audit.entityType)} · {text(audit.entityId).slice(0, 10)}</Text>
          <Text style={styles.recordMeta}>{formatDate(audit.createdAt)}</Text>
        </View>
      ))}
    </Card>
  );
}

function PlatformSubscriptionsScreen({ token, data, onReload, onNotice, onError }: MobileModuleProps) {
  const [subscriptionData, setSubscriptionData] = useState<RecordMap>(data ?? {});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createPlan, setCreatePlan] = useState(false);
  const [assignPlan, setAssignPlan] = useState(false);
  const [editPlanId, setEditPlanId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [billingCycle, setBillingCycle] = useState("MONTHLY");
  const [durationDays, setDurationDays] = useState("30");
  const [amountMinor, setAmountMinor] = useState("0");
  const [trialDays, setTrialDays] = useState("0");
  const [graceDays, setGraceDays] = useState("0");
  const [clientLimit, setClientLimit] = useState("");
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>(["gym.membership_plans"]);
  const [gymId, setGymId] = useState("");
  const [planId, setPlanId] = useState("");

  async function load() {
    setLoading(true);
    try {
      const result = await requestMobileApi<RecordMap>(token, "/api/platform/subscriptions");
      setSubscriptionData(result);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to load subscriptions.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [token]);

  async function action(body: RecordMap, success: string) {
    setBusy(true);
    try {
      await requestMobileApi(token, "/api/platform/subscriptions", { method: "POST", body });
      onNotice(success);
      await load();
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to update subscriptions.");
    } finally {
      setBusy(false);
    }
  }

  async function savePlan() {
    setBusy(true);
    try {
      if (editPlanId) {
        await requestMobileApi(token, `/api/platform/subscriptions/${editPlanId}`, {
          method: "PATCH",
          body: {
            name: name.trim(),
            description: description.trim(),
            billingCycle,
            durationDays: Number(durationDays),
            amountMinor: Number(amountMinor),
            trialDays: Number(trialDays),
            gracePeriodDays: Number(graceDays),
            clientLimit: clientLimit ? Number(clientLimit) : null,
            entitlements: selectedFeatures.map((featureCode) => ({
              featureCode,
              enabled: true,
              ...(featureCode === "gym.member_limit" && clientLimit ? { limitValue: Number(clientLimit) } : {}),
            })),
          },
        });
        onNotice("Subscription plan updated.");
        setEditPlanId("");
      } else {
        await requestMobileApi(token, "/api/platform/subscriptions", {
          method: "POST",
          body: {
            action: "create-plan",
            name: name.trim(),
            description: description.trim(),
            billingCycle,
            durationDays: Number(durationDays),
            amountMinor: Number(amountMinor),
            currency: "INR",
            trialDays: Number(trialDays),
            gracePeriodDays: Number(graceDays),
            clientLimit: clientLimit ? Number(clientLimit) : null,
            entitlements: selectedFeatures.map((featureCode) => ({
              featureCode,
              enabled: true,
              ...(featureCode === "gym.member_limit" && clientLimit ? { limitValue: Number(clientLimit) } : {}),
            })),
          },
        });
        onNotice("Subscription plan created.");
        setCreatePlan(false);
      }
      setName(""); setDescription(""); setBillingCycle("MONTHLY"); setDurationDays("30"); setAmountMinor("0"); setTrialDays("0"); setGraceDays("0"); setClientLimit(""); setSelectedFeatures(["gym.membership_plans"]);
      await load();
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to save subscription plan.");
    } finally {
      setBusy(false);
    }
  }

  const gyms = list(subscriptionData.gyms);
  const plans = list(subscriptionData.plans);
  const subscriptions = list(subscriptionData.subscriptions);

  function openEdit(plan: RecordMap) {
    setEditPlanId(text(plan.id));
    setName(text(plan.name));
    setDescription(text(plan.description));
    setBillingCycle(text(plan.billingCycle, "MONTHLY"));
    setDurationDays(text(plan.durationDays, "30"));
    setAmountMinor(text(plan.amountMinor, "0"));
    setTrialDays(text(plan.trialDays, "0"));
    setGraceDays(text(plan.gracePeriodDays, "0"));
    setClientLimit(text(plan.clientLimit, ""));
    setSelectedFeatures(list(plan.entitlements).filter((item) => item.enabled !== false).map((item) => text(item.featureCode)));
  }

  return (
    <View>
      {loading && <ActivityIndicator style={styles.loader} />}
      <View style={styles.actionRow}>
        <Button label="+ Create plan" onPress={() => { setCreatePlan(true); setEditPlanId(""); setName(""); setDescription(""); setSelectedFeatures(["gym.membership_plans"]); setClientLimit(""); }} disabled={busy} />
        <Button label="Assign plan" outline onPress={() => setAssignPlan(true)} disabled={busy} />
      </View>

      <Card title={`Plans (${plans.length})`}>
        {plans.length === 0 ? <Text style={styles.muted}>No subscription plans yet.</Text> : plans.map((plan) => (
          <View key={text(plan.id)} style={styles.record}>
            <Text style={styles.recordTitle}>{text(plan.name)}</Text>
            <Text style={styles.recordMeta}>{text(plan.billingCycle)} · {text(plan.durationDays)} days · {text(plan.amountMinor)} minor units</Text>
            <Text style={styles.recordMeta}>Trial {text(plan.trialDays)} days · {plan.active === false ? "Inactive" : "Active"}</Text>
            <View style={styles.actionRow}>
              <Button label="Edit" outline onPress={() => openEdit(plan)} disabled={busy} />
              <Button
                label={plan.active === false ? "Activate" : "Deactivate"}
                onPress={() => void (async () => {
                  setBusy(true);
                  try {
                    await requestMobileApi(token, `/api/platform/subscriptions/${text(plan.id)}`, {
                      method: "PATCH",
                      body: { active: plan.active === false },
                    });
                    onNotice("Subscription plan updated.");
                    await load();
                    await onReload();
                  } catch (error) {
                    onError(error instanceof Error ? error.message : "Unable to update subscription plan.");
                  } finally {
                    setBusy(false);
                  }
                })()}
                disabled={busy}
              />
            </View>
          </View>
        ))}
      </Card>

      <Card title={`Gym subscriptions (${subscriptions.length})`}>
        {subscriptions.length === 0 ? <Text style={styles.muted}>No gym subscriptions assigned yet.</Text> : subscriptions.map((subscription) => {
          const gym = obj(subscription.gym);
          const plan = obj(subscription.plan);
          const status = text(subscription.status, "UNKNOWN");
          return (
            <View key={text(subscription.id)} style={styles.record}>
              <Text style={styles.recordTitle}>{text(gym.name)}</Text>
              <Text style={styles.recordMeta}>{text(plan.name)} · {title(status)}</Text>
              <View style={styles.actionRow}>
                {status !== "ACTIVE" && status !== "TRIAL" && (
                  <Button label={status === "PENDING" ? "Activate" : "Reactivate"} outline onPress={() => void action({ action: "reactivate", subscriptionId: subscription.id }, "Gym subscription updated.")} disabled={busy} />
                )}
                {status === "ACTIVE" && (
                  <Button label="Suspend" outline onPress={() => void action({ action: "suspend", subscriptionId: subscription.id }, "Gym subscription suspended.")} disabled={busy} />
                )}
                <Button label="Cancel" danger onPress={() => void action({ action: "cancel", subscriptionId: subscription.id }, "Gym subscription cancelled.")} disabled={busy} />
              </View>
            </View>
          );
        })}
      </Card>

      <Modal visible={createPlan || !!editPlanId} transparent animationType="slide" onRequestClose={() => { if (!busy) { setCreatePlan(false); setEditPlanId(""); } }}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{editPlanId ? "Edit plan" : "Create platform plan"}</Text>
            <ScrollView>
              <Field label="Plan name" value={name} onChange={setName} />
              <Field label="Description" value={description} onChange={setDescription} multiline />
              <ChoiceRow label="Billing cycle" options={["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY", "CUSTOM"]} value={billingCycle} onChange={setBillingCycle} />
              <Field label="Duration (days)" value={durationDays} onChange={setDurationDays} keyboardType="numeric" />
              <Field label="Amount (minor units)" value={amountMinor} onChange={setAmountMinor} keyboardType="numeric" />
              <Field label="Trial days" value={trialDays} onChange={setTrialDays} keyboardType="numeric" />
              <Field label="Grace period days" value={graceDays} onChange={setGraceDays} keyboardType="numeric" />
              <Field label="Member limit (optional)" value={clientLimit} onChange={setClientLimit} keyboardType="numeric" />
              <Text style={styles.fieldLabel}>Feature entitlements</Text>
              {list(subscriptionData.features).map((feature) => {
                const code = text(feature.code);
                const selected = selectedFeatures.includes(code);
                return (
                  <Pressable
                    key={code}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                    onPress={() => setSelectedFeatures((current) => selected
                      ? current.filter((item) => item !== code)
                      : [...current, code])}
                    style={[styles.entitlementRow, selected && styles.entitlementSelected]}
                  >
                    <Text style={styles.entitlementCheck}>{selected ? "✓" : "○"}</Text>
                    <View style={styles.entitlementCopy}>
                      <Text style={styles.recordTitle}>{text(feature.name, code)}</Text>
                      {feature.description ? <Text style={styles.recordMeta}>{text(feature.description)}</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
              <View style={styles.actionRow}>
                <Button label={busy ? "Saving..." : "Save"} onPress={() => void savePlan()} disabled={busy || name.trim().length < 2 || !durationDays || !amountMinor} />
                <Button label="Cancel" outline onPress={() => { setCreatePlan(false); setEditPlanId(""); }} disabled={busy} />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={assignPlan} transparent animationType="slide" onRequestClose={() => setAssignPlan(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Assign subscription plan</Text>
            <ChoiceRow label="Gym" options={gyms.map((gym) => text(gym.id))} value={gymId} onChange={setGymId} />
            <ChoiceRow label="Plan" options={plans.filter((plan) => plan.active !== false).map((plan) => text(plan.id))} value={planId} onChange={setPlanId} />
            <View style={styles.actionRow}>
              <Button label="Assign" onPress={() => void (async () => {
                if (!gymId || !planId) return;
                await action({ action: "assign", gymId, planId }, "Plan assigned.");
                setAssignPlan(false); setGymId(""); setPlanId("");
              })()} disabled={busy || !gymId || !planId} />
              <Button label="Cancel" outline onPress={() => setAssignPlan(false)} disabled={busy} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
