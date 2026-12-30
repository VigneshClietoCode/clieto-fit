import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { getRecords, requestMobileApi } from "./api";
import type { Principal, RecordSummary, Section } from "./types";

type Field = {
  key: string;
  label: string;
  placeholder?: string;
  multiline?: boolean;
  secret?: boolean;
  optional?: boolean;
};

type Option = { id: string; label: string };
type Resource = Exclude<Section, "overview">;

const fieldSets: Partial<Record<Resource, Field[]>> = {
  members: [
    { key: "name", label: "Full name" },
    { key: "email", label: "Email address" },
    { key: "password", label: "Temporary password (12+ characters)", secret: true },
    { key: "phone", label: "Phone number", optional: true },
    { key: "feeId", label: "Membership fee", optional: true },
  ],
  "trainer-management": [
    { key: "name", label: "Full name" },
    { key: "email", label: "Email address" },
    { key: "password", label: "Temporary password (12+ characters)", secret: true },
    { key: "phone", label: "Phone number", optional: true },
  ],
  training: [
    { key: "title", label: "Plan name" },
    { key: "details", label: "Plan details", multiline: true },
    { key: "schedule", label: "Schedule", multiline: true, optional: true },
    { key: "memberId", label: "Member" },
    { key: "trainerId", label: "Trainer", optional: true },
  ],
  diets: [
    { key: "title", label: "Plan name" },
    { key: "details", label: "Diet guidance", multiline: true },
    { key: "memberId", label: "Member" },
    { key: "trainerId", label: "Trainer", optional: true },
  ],
  fees: [
    { key: "name", label: "Fee name" },
    { key: "amountCents", label: "Monthly amount in cents" },
    { key: "description", label: "Description", multiline: true, optional: true },
    { key: "active", label: "Status", optional: true },
  ],
  payments: [
    { key: "memberId", label: "Member" },
    { key: "billingMonth", label: "Billing month (YYYY-MM)" },
    { key: "amountCents", label: "Amount in cents" },
    { key: "status", label: "Payment status" },
    { key: "dueAt", label: "Due date (ISO date)", optional: true },
  ],
  offers: [
    { key: "title", label: "Offer title" },
    { key: "description", label: "Description", multiline: true, optional: true },
    { key: "enabled", label: "Availability" },
    { key: "startsAt", label: "Starts at (ISO date)", optional: true },
    { key: "endsAt", label: "Ends at (ISO date)", optional: true },
  ],
  equipment: [
    { key: "name", label: "Equipment name" },
    { key: "description", label: "Description", multiline: true, optional: true },
  ],
};

const enumOptions: Record<string, Option[]> = {
  active: [{ id: "true", label: "Active" }, { id: "false", label: "Inactive" }],
  enabled: [{ id: "true", label: "Available" }, { id: "false", label: "Hidden" }],
  status: [
    { id: "PAID", label: "Paid" },
    { id: "PARTIAL", label: "Partial" },
    { id: "OVERDUE", label: "Overdue" },
    { id: "REFUNDED", label: "Refunded" },
  ],
};

function stringValue(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value === "boolean") return String(value);
  return "";
}

function rowTitle(row: Record<string, unknown>): string {
  const member = row.member as Record<string, unknown> | undefined;
  const user = row.user as Record<string, unknown> | undefined;
  return stringValue(
    row.name ?? row.title ?? member?.name ?? user?.name ?? row.billingMonth ?? row.id,
  ) || "Record";
}

function rowSubtitle(row: Record<string, unknown>): string {
  const detail = row.details ?? row.description ?? row.email ?? row.schedule;
  const status = row.status ?? (typeof row.active === "boolean" ? (row.active ? "Active" : "Inactive") : undefined);
  return [stringValue(detail), stringValue(status)].filter(Boolean).join(" · ");
}

export default function MobileRecordManager({
  role,
  section,
  records,
  token,
  onReload,
  onNotice,
  onError,
}: {
  role: Principal["role"];
  section: Resource;
  records: RecordSummary[];
  token: string;
  onReload: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState<Record<string, Option[]>>({});
  const editable = role === "ADMIN" || (role === "TRAINER" && ["training", "diets"].includes(section));
  const fields = useMemo(
    () => {
      const configured = fieldSets[section] ?? [];
      if (role === "TRAINER") {
        return configured.filter((field) => field.key !== "trainerId");
      }
      if (section === "training") {
        return configured.map((field) =>
          field.key === "trainerId" ? { ...field, optional: false } : field,
        );
      }
      return configured;
    },
    [role, section],
  );
  const canCreate = editable && section !== "attendance";
  const canDelete = editable && ["training", "diets", "fees", "offers", "equipment", "attendance"].includes(section);

  useEffect(() => {
    setDraft({});
    setEditing(null);
    let active = true;
    const needed: Array<[string, Resource]> = [];
    if (editable && section === "members") needed.push(["feeId", "fees"]);
    if (editable && ["training", "diets", "payments"].includes(section)) needed.push(["memberId", "members"]);
    if (editable && ["training", "diets"].includes(section) && role === "ADMIN") needed.push(["trainerId", "trainer-management"]);
    Promise.all(
      needed.map(async ([key, resource]) => {
        const resourceName = resource === "trainer-management" ? "trainers" : resource;
        const rows = await getRecords(token, resourceName as Exclude<Section, "overview">);
        const nextOptions = rows.map((row) => ({
          id: row.id,
          label: [row.name, row.email].filter(Boolean).join(" · ") || row.id,
        }));
        return [key, nextOptions] as const;
      }),
    )
      .then((loaded) => {
        if (active) setOptions(Object.fromEntries(loaded));
      })
      .catch((error: unknown) => {
        if (active) onError(error instanceof Error ? error.message : "Could not load record options.");
      });
    return () => {
      active = false;
    };
  }, [editable, onError, role, section, token]);

  function startEdit(row: Record<string, unknown>) {
    const next: Record<string, string> = {};
    for (const field of fields) next[field.key] = stringValue(row[field.key]);
    if (section === "training" || section === "diets") {
      const trainer = row.trainer as Record<string, unknown> | undefined;
      const member = row.member as Record<string, unknown> | undefined;
      next.memberId = stringValue(row.memberId ?? member?.id);
      next.trainerId = stringValue(row.trainerId ?? trainer?.id);
    }
    if (section === "payments") {
      const member = row.member as Record<string, unknown> | undefined;
      next.memberId = stringValue(row.memberId ?? member?.id);
    }
    setEditing(row);
    setDraft(next);
  }

  async function save() {
    const body: Record<string, unknown> = {};
    for (const field of fields) {
      if (field.key === "active" && !editing) continue;
      const value = draft[field.key]?.trim() ?? "";
      if (field.key === "password" && editing && !value) continue;
      if (field.optional && !value) continue;
      if (field.key === "amountCents") {
        const amount = Number(value);
        if (!Number.isSafeInteger(amount) || amount < (section === "fees" ? 1 : 0)) {
          onError("Enter a valid amount in cents.");
          return;
        }
        body[field.key] = amount;
      } else if (field.key === "startsAt" || field.key === "endsAt" || field.key === "dueAt") {
        body[field.key] = value || null;
      } else if (field.key === "active" || field.key === "enabled") {
        body[field.key] = value === "true";
      } else if (field.key === "feeId" || field.key === "trainerId") {
        body[field.key] = value || null;
      } else {
        body[field.key] = value;
      }
    }
    if (section === "payments" && !body.status) body.status = "PAID";
    if (section === "offers" && body.enabled === undefined) body.enabled = true;
    if (editing && section === "members") body.status = stringValue(editing.status) || "ACTIVE";
    if (editing && section === "trainer-management") body.status = stringValue(editing.status) || "ACTIVE";
    if (editing && section === "fees") body.active = typeof editing.active === "boolean" ? editing.active : true;

    setBusy(true);
    try {
      const resource = section === "trainer-management" ? "trainers" : section;
      const endpoint = `/api/records/${resource}${editing ? `/${encodeURIComponent(String(editing.id))}` : ""}`;
      await requestMobileApi(token, endpoint, {
        method: editing ? "PATCH" : "POST",
        body,
      });
      setEditing(null);
      setDraft({});
      onNotice(editing ? "Record updated." : "Record created.");
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not save this record.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: Record<string, unknown>) {
    Alert.alert("Delete record?", `Delete ${rowTitle(row)}? This cannot be undone.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          void (async () => {
            setBusy(true);
            try {
              const resource = section === "trainer-management" ? "trainers" : section;
              await requestMobileApi(token, `/api/records/${resource}/${encodeURIComponent(String(row.id))}`, { method: "DELETE" });
              onNotice("Record deleted.");
              await onReload();
            } catch (error) {
              onError(error instanceof Error ? error.message : "Could not delete this record.");
            } finally {
              setBusy(false);
            }
          })();
        },
      },
    ]);
  }

  async function changeStatus(row: Record<string, unknown>) {
    const active = row.status === "ACTIVE";
    setBusy(true);
    try {
      const resource = section === "trainer-management" ? "trainers" : section;
      await requestMobileApi(token, `/api/records/${resource}/${encodeURIComponent(String(row.id))}`, {
        method: "PATCH",
        body: { status: active ? "SUSPENDED" : "ACTIVE" },
      });
      onNotice(active ? "Account suspended." : "Account activated.");
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not update account status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      {canCreate ? (
        <View style={styles.form}>
          <Text style={styles.heading}>{editing ? "Edit record" : "Add a record"}</Text>
          {fields.map((field) => {
            if (field.key === "active" && !editing) return null;
            const choices = options[field.key] ?? enumOptions[field.key];
            return (
              <View key={field.key}>
                <Text style={styles.label}>{field.label}{field.optional ? " (optional)" : ""}</Text>
                {choices ? (
                  <View style={styles.choices}>
                    {field.optional ? (
                      <Pressable
                        onPress={() => setDraft((current) => ({ ...current, [field.key]: "" }))}
                        style={[styles.choice, !draft[field.key] && styles.choiceSelected]}
                      >
                        <Text style={styles.choiceText}>None</Text>
                      </Pressable>
                    ) : null}
                    {choices.map((choice) => (
                      <Pressable
                        key={choice.id}
                        onPress={() => setDraft((current) => ({ ...current, [field.key]: choice.id }))}
                        style={[styles.choice, draft[field.key] === choice.id && styles.choiceSelected]}
                      >
                        <Text style={styles.choiceText}>{choice.label}</Text>
                      </Pressable>
                    ))}
                    {!choices.length ? <Text style={styles.helper}>No options available.</Text> : null}
                  </View>
                ) : (
                  <TextInput
                    accessibilityLabel={field.label}
                    autoCapitalize={field.key === "email" ? "none" : "sentences"}
                    keyboardType={field.key === "email" ? "email-address" : field.key === "amountCents" ? "numeric" : "default"}
                    multiline={field.multiline}
                    onChangeText={(value) => setDraft((current) => ({ ...current, [field.key]: value }))}
                    placeholder={field.placeholder ?? field.label}
                    placeholderTextColor="#7f8792"
                    secureTextEntry={field.secret}
                    style={[styles.input, field.multiline && styles.multiline]}
                    value={draft[field.key] ?? ""}
                  />
                )}
              </View>
            );
          })}
          <View style={styles.actions}>
            <Pressable disabled={busy} onPress={() => void save()} style={[styles.button, busy && styles.disabled]}>
              <Text style={styles.buttonText}>{busy ? "Saving..." : editing ? "Save changes" : "Create"}</Text>
            </Pressable>
            {editing ? (
              <Pressable disabled={busy} onPress={() => { setEditing(null); setDraft({}); }} style={styles.secondaryButton}>
                <Text style={styles.secondaryText}>Cancel</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={styles.list}>
        {records.map((record) => {
          const row = record as Record<string, unknown>;
          const status = row.status;
          return (
            <View key={record.id} style={styles.card}>
              <Text style={styles.cardTitle}>{rowTitle(row)}</Text>
              {rowSubtitle(row) ? <Text style={styles.cardDetail}>{rowSubtitle(row)}</Text> : null}
              {editable ? (
                <View style={styles.actions}>
                  {section !== "attendance" ? (
                    <Pressable disabled={busy} onPress={() => startEdit(row)} style={styles.secondaryButton}>
                      <Text style={styles.secondaryText}>Edit</Text>
                    </Pressable>
                  ) : null}
                  {["members", "trainer-management"].includes(section) ? (
                    <Pressable disabled={busy} onPress={() => void changeStatus(row)} style={styles.secondaryButton}>
                      <Text style={styles.secondaryText}>{status === "ACTIVE" ? "Suspend" : "Activate"}</Text>
                    </Pressable>
                  ) : null}
                  {canDelete ? (
                    <Pressable disabled={busy} onPress={() => void remove(row)} style={styles.deleteButton}>
                      <Text style={styles.deleteText}>Delete</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
        {!records.length ? <Text style={styles.empty}>Nothing to show yet.</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 16 },
  form: { backgroundColor: "#151a20", borderColor: "#29313a", borderRadius: 16, borderWidth: 1, gap: 12, padding: 16 },
  heading: { color: "#f5f7fa", fontSize: 18, fontWeight: "700" },
  label: { color: "#c0c6ce", fontSize: 13, fontWeight: "600", marginBottom: 6 },
  input: { backgroundColor: "#0f1318", borderColor: "#303943", borderRadius: 10, borderWidth: 1, color: "#f5f7fa", minHeight: 44, paddingHorizontal: 12 },
  multiline: { minHeight: 88, paddingTop: 10, textAlignVertical: "top" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { backgroundColor: "#10151b", borderColor: "#303943", borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8 },
  choiceSelected: { backgroundColor: "#233528", borderColor: "#79db92" },
  choiceText: { color: "#dce2e8", fontSize: 12 },
  helper: { color: "#929aa5", paddingVertical: 8 },
  actions: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  button: { alignItems: "center", backgroundColor: "#9ce9ad", borderRadius: 10, justifyContent: "center", minHeight: 42, paddingHorizontal: 16 },
  buttonText: { color: "#101810", fontWeight: "800" },
  secondaryButton: { backgroundColor: "#20272f", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  secondaryText: { color: "#dce2e8", fontWeight: "600" },
  deleteButton: { backgroundColor: "#3a2024", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  deleteText: { color: "#ff9ba5", fontWeight: "600" },
  disabled: { opacity: 0.6 },
  list: { gap: 10 },
  card: { backgroundColor: "#151a20", borderColor: "#29313a", borderRadius: 14, borderWidth: 1, padding: 14 },
  cardTitle: { color: "#f5f7fa", fontSize: 15, fontWeight: "700" },
  cardDetail: { color: "#aeb7c1", fontSize: 13, lineHeight: 19, marginTop: 5 },
  empty: { color: "#aeb7c1", paddingVertical: 18, textAlign: "center" },
});
