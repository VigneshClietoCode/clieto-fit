import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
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
    { key: "phone", label: "Phone number" },
    { key: "feeId", label: "Membership fee", optional: true },
  ],
  "trainer-management": [
    { key: "name", label: "Full name" },
    { key: "email", label: "Email address" },
    { key: "password", label: "Temporary password (12+ characters)", secret: true },
    { key: "phone", label: "Phone number" },
  ],
  training: [
    { key: "title", label: "Plan name" },
    { key: "details", label: "Plan details", multiline: true },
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
    { key: "amount", label: "Amount received" },
    { key: "paymentType", label: "Payment type" },
    { key: "paymentMethod", label: "Payment mode" },
    { key: "transactionRef", label: "Transaction/reference ID", optional: true },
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
  paymentType: [
    { id: "FULL", label: "Full Payment" },
    { id: "PARTIAL", label: "Partial Payment" },
  ],
  paymentMethod: [
    { id: "CASH", label: "Cash" },
    { id: "UPI", label: "UPI" },
    { id: "BANK_TRANSFER", label: "Bank transfer" },
    { id: "NEFT", label: "NEFT" },
    { id: "RTGS", label: "RTGS" },
    { id: "IMPS", label: "IMPS" },
    { id: "DEBIT_CARD", label: "Debit card" },
    { id: "CREDIT_CARD", label: "Credit card" },
    { id: "CHEQUE", label: "Cheque" },
    { id: "OTHER", label: "Other" },
  ],
};

function paymentAmount(
  amountMinor: unknown,
  currency: unknown,
  display: "symbol" | "code" = "symbol",
): string {
  const amount = Number(amountMinor);
  if (!Number.isFinite(amount)) return "—";
  const code = currency === "USD" ? "USD" : "INR";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: code,
    currencyDisplay: display,
  }).format(amount / 100);
}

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

function rowSubtitle(row: Record<string, unknown>, section: Resource): string {
  if (section === "payments") {
    return [
      `${paymentAmount(row.amountCents, row.currency)} received`,
      `Pending ${paymentAmount(row.pendingBalanceCents, row.currency)}`,
      row.paymentType === "PARTIAL" ? "Partial payment" : "Full payment",
      stringValue(row.billingMonth),
      stringValue(row.status),
      stringValue(row.paymentMethod),
      stringValue(row.transactionRef),
      stringValue(row.recordedAt),
    ].filter(Boolean).join(" · ");
  }
  const detail = row.details ?? row.description ?? row.email ?? row.schedule;
  const status = row.status ?? (typeof row.active === "boolean" ? (row.active ? "Active" : "Inactive") : undefined);
  return [stringValue(detail), stringValue(status)].filter(Boolean).join(" · ");
}

export default function MobileRecordManager({
  role,
  section,
  records,
  token,
  gymId,
  gymName,
  gymTimezone,
  onReload,
  onNotice,
  onError,
}: {
  role: Principal["role"];
  section: Resource;
  records: RecordSummary[];
  token: string;
  gymId: string | null;
  gymName: string | null;
  gymTimezone: string | null;
  onReload: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const initialDraft: Record<string, string> = {};
  if (section === "payments") {
    const monthParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: gymTimezone ?? "UTC",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(new Date());
    const month = `${monthParts.find((part) => part.type === "year")?.value}-${monthParts.find((part) => part.type === "month")?.value}`;
    initialDraft.billingMonth = month;
    initialDraft.paymentType = "FULL";
    initialDraft.paymentMethod = "CASH";
  }
  const [draft, setDraft] = useState(initialDraft);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const saveInProgress = useRef(false);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [options, setOptions] = useState<Record<string, Option[]>>({});
  const [memberRecords, setMemberRecords] = useState<RecordSummary[]>([]);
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
    let active = true;
    const needed: Array<[string, Resource]> = [];
    if (editable && section === "members") needed.push(["feeId", "fees"]);
    if (editable && ["training", "diets", "payments"].includes(section)) needed.push(["memberId", "members"]);
    if (editable && ["training", "diets"].includes(section) && role === "ADMIN") needed.push(["trainerId", "trainer-management"]);
    Promise.all(
      needed.map(async ([key, resource]) => {
        const resourceName = resource === "trainer-management" ? "trainers" : resource;
        const rows = await getRecords(token, resourceName as Exclude<Section, "overview">);
        const availableRows = resource === "members"
          ? rows.filter((row) => row.status === "ACTIVE")
          : rows;
        const nextOptions = availableRows.map((row) => ({
          id: row.id,
          label: [row.name, row.email].filter(Boolean).join(" · ") || row.id,
        }));
        return { key, options: nextOptions, records: resource === "members" ? availableRows : undefined };
      }),
    )
      .then((loaded) => {
        if (!active) return;
        setOptions(Object.fromEntries(loaded.map(({ key, options: nextOptions }) => [key, nextOptions])));
        setMemberRecords(loaded.find(({ key }) => key === "memberId")?.records ?? []);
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
    if (saveInProgress.current) return;
    const body: Record<string, unknown> = {};
    if (
      ((section === "members" && role === "ADMIN") || section === "trainer-management") &&
      !draft.phone?.trim()
    ) {
      onError("Contact number is required.");
      return;
    }
    for (const field of fields) {
      if (field.key === "active" && !editing) continue;
      const value = draft[field.key]?.trim() ?? "";
      if (field.key === "password" && editing && !value) continue;
      if (field.optional && !value) continue;
      if (section === "payments" && field.key === "amount") {
        const amountCents = Math.round(Number(value) * 100);
        if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
          onError("Enter an amount greater than zero.");
          return;
        }
        body.amountCents = amountCents;
      } else if (field.key === "amountCents") {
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
    if (section === "offers" && body.enabled === undefined) body.enabled = true;
    if (editing && section === "members") body.status = stringValue(editing.status) || "ACTIVE";
    if (editing && section === "trainer-management") body.status = stringValue(editing.status) || "ACTIVE";
    if (editing && section === "fees") body.active = typeof editing.active === "boolean" ? editing.active : true;

    saveInProgress.current = true;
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
      saveInProgress.current = false;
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

  async function shareReceipt(row: Record<string, unknown>) {
    setReceiptBusy(true);
    try {
      const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
      const document = await PDFDocument.create();
      const page = document.addPage([612, 792]);
      const regularFont = await document.embedFont(StandardFonts.Helvetica);
      const boldFont = await document.embedFont(StandardFonts.HelveticaBold);
      const member = row.member as Record<string, unknown> | undefined;
      const clientSubscription = row.clientSubscription as Record<string, unknown> | undefined;
      const plan = clientSubscription?.plan as Record<string, unknown> | undefined;
      const fee = row.fee as Record<string, unknown> | undefined;
      const safeText = (value: unknown) => String(value ?? "—")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .replace(/[^\x20-\x7E]/g, "?");
      let y = 746;
      const addLine = (text: string, bold = false, size = 11) => {
        const font = bold ? boldFont : regularFont;
        const words = safeText(text).split(/\s+/);
        let line = "";
        for (const word of words) {
          const nextLine = line ? `${line} ${word}` : word;
          if (line && font.widthOfTextAtSize(nextLine, size) > 516) {
            page.drawText(line, { x: 48, y, size, font, color: rgb(0.16, 0.17, 0.2) });
            y -= size + 6;
            line = word;
          } else {
            line = nextLine;
          }
        }
        if (line) {
          page.drawText(line, { x: 48, y, size, font, color: rgb(0.16, 0.17, 0.2) });
          y -= size + 6;
        }
      };
      const addSection = (title: string) => {
        y -= 8;
        addLine(title, true, 13);
      };
      const currency = row.currency ?? "INR";
      const recordedAt = typeof row.recordedAt === "string" ? new Date(row.recordedAt) : null;
      const paymentDate = recordedAt && !Number.isNaN(recordedAt.getTime())
        ? new Intl.DateTimeFormat(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: gymTimezone ?? "UTC",
          }).format(recordedAt)
        : "—";

      addLine(gymName ?? "Gym", true, 20);
      addLine("PAYMENT RECEIPT", true, 14);
      addLine(`Gym ID: ${gymId ?? "—"}`);
      addLine(`Timezone: ${gymTimezone ?? "UTC"}`);
      addSection("Member details");
      addLine(`Member: ${member?.name ?? "Member"}`);
      addLine(`Member ID: ${member?.memberCode ?? "—"}`);
      addLine(`Email: ${member?.email ?? "—"}`);
      addLine(`Phone: ${member?.phone ?? "—"}`);
      addSection("Payment details");
      addLine(`Receipt ID: ${row.id}`);
      addLine(`Membership: ${plan?.name ?? fee?.name ?? row.billingMonth ?? "—"}`);
      addLine(`Total membership fee: ${paymentAmount(row.expectedCents, currency, "code")}`);
      addLine(`Amount paid: ${paymentAmount(row.amountCents, currency, "code")}`, true, 12);
      addLine(`Pending balance: ${paymentAmount(row.pendingBalanceCents, currency, "code")}`);
      addLine(`Payment type: ${row.paymentType === "PARTIAL" ? "Partial Payment" : "Full Payment"}`);
      addLine(`Payment date: ${paymentDate}`);
      addLine(`Payment mode: ${row.paymentMethod ?? "—"}`);
      addLine(`Transaction/reference ID: ${row.transactionRef ?? "—"}`);
      addLine(`Payment status: ${row.status ?? "—"}`);
      const bytes = await document.save();
      const file = new File(Paths.cache, `payment-receipt-${String(row.id)}.pdf`);
      await file.write(new Uint8Array(bytes));
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error("File sharing is not available on this device.");
      }
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/pdf",
        dialogTitle: "Payment receipt",
      });
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to generate the payment receipt.");
    } finally {
      setReceiptBusy(false);
    }
  }

  const selectedMember = memberRecords.find((member) => member.id === draft.memberId);
  const selectedSubscription = selectedMember?.clientSubscriptions?.[0];
  const billingMonth = draft.billingMonth ?? "";
  const latestPayment = selectedMember
    ? records.find((payment) =>
        payment.memberId === selectedMember.id &&
        payment.billingMonth === billingMonth &&
        (selectedSubscription
          ? payment.clientSubscriptionId === selectedSubscription.id
          : !payment.clientSubscriptionId),
      )
    : undefined;
  const expectedPaymentAmount =
    latestPayment?.expectedCents ??
    (selectedSubscription?.expectedAmountMinor || selectedMember?.fee?.amountCents);
  const pendingPaymentAmount = latestPayment?.pendingBalanceCents ?? expectedPaymentAmount;
  const paymentCurrency = selectedSubscription?.plan.currency ?? latestPayment?.currency ?? "INR";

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
                    keyboardType={field.key === "email"
                      ? "email-address"
                      : field.key === "amountCents" || field.key === "amount"
                        ? "decimal-pad"
                        : "default"}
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
          {section === "payments" && role === "ADMIN" ? (
            <Text style={styles.helper}>
              {selectedMember
                ? `${selectedSubscription?.plan.name ?? selectedMember.fee?.name ?? "Membership"} · Total ${paymentAmount(expectedPaymentAmount, paymentCurrency)} · Paid ${paymentAmount(
                    expectedPaymentAmount !== undefined && pendingPaymentAmount !== undefined
                      ? expectedPaymentAmount - pendingPaymentAmount
                      : undefined,
                    paymentCurrency,
                  )} · Remaining ${paymentAmount(pendingPaymentAmount, paymentCurrency)}`
                : "Select a member to see their assigned plan or fee balance."}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Pressable disabled={busy} onPress={() => void save()} style={[styles.button, busy && styles.disabled]}>
              <Text style={styles.buttonText}>{busy ? "Saving..." : editing ? "Save changes" : section === "payments" ? "Record payment" : "Create"}</Text>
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
              {rowSubtitle(row, section) ? <Text style={styles.cardDetail}>{rowSubtitle(row, section)}</Text> : null}
              {section === "payments" ? (
                <Pressable
                  disabled={receiptBusy}
                  onPress={() => void shareReceipt(row)}
                  style={[styles.secondaryButton, receiptBusy && styles.disabled]}
                >
                  <Text style={styles.secondaryText}>{receiptBusy ? "Preparing receipt..." : "Download Receipt"}</Text>
                </Pressable>
              ) : null}
              {editable ? (
                <View style={styles.actions}>
                  {section !== "attendance" && section !== "payments" ? (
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
