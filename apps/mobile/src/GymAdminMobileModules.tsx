import { useCallback, useEffect, useMemo, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import { apiUrl, requestMobileApi } from "./api";
import type { MobileModuleProps, Section } from "./types";

type Row = Record<string, unknown>;

const asObject = (value: unknown): Row =>
  typeof value === "object" && value !== null ? value as Row : {};
const asRows = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((row): row is Row => typeof row === "object" && row !== null) : [];
const text = (value: unknown, fallback = "—"): string =>
  value === null || value === undefined || value === "" ? fallback : String(value);
const nested = (row: Row, key: string): Row => asObject(row[key]);
const inr = (minor: unknown): string => {
  const amount = Number(minor);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(amount / 100)
    : "—";
};
const today = () => new Date().toISOString().slice(0, 10);

function Page({ children }: { children: React.ReactNode }) {
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>{children}</ScrollView>;
}

function Heading({ title, detail }: { title: string; detail?: string }) {
  return <View style={styles.heading}><Text style={styles.title}>{title}</Text>{detail ? <Text style={styles.muted}>{detail}</Text> : null}</View>;
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={styles.card}><Text style={styles.cardTitle}>{title}</Text>{children}</View>;
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  keyboardType,
  multiline,
  secureTextEntry,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "numeric" | "email-address" | "phone-pad";
  multiline?: boolean;
  secureTextEntry?: boolean;
}) {
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor="#8490a2"
      keyboardType={keyboardType}
      multiline={multiline}
      secureTextEntry={secureTextEntry}
      style={[styles.input, multiline && styles.multiline]}
    />
  </View>;
}

function Choice({
  label,
  value,
  options,
  optionLabels,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  optionLabels?: string[];
  onChange: (value: string) => void;
}) {
  if (!options.length) {
    return <View style={styles.field}><Text style={styles.label}>{label}</Text><Text style={styles.muted}>No options available.</Text></View>;
  }
  const current = Math.max(0, options.indexOf(value));
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <View style={styles.choiceRow}>
      <Pressable accessibilityLabel={`Previous ${label}`} style={styles.choiceButton} onPress={() => onChange(options[(current + options.length - 1) % options.length])}>
        <Text style={styles.buttonText}>‹</Text>
      </Pressable>
      <Text style={styles.choiceValue}>{optionLabels?.[current] ?? value.replace(/_/g, " ")}</Text>
      <Pressable accessibilityLabel={`Next ${label}`} style={styles.choiceButton} onPress={() => onChange(options[(current + 1) % options.length])}>
        <Text style={styles.buttonText}>›</Text>
      </Pressable>
    </View>
  </View>;
}

function Action({
  label,
  onPress,
  disabled,
  secondary,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.action, secondary && styles.secondaryAction, disabled && styles.disabled]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
  </Pressable>;
}

function RecordCard({ title, detail, meta, action, children }: { title: string; detail?: string; meta?: string; action?: React.ReactNode; children?: React.ReactNode }) {
  return <View style={styles.record}>
    <Text style={styles.recordTitle}>{title}</Text>
    {detail ? <Text style={styles.recordDetail}>{detail}</Text> : null}
    {meta ? <Text style={styles.recordMeta}>{meta}</Text> : null}
    {action}
    {children}
  </View>;
}

function useAction(props: MobileModuleProps) {
  const [busy, setBusy] = useState(false);
  const act = useCallback(async (operation: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await operation();
      props.onNotice(message);
      await props.onReload();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : "The change could not be completed.");
    } finally {
      setBusy(false);
    }
  }, [props]);
  return { busy, act };
}

function MemberShiftModule(props: MobileModuleProps) {
  const { busy, act } = useAction(props);
  const [shifts, setShifts] = useState<Row[]>([]);
  const [members, setMembers] = useState<Row[]>([]);
  const [draft, setDraft] = useState({
    id: "", name: "", startTime: "09:00", endTime: "10:00",
    scheduledDate: "", weekdays: "", notes: "",
  });
  const [memberId, setMemberId] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      requestMobileApi<{ shifts?: Row[] }>(props.token, "/api/member-shifts"),
      requestMobileApi<{ records?: Row[] }>(props.token, "/api/records/members"),
    ])
      .then(([result, memberResult]) => {
        if (!active) return;
        setShifts(result.shifts ?? []);
        setMembers((memberResult.records ?? []).filter((row) => row.status === "ACTIVE"));
      })
      .catch((error: unknown) => { if (active) props.onError(error instanceof Error ? error.message : "Unable to load shifts."); });
    return () => { active = false; };
  }, [props.token, props.onError, props.data]);

  const save = () => {
    const weekdays = draft.weekdays.split(",").map((day) => day.trim().toUpperCase()).filter(Boolean);
    const body = {
      name: draft.name,
      startTime: draft.startTime,
      endTime: draft.endTime,
      scheduledDate: draft.scheduledDate || null,
      weekdays,
      notes: draft.notes,
    };
    void act(
      () => requestMobileApi(
        props.token,
        draft.id ? `/api/member-shifts/${draft.id}` : "/api/member-shifts",
        { method: draft.id ? "PATCH" : "POST", body },
      ),
      draft.id ? "Shift updated." : "Shift created.",
    );
    setDraft({ id: "", name: "", startTime: "09:00", endTime: "10:00", scheduledDate: "", weekdays: "", notes: "" });
  };

  const toggle = (shift: Row) => void act(
    () => requestMobileApi(props.token, `/api/member-shifts/${String(shift.id)}`, { method: "PATCH", body: { active: !shift.active } }),
    shift.active ? "Shift deactivated." : "Shift activated.",
  );
  const assign = (shift: Row) => {
    const selectedMemberId = memberId || String(members[0]?.id ?? "");
    if (!selectedMemberId) return props.onError("Choose a member to assign.");
    void act(
      () => requestMobileApi(props.token, `/api/member-shifts/${String(shift.id)}/members`, { method: "POST", body: { memberId: selectedMemberId } }),
      "Member assigned to shift.",
    );
    setMemberId("");
  };
  const remove = (shift: Row, member: Row) => void act(
    () => requestMobileApi(props.token, `/api/member-shifts/${String(shift.id)}/members`, { method: "DELETE", body: { memberId: member.id } }),
    `${text(member.name, "Member")} removed from shift.`,
  );

  return <Page>
    <Heading title="Member shifts" detail="Create member schedules and manage assignments." />
    <Text style={styles.muted}>Each member can have only one active member shift. Remove the current assignment before assigning another.</Text>
    <Card title={draft.id ? "Edit shift" : "Create shift"}>
      <Field label="Shift name" value={draft.name} onChange={(name) => setDraft({ ...draft, name })} />
      <Field label="Start time (HH:MM)" value={draft.startTime} onChange={(startTime) => setDraft({ ...draft, startTime })} />
      <Field label="End time (HH:MM)" value={draft.endTime} onChange={(endTime) => setDraft({ ...draft, endTime })} />
      <Field label="Scheduled date (optional)" value={draft.scheduledDate} onChange={(scheduledDate) => setDraft({ ...draft, scheduledDate })} placeholder="YYYY-MM-DD" />
      <Field label="Weekdays (comma separated)" value={draft.weekdays} onChange={(weekdays) => setDraft({ ...draft, weekdays })} placeholder="MONDAY, WEDNESDAY, FRIDAY" />
      <Field label="Notes" value={draft.notes} onChange={(notes) => setDraft({ ...draft, notes })} multiline />
      <Action label={busy ? "Saving…" : draft.id ? "Update shift" : "Create shift"} disabled={busy || !draft.name} onPress={save} />
      {draft.id ? <Action secondary label="Cancel edit" onPress={() => setDraft({ id: "", name: "", startTime: "09:00", endTime: "10:00", scheduledDate: "", weekdays: "", notes: "" })} /> : null}
    </Card>
    <Card title={`${shifts.length} member shifts`}>
      {!shifts.length ? <Text style={styles.muted}>No member shifts yet.</Text> : shifts.map((shift) => {
        const assignments = asRows(shift.assignments);
        return <RecordCard
          key={String(shift.id)}
          title={text(shift.name)}
          detail={`${text(shift.startTime)}–${text(shift.endTime)} · ${text(shift.scheduledDate, Array.isArray(shift.weekdays) ? shift.weekdays.join(", ") : "No schedule")} · ${text(nested(shift, "createdBy").name, "Gym Admin")}`}
          meta={`${shift.active ? "Active" : "Inactive"} · ${assignments.length} assigned`}
          action={<View style={styles.actionGroup}>
            <Action secondary label="Edit" onPress={() => setDraft({
              id: String(shift.id), name: text(shift.name, ""),
              startTime: text(shift.startTime, "09:00"), endTime: text(shift.endTime, "10:00"),
              scheduledDate: text(shift.scheduledDate, ""), weekdays: Array.isArray(shift.weekdays) ? shift.weekdays.join(", ") : "",
              notes: text(shift.notes, ""),
            })} />
            <Action secondary label={shift.active ? "Deactivate" : "Activate"} disabled={busy} onPress={() => toggle(shift)} />
          </View>}
        >
          {assignments.map((assignment) => {
            const member = nested(assignment, "member");
            return <View style={styles.inline} key={String(assignment.id)}>
              <Text style={styles.recordMeta}>{text(member.name, text(assignment.memberId, "Member"))}</Text>
              <Pressable onPress={() => remove(shift, member)}><Text style={styles.link}>Remove</Text></Pressable>
            </View>;
          })}
          <View style={styles.inline}>
            {members.length ? <View style={styles.flex}>
              <Choice
                label="Member to assign"
                value={memberId || String(members[0].id)}
                options={members.map((member) => String(member.id))}
                optionLabels={members.map((member) => `${text(member.name)}${member.memberCode ? ` · ${text(member.memberCode)}` : ""}`)}
                onChange={setMemberId}
              />
            </View> : <Text style={styles.muted}>No active members available.</Text>}
            <Action label="Assign" disabled={busy || !members.length} onPress={() => assign(shift)} />
          </View>
        </RecordCard>;
      })}
    </Card>
  </Page>;
}

export function TrainerAssignmentModule(props: MobileModuleProps) {
  const { busy, act } = useAction(props);
  const isTrainer = props.data?.principalRole === "TRAINER";
  const currentTrainerId = text(props.data?.trainerId, "");
  const members = asRows(props.data?.members);
  const [trainers, setTrainers] = useState<Row[]>([]);
  const [trainerId, setTrainerId] = useState("");
  const [memberId, setMemberId] = useState("");
  const activeTrainers = trainers.filter((trainer) => trainer.status === "ACTIVE");
  const availableMembers = members.filter((member) => member.status === "ACTIVE" && !member.assignedTrainerId);
  const assignedMembers = members.filter((member) =>
    member.assignedTrainerId && (!isTrainer || member.assignedTrainerId === currentTrainerId),
  );

  useEffect(() => {
    if (isTrainer) return;
    let active = true;
    requestMobileApi<{ records?: Row[] }>(props.token, "/api/records/trainers")
      .then((result) => {
        if (!active) return;
        const nextTrainers = result.records ?? [];
        setTrainers(nextTrainers);
        setTrainerId((current) => current || String(nextTrainers.find((trainer) => trainer.status === "ACTIVE")?.id ?? ""));
      })
      .catch((error: unknown) => {
        if (active) props.onError(error instanceof Error ? error.message : "Unable to load trainers.");
      });
    return () => { active = false; };
  }, [isTrainer, props.token, props.onError]);

  const assign = () => {
    const selectedMemberId = memberId || String(availableMembers[0]?.id ?? "");
    const selectedTrainerId = isTrainer ? currentTrainerId : trainerId;
    if (!selectedMemberId) return props.onError("Choose an active member to assign.");
    if (!selectedTrainerId) return props.onError("Choose an active trainer.");
    void act(
      () => requestMobileApi(props.token, "/api/trainer-assignments", {
        method: "POST",
        body: { memberId: selectedMemberId, ...(isTrainer ? {} : { trainerId: selectedTrainerId }) },
      }),
      "Member assigned to trainer.",
    );
    setMemberId("");
  };

  const unassign = (member: Row) => void act(
    () => requestMobileApi(props.token, "/api/trainer-assignments", {
      method: "DELETE",
      body: { memberId: member.id },
    }),
    `${text(member.name, "Member")} removed from trainer assignment.`,
  );

  return <Page>
    <Heading
      title="Assign Trainer"
      detail={isTrainer ? "Assign unassigned members to yourself and manage your roster." : "Assign each member to one trainer."}
    />
    <Card title="Assign a member">
      {!isTrainer ? activeTrainers.length ? <Choice
        label="Trainer"
        value={trainerId || String(activeTrainers[0].id)}
        options={activeTrainers.map((trainer) => String(trainer.id))}
        optionLabels={activeTrainers.map((trainer) => `${text(trainer.name)}${trainer.trainerCode ? ` · ${text(trainer.trainerCode)}` : ""}`)}
        onChange={setTrainerId}
      /> : <Text style={styles.muted}>No active trainers are available.</Text> : null}
      {availableMembers.length ? <Choice
        label="Member"
        value={memberId || String(availableMembers[0].id)}
        options={availableMembers.map((member) => String(member.id))}
        optionLabels={availableMembers.map((member) => `${text(member.name)}${member.memberCode ? ` · ${text(member.memberCode)}` : ""}`)}
        onChange={setMemberId}
      /> : <Text style={styles.muted}>No active unassigned members are available.</Text>}
      <Action
        label="Assign member"
        disabled={busy || !availableMembers.length || (!isTrainer && !activeTrainers.length)}
        onPress={assign}
      />
    </Card>
    <Card title={isTrainer ? "Your assigned members" : "Current assignments"}>
      {assignedMembers.length ? assignedMembers.map((member) => {
        const assignedTrainer = nested(member, "assignedTrainer");
        return <RecordCard
          key={String(member.id)}
          title={text(member.name, "Member")}
          detail={`${text(member.memberCode, "No Member ID")} · ${text(assignedTrainer.name, "Trainer")}`}
          meta={member.status === "ACTIVE" ? "Active" : "Inactive member"}
          action={<Action secondary label="Unassign" disabled={busy} onPress={() => unassign(member)} />}
        />;
      }) : <Text style={styles.muted}>No members are assigned yet.</Text>}
    </Card>
  </Page>;
}

function MembershipPlans(props: MobileModuleProps) {
  const { busy, act } = useAction(props);
  const [draft, setDraft] = useState({ name: "", description: "", amount: "", days: "30", cycle: "MONTHLY" });
  const [editingPlanId, setEditingPlanId] = useState("");
  const plans = asRows(props.data?.plans);
  const create = () => {
    const body = {
      name: draft.name.trim(), description: draft.description, billingCycle: draft.cycle,
      durationDays: Number(draft.days), amountMinor: Math.round(Number(draft.amount) * 100),
      currency: "INR", trialDays: 0, gracePeriodDays: 0, includedServices: [],
      renewalPolicy: "MANUAL", cancellationPolicy: "AT_PERIOD_END",
      active: editingPlanId ? plans.find((plan) => plan.id === editingPlanId)?.active === true : true,
    };
    void act(
      () => requestMobileApi(props.token, editingPlanId ? `/api/gym/membership-plans/${editingPlanId}` : "/api/gym/membership-plans", { method: editingPlanId ? "PATCH" : "POST", body }),
      editingPlanId ? "Membership plan updated." : "Membership plan created.",
    );
    setEditingPlanId("");
    setDraft({ name: "", description: "", amount: "", days: "30", cycle: "MONTHLY" });
  };
  return <Page>
    <Heading title="Membership plans" detail="Create plans that members can purchase." />
    <Card title="New plan">
      <Field label="Plan name" value={draft.name} onChange={(name) => setDraft({ ...draft, name })} />
      <Field label="Description" value={draft.description} onChange={(description) => setDraft({ ...draft, description })} multiline />
      <Field label="Price (INR)" value={draft.amount} onChange={(amount) => setDraft({ ...draft, amount })} keyboardType="numeric" />
      <Field label="Duration (days)" value={draft.days} onChange={(days) => setDraft({ ...draft, days })} keyboardType="numeric" />
      <Choice label="Billing cycle" value={draft.cycle} options={["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY", "CUSTOM"]} onChange={(cycle) => setDraft({ ...draft, cycle })} />
      <Action label={busy ? "Saving…" : editingPlanId ? "Save plan" : "Create plan"} disabled={busy || draft.name.trim().length < 2 || !Number.isFinite(Number(draft.amount)) || Number(draft.days) < 1} onPress={create} />
      {editingPlanId ? <Action secondary label="Cancel edit" onPress={() => { setEditingPlanId(""); setDraft({ name: "", description: "", amount: "", days: "30", cycle: "MONTHLY" }); }} /> : null}
    </Card>
    <Card title={`Plans (${plans.length})`}>
      {plans.map((plan) => <RecordCard
        key={String(plan.id)}
        title={text(plan.name)}
        detail={text(plan.description, "No description")}
        meta={`${inr(plan.promotionalAmountMinor ?? plan.amountMinor)} · ${text(plan.durationDays)} days · ${text(plan.billingCycle)} · ${plan.active ? "Active" : "Inactive"}`}
        action={<View style={styles.actionGroup}>
          <Action secondary label="Edit" onPress={() => {
            setEditingPlanId(String(plan.id));
            setDraft({
              name: text(plan.name, ""),
              description: text(plan.description, ""),
              amount: (Number(plan.amountMinor ?? 0) / 100).toString(),
              days: text(plan.durationDays, "30"),
              cycle: text(plan.billingCycle, "MONTHLY"),
            });
          }} />
          <Action secondary label={plan.active ? "Deactivate" : "Activate"} disabled={busy} onPress={() => void act(
            () => requestMobileApi(props.token, `/api/gym/membership-plans/${String(plan.id)}`, { method: "PATCH", body: { active: !plan.active } }),
            plan.active ? "Membership plan deactivated." : "Membership plan activated.",
          )} />
        </View>}
      />)}
      {!plans.length ? <Text style={styles.muted}>No membership plans found.</Text> : null}
    </Card>
  </Page>;
}

function ClientSubscriptions(props: MobileModuleProps) {
  const { busy, act } = useAction(props);
  const [memberId, setMemberId] = useState("");
  const [members, setMembers] = useState<Row[]>([]);
  const [planId, setPlanId] = useState("");
  const [offline, setOffline] = useState(false);
  const [method, setMethod] = useState("UPI");
  const [reference, setReference] = useState("");
  const subscriptions = asRows(props.data?.subscriptions);
  const plans = asRows(props.data?.plans).filter((plan) => plan.active === true);
  useEffect(() => {
    let active = true;
    requestMobileApi<{ records?: Row[] }>(props.token, "/api/records/members")
      .then((result) => { if (active) setMembers((result.records ?? []).filter((row) => row.status === "ACTIVE")); })
      .catch((error: unknown) => { if (active) props.onError(error instanceof Error ? error.message : "Unable to load members."); });
    return () => { active = false; };
  }, [props.token, props.onError]);
  const selectedMemberId = memberId || String(members[0]?.id ?? "");
  const selectedPlanId = planId || String(plans[0]?.id ?? "");
  const assign = () => {
    const plan = plans.find((item) => item.id === selectedPlanId);
    if (!selectedMemberId || !plan) return props.onError("Choose a member and an active plan.");
    if (offline && !reference.trim()) return props.onError("Enter the offline transaction reference.");
    void act(() => requestMobileApi(props.token, "/api/gym/client-subscriptions", {
      method: "POST",
      body: {
        memberId: selectedMemberId, planId: selectedPlanId, autoRenew: false,
        ...(offline ? { offlinePayment: { amountMinor: Number(plan.promotionalAmountMinor ?? plan.amountMinor), paymentMethod: method, reference: reference.trim() } } : {}),
      },
    }), offline ? "Membership assigned and offline payment recorded." : "Membership assigned.");
    setMemberId("");
    setPlanId("");
    setReference("");
  };
  return <Page>
    <Heading title="Membership subscriptions" detail="Assign active plans to gym members." />
    <Card title="Assign a plan">
      {members.length
        ? <Choice
            label="Member"
            value={selectedMemberId}
            options={members.map((member) => String(member.id))}
            optionLabels={members.map((member) => `${text(member.name)}${member.email ? ` · ${text(member.email)}` : ""}`)}
            onChange={setMemberId}
          />
        : <Text style={styles.muted}>No active members available.</Text>}
      {plans.length
        ? <Choice
            label="Membership plan"
            value={selectedPlanId}
            options={plans.map((plan) => String(plan.id))}
            optionLabels={plans.map((plan) => `${text(plan.name)} · ${inr(plan.promotionalAmountMinor ?? plan.amountMinor)}`)}
            onChange={setPlanId}
          />
        : <Text style={styles.muted}>No active plans available. Create an active membership plan first.</Text>}
      <View style={styles.switchRow}><Text style={styles.label}>Record offline payment now</Text><Switch value={offline} onValueChange={setOffline} /></View>
      {offline ? <>
        <Choice label="Payment method" value={method} options={["UPI", "CASH", "CARD", "NET_BANKING", "WALLET", "BANK_TRANSFER"]} onChange={setMethod} />
        <Field label="Transaction reference" value={reference} onChange={setReference} />
      </> : null}
      <Action label={busy ? "Assigning…" : "Assign membership"} disabled={busy || !selectedMemberId || !selectedPlanId} onPress={assign} />
      {plans.map((plan) => <Text style={styles.hint} key={String(plan.id)}>{text(plan.name)} · {inr(plan.promotionalAmountMinor ?? plan.amountMinor)} · ID {text(plan.id)}</Text>)}
    </Card>
    <Card title={`Subscriptions (${subscriptions.length})`}>
      {subscriptions.map((subscription) => {
        const member = nested(subscription, "member");
        const plan = nested(subscription, "plan");
        const canReactivate = subscription.status === "CANCELLED" || subscription.status === "EXPIRED";
        return <RecordCard
          key={String(subscription.id)}
          title={text(member.name, "Member")}
          detail={text(plan.name, "Membership plan")}
          meta={`${text(subscription.status)} · ${text(subscription.startAt)} – ${text(subscription.endAt)}`}
          action={<View style={styles.actionGroup}>
            {canReactivate
              ? <Action secondary label="Reactivate" disabled={busy} onPress={() => void act(
                () => requestMobileApi(props.token, `/api/gym/client-subscriptions/${String(subscription.id)}`, { method: "POST", body: { action: "reactivate" } }),
                "Subscription reactivated.",
              )} />
              : <Action secondary label="Cancel subscription" disabled={busy || subscription.status === "CANCELLED"} onPress={() => Alert.alert(
                "Cancel subscription?",
                "This will immediately mark the member subscription as cancelled.",
                [
                  { text: "Keep subscription", style: "cancel" },
                  {
                    text: "Cancel subscription",
                    style: "destructive",
                    onPress: () => void act(
                      () => requestMobileApi(props.token, `/api/gym/client-subscriptions/${String(subscription.id)}`, { method: "POST", body: { action: "cancel" } }),
                      "Subscription cancelled.",
                    ),
                  },
                ],
              )} />}
          </View>}
        />;
      })}
      {!subscriptions.length ? <Text style={styles.muted}>No subscriptions found.</Text> : null}
    </Card>
  </Page>;
}

function GymPayments(props: MobileModuleProps) {
  const { busy, act } = useAction(props);
  const [draft, setDraft] = useState({ memberId: "", amount: "", method: "UPI", reference: "" });
  const [members, setMembers] = useState<Row[]>([]);
  const payments = asRows(props.data?.payments);
  useEffect(() => {
    let active = true;
    requestMobileApi<{ records?: Row[] }>(props.token, "/api/records/members")
      .then((result) => {
        if (active) setMembers((result.records ?? []).filter((member) => member.status === "ACTIVE"));
      })
      .catch((error: unknown) => {
        if (active) props.onError(error instanceof Error ? error.message : "Unable to load members.");
      });
    return () => { active = false; };
  }, [props.token, props.onError]);
  const recordPayment = () => {
    const amountMinor = Math.round(Number(draft.amount) * 100);
    if (!draft.memberId.trim() || amountMinor <= 0 || !draft.reference.trim()) return props.onError("Member ID, positive amount, and transaction reference are required.");
    void act(() => requestMobileApi(props.token, "/api/gym/payments", {
      method: "POST",
      body: { memberId: draft.memberId.trim(), amountMinor, paymentMethod: draft.method, reference: draft.reference.trim() },
    }), "Offline payment recorded and receipt created.");
    setDraft({ memberId: "", amount: "", method: "UPI", reference: "" });
  };
  return <Page>
    <Heading title="Payments & receipts" detail="View transactions and record offline payments." />
    <Card title="Record offline payment">
      {members.length ? (
        <Choice
          label="Member"
          value={draft.memberId || String(members[0].id)}
          options={members.map((member) => String(member.id))}
          optionLabels={members.map((member) => `${text(member.name)} · ${text(member.email)}`)}
          onChange={(memberId) => setDraft({ ...draft, memberId })}
        />
      ) : <Text style={styles.muted}>No active members available.</Text>}
      <Field label="Amount (INR)" value={draft.amount} onChange={(amount) => setDraft({ ...draft, amount })} keyboardType="numeric" />
      <Choice label="Payment method" value={draft.method} options={["UPI", "CASH", "CARD", "NET_BANKING", "WALLET", "BANK_TRANSFER"]} onChange={(method) => setDraft({ ...draft, method })} />
      <Field label="Transaction reference" value={draft.reference} onChange={(reference) => setDraft({ ...draft, reference })} />
      <Action label={busy ? "Recording…" : "Record payment"} disabled={busy || !members.length} onPress={recordPayment} />
    </Card>
    <Card title={`Transactions (${payments.length})`}>
      {payments.map((payment) => <RecordCard key={String(payment.id)} title={text(nested(payment, "member").name, "Member")} detail={`${inr(payment.amountMinor)} · ${text(payment.paymentMethod)} · ${text(payment.offlineReference ?? payment.gatewayOrderId, "No reference")}`} meta={`${text(payment.status)} · ${text(payment.confirmedAt ?? payment.createdAt)}`} />)}
      {!payments.length ? <Text style={styles.muted}>No payment transactions found.</Text> : null}
    </Card>
  </Page>;
}

function PlatformPlan(props: MobileModuleProps) {
  const subscription = asObject(props.data?.subscription);
  const plan = nested(subscription, "plan");
  const history = asRows(subscription.histories);
  const entitlements = asRows(plan.entitlements);
  return <Page>
    <Heading title="Gym platform plan" detail="Read-only billing plan, status, and history." />
    {!subscription.id ? <Card title="No plan assigned"><Text style={styles.muted}>Contact the platform administrator to assign a plan.</Text></Card> : <>
      <Card title={text(plan.name, "Platform subscription")}>
        <RecordCard title="Status" detail={text(subscription.status)} />
        <RecordCard title="Plan price" detail={`${inr(subscription.amountMinor)} ${text(subscription.currency, "INR")}`} />
        <RecordCard title="Billing cycle" detail={`${text(subscription.billingCycle ?? plan.billingCycle)} · ${text(plan.durationDays)} days`} />
        <RecordCard title="Current period ends" detail={text(subscription.currentPeriodEnd)} />
        <RecordCard title="Client limit" detail={text(plan.clientLimit, "No limit")} />
        <Text style={styles.label}>Included features</Text>
        {entitlements.length ? entitlements.map((item) => <Text style={styles.hint} key={String(item.featureCode)}>{text(nested(item, "feature").name, text(item.featureCode))}{item.limitValue ? ` · limit ${text(item.limitValue)}` : ""}</Text>) : <Text style={styles.muted}>No feature entitlements configured.</Text>}
      </Card>
      <Card title="Recent changes">
        {history.map((event) => <RecordCard key={String(event.id)} title={text(event.eventType)} detail={`${text(event.fromStatus, "—")} → ${text(event.toStatus)}`} meta={`${text(event.createdAt)} · ${text(event.reason, "No details")}`} />)}
        {!history.length ? <Text style={styles.muted}>No recent subscription changes.</Text> : null}
      </Card>
    </>}
  </Page>;
}

type RevenueData = {
  month?: string;
  comparisonMonth?: string;
  summary?: Record<string, unknown>;
  monthly?: Row[];
  paymentMethods?: Row[];
  transactions?: Row[];
};

function MonthlyRevenue(props: MobileModuleProps) {
  const initialMonth = new Date().toISOString().slice(0, 7);
  const [month, setMonth] = useState(initialMonth);
  const [report, setReport] = useState<RevenueData | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (selected: string) => {
    setBusy(true);
    try {
      setReport(await requestMobileApi<RevenueData>(props.token, `/api/gym/revenue?month=${encodeURIComponent(selected)}`));
    } catch (error) {
      props.onError(error instanceof Error ? error.message : "Unable to load monthly revenue.");
    } finally { setBusy(false); }
  }, [props.token, props.onError]);
  useEffect(() => { void load(month); }, [load, month]);
  const summary = report?.summary ?? {};
  const transactions = report?.transactions ?? [];
  return <Page>
    <Heading title="Monthly revenue" detail={busy ? "Loading report…" : "Monthly revenue and transaction details."} />
    <Card title="Report month">
      <Field label="Month (YYYY-MM)" value={month} onChange={setMonth} placeholder={initialMonth} />
      <Action secondary label="Refresh report" onPress={() => void load(month)} disabled={busy} />
    </Card>
    <Card title={`${text(report?.month, month)} summary`}>
      {[
        ["Total revenue", summary.totalMinor], ["Member fee revenue", summary.memberFeeMinor],
        ["Membership revenue", summary.subscriptionMinor], ["Refunds", summary.refundsMinor],
        ["Growth", typeof summary.growthPercent === "number" ? `${summary.growthPercent}% vs ${text(report?.comparisonMonth)}` : undefined],
      ].map(([label, amount]) => <RecordCard key={String(label)} title={String(label)} detail={typeof amount === "number" ? inr(amount) : text(amount)} />)}
    </Card>
    <Card title="Revenue by payment method">
      {(report?.paymentMethods ?? []).map((item) => <RecordCard key={String(item.method)} title={text(item.method)} detail={inr(item.amountMinor)} />)}
      {!report?.paymentMethods?.length ? <Text style={styles.muted}>No payment-method data for this month.</Text> : null}
    </Card>
    <Card title={`Transactions (${transactions.length})`}>
      {transactions.map((item) => <RecordCard key={String(item.id)} title={`${text(item.memberName)} · ${inr(item.amountMinor)}`} detail={`${text(item.source)} · ${text(item.description)}`} meta={`${text(item.date)} · ${text(item.status)} · ${text(item.paymentMethod, "No method")} · ${text(item.reference, "No reference")}`} />)}
      {!transactions.length ? <Text style={styles.muted}>No revenue transactions for this month.</Text> : null}
    </Card>
  </Page>;
}

function Expenditure(props: MobileModuleProps) {
  const { busy, act } = useAction(props);
  const emptyExpense = { title: "", categoryId: "", subcategoryId: "", vendorId: "", amount: "", discount: "0", date: today(), paid: "0", dueDate: "", description: "", taxApplicable: false, taxType: "CGST_SGST", taxRatePercent: "0", paymentMethod: "CASH", classification: "OPERATING", nature: "VARIABLE", recurring: false };
  const [draft, setDraft] = useState(emptyExpense);
  const [payment, setPayment] = useState<{ expenseId: string; amount: string } | null>(null);
  const [vendorDraft, setVendorDraft] = useState({ name: "", contactPerson: "", mobile: "", email: "" });
  const [categoryDraft, setCategoryDraft] = useState({ name: "", subcategory: "" });
  const [recurringDraft, setRecurringDraft] = useState({ title: "", categoryId: "", amount: "", frequency: "MONTHLY" });
  const [budgetDraft, setBudgetDraft] = useState({ name: "", allocatedAmount: "", startDate: today().slice(0, 8) + "01", endDate: today(), periodType: "MONTHLY" });
  const categories = asRows(props.data?.categories);
  const expenses = asRows(props.data?.expenses);
  const vendors = asRows(props.data?.vendors);
  const recurring = asRows(props.data?.recurring);
  const budgets = asRows(props.data?.budgets);
  const dashboard = asObject(props.data?.dashboard);
  const selectedCategory = categories.find((category) => category.id === draft.categoryId);
  const subcategories = asRows(selectedCategory?.subcategories);
  const create = () => {
    if (!draft.categoryId) return props.onError("Choose a category before creating an expense.");
    void act(() => requestMobileApi(props.token, "/api/gym/expenditures", {
      method: "POST",
      body: {
        action: "create-expense", title: draft.title.trim(), categoryId: draft.categoryId,
        subcategoryId: draft.subcategoryId || null, vendorId: draft.vendorId || null,
        expenseDate: draft.date, dueDate: draft.dueDate || null,
        baseAmount: Number(draft.amount), discountAmount: Number(draft.discount || 0),
        paidAmount: Number(draft.paid || 0), description: draft.description || null,
        taxApplicable: draft.taxApplicable, taxType: draft.taxApplicable ? draft.taxType : "NONE",
        taxRatePercent: draft.taxApplicable ? Number(draft.taxRatePercent || 0) : 0,
        classification: draft.classification, nature: draft.nature, recurring: draft.recurring,
        paymentMethod: Number(draft.paid) > 0 ? draft.paymentMethod : null,
      },
    }), "Expenditure record saved.");
    setDraft(emptyExpense);
  };
  const recordPayment = () => {
    if (!payment || Number(payment.amount) <= 0) return props.onError("Enter a positive payment amount.");
    void act(() => requestMobileApi(props.token, "/api/gym/expenditures", {
      method: "POST",
      body: { action: "record-payment", expenseId: payment.expenseId, amount: Number(payment.amount), paymentDate: today(), paymentMethod: "CASH" },
    }), "Expense payment recorded.");
    setPayment(null);
  };
  const addVendor = () => {
    if (vendorDraft.name.trim().length < 2) return props.onError("Vendor name must be at least 2 characters.");
    void act(() => requestMobileApi(props.token, "/api/gym/expenditures", {
      method: "POST",
      body: {
        action: "create-vendor",
        name: vendorDraft.name.trim(),
        contactPerson: vendorDraft.contactPerson.trim() || undefined,
        mobile: vendorDraft.mobile.trim() || undefined,
        email: vendorDraft.email.trim() || undefined,
      },
    }), "Vendor created.");
    setVendorDraft({ name: "", contactPerson: "", mobile: "", email: "" });
  };
  const addCategory = () => {
    if (categoryDraft.name.trim().length < 2) return props.onError("Category name must be at least 2 characters.");
    void act(() => requestMobileApi(props.token, "/api/gym/expenditures", {
      method: "POST",
      body: {
        action: "create-category",
        name: categoryDraft.name.trim(),
        ...(categoryDraft.subcategory.trim() ? { subcategory: categoryDraft.subcategory.trim() } : {}),
      },
    }), "Expense category created.");
    setCategoryDraft({ name: "", subcategory: "" });
  };
  const addRecurring = () => {
    if (!recurringDraft.categoryId) return props.onError("Choose a category for this recurring expense.");
    void act(() => requestMobileApi(props.token, "/api/gym/expenditures", {
      method: "POST",
      body: {
        action: "create-recurring",
        title: recurringDraft.title.trim(),
        categoryId: recurringDraft.categoryId,
        expectedAmount: Number(recurringDraft.amount),
        fixedAmount: true,
        startDate: today(),
        frequency: recurringDraft.frequency,
        nextDueDate: today(),
        reminderDays: 3,
        autoGenerate: true,
      },
    }), "Recurring expense created.");
    setRecurringDraft({ title: "", categoryId: "", amount: "", frequency: "MONTHLY" });
  };
  const addBudget = () => {
    if (budgetDraft.name.trim().length < 2 || Number(budgetDraft.allocatedAmount) <= 0) {
      return props.onError("Enter a budget name and positive amount.");
    }
    void act(() => requestMobileApi(props.token, "/api/gym/expenditures", {
      method: "POST",
      body: {
        name: budgetDraft.name.trim(),
        periodType: budgetDraft.periodType,
        startDate: budgetDraft.startDate,
        endDate: budgetDraft.endDate,
        allocatedAmount: Number(budgetDraft.allocatedAmount),
      },
    }), "Expense budget created.");
    setBudgetDraft({ name: "", allocatedAmount: "", startDate: today().slice(0, 8) + "01", endDate: today(), periodType: "MONTHLY" });
  };
  return <Page>
    <Heading title="Expenditure management" detail="Review expenses and create or update records." />
    <Card title="Financial summary">
      {[
        ["Total expenses", dashboard.totalExpensesMinor], ["Paid expenses", dashboard.paidExpensesMinor],
        ["Outstanding", dashboard.outstandingMinor], ["Overdue", dashboard.overdueMinor],
        ["Upcoming", dashboard.upcomingMinor], ["Net operating profit", dashboard.netOperatingProfitMinor],
      ].map(([label, amount]) => <RecordCard key={String(label)} title={String(label)} detail={inr(amount)} />)}
    </Card>
    <Card title="Create expense">
      <Field label="Title" value={draft.title} onChange={(title) => setDraft({ ...draft, title })} />
      <Choice
        label="Category"
        value={draft.categoryId || String(categories[0]?.id ?? "")}
        options={["", ...categories.map((category) => String(category.id))]}
        optionLabels={["Choose category", ...categories.map((category) => text(category.name))]}
        onChange={(categoryId) => setDraft({ ...draft, categoryId, subcategoryId: "" })}
      />
      {subcategories.length ? (
        <Choice label="Subcategory (optional)" value={draft.subcategoryId} options={["", ...subcategories.map((item) => String(item.id))]} optionLabels={["None", ...subcategories.map((item) => text(item.name))]} onChange={(subcategoryId) => setDraft({ ...draft, subcategoryId })} />
      ) : null}
      <Choice label="Vendor (optional)" value={draft.vendorId} options={["", ...vendors.map((vendor) => String(vendor.id))]} optionLabels={["None", ...vendors.map((vendor) => text(vendor.name))]} onChange={(vendorId) => setDraft({ ...draft, vendorId })} />
      <Field label="Date (YYYY-MM-DD)" value={draft.date} onChange={(date) => setDraft({ ...draft, date })} />
      <Field label="Due date (optional, YYYY-MM-DD)" value={draft.dueDate} onChange={(dueDate) => setDraft({ ...draft, dueDate })} />
      <Field label="Amount (INR)" value={draft.amount} onChange={(amount) => setDraft({ ...draft, amount })} keyboardType="numeric" />
      <Field label="Discount (INR)" value={draft.discount} onChange={(discount) => setDraft({ ...draft, discount })} keyboardType="numeric" />
      <View style={styles.switchRow}><Text style={styles.label}>Tax applicable</Text><Switch value={draft.taxApplicable} onValueChange={(taxApplicable) => setDraft({ ...draft, taxApplicable })} /></View>
      {draft.taxApplicable ? <>
        <Choice label="Tax type" value={draft.taxType} options={["CGST_SGST", "IGST"]} onChange={(taxType) => setDraft({ ...draft, taxType })} />
        <Field label="Tax rate (%)" value={draft.taxRatePercent} onChange={(taxRatePercent) => setDraft({ ...draft, taxRatePercent })} keyboardType="numeric" />
      </> : null}
      <Choice label="Classification" value={draft.classification} options={["OPERATING", "CAPITAL", "OTHER_CASH_OUTFLOW"]} onChange={(classification) => setDraft({ ...draft, classification })} />
      <Choice label="Nature" value={draft.nature} options={["FIXED", "VARIABLE"]} onChange={(nature) => setDraft({ ...draft, nature })} />
      <Field label="Description (optional)" value={draft.description} onChange={(description) => setDraft({ ...draft, description })} multiline />
      <Field label="Paid now (INR)" value={draft.paid} onChange={(paid) => setDraft({ ...draft, paid })} keyboardType="numeric" />
      {Number(draft.paid) > 0 ? <Choice label="Payment method" value={draft.paymentMethod} options={["CASH", "UPI", "BANK_TRANSFER", "NEFT", "RTGS", "IMPS", "DEBIT_CARD", "CREDIT_CARD", "CHEQUE", "OTHER"]} onChange={(paymentMethod) => setDraft({ ...draft, paymentMethod })} /> : null}
      <View style={styles.switchRow}><Text style={styles.label}>Mark as recurring</Text><Switch value={draft.recurring} onValueChange={(recurring) => setDraft({ ...draft, recurring })} /></View>
      <Action label={busy ? "Saving…" : "Create expense"} disabled={busy || draft.title.trim().length < 2 || !draft.amount || !draft.categoryId} onPress={create} />
    </Card>
    <Card title="Vendors and categories">
      <Field label="Vendor name" value={vendorDraft.name} onChange={(name) => setVendorDraft({ ...vendorDraft, name })} />
      <Field label="Contact person (optional)" value={vendorDraft.contactPerson} onChange={(contactPerson) => setVendorDraft({ ...vendorDraft, contactPerson })} />
      <Field label="Mobile (optional)" value={vendorDraft.mobile} onChange={(mobile) => setVendorDraft({ ...vendorDraft, mobile })} keyboardType="phone-pad" />
      <Field label="Email (optional)" value={vendorDraft.email} onChange={(email) => setVendorDraft({ ...vendorDraft, email })} keyboardType="email-address" />
      <Action label="Add vendor" disabled={busy || vendorDraft.name.trim().length < 2} onPress={addVendor} />
      {vendors.map((vendor) => <RecordCard key={String(vendor.id)} title={text(vendor.name)} detail={`${text(vendor.contactPerson, "No contact")} · ${text(vendor.mobile, "No phone")}`} />)}
      <Field label="New category" value={categoryDraft.name} onChange={(name) => setCategoryDraft({ ...categoryDraft, name })} />
      <Field label="Optional subcategory" value={categoryDraft.subcategory} onChange={(subcategory) => setCategoryDraft({ ...categoryDraft, subcategory })} />
      <Action label="Add category" disabled={busy || categoryDraft.name.trim().length < 2} onPress={addCategory} />
    </Card>
    <Card title="Recurring expense">
      <Field label="Expense title" value={recurringDraft.title} onChange={(title) => setRecurringDraft({ ...recurringDraft, title })} />
      <Choice label="Category" value={recurringDraft.categoryId} options={categories.map((category) => String(category.id))} optionLabels={categories.map((category) => text(category.name))} onChange={(categoryId) => setRecurringDraft({ ...recurringDraft, categoryId })} />
      <Field label="Expected amount (INR)" value={recurringDraft.amount} onChange={(amount) => setRecurringDraft({ ...recurringDraft, amount })} keyboardType="numeric" />
      <Choice label="Frequency" value={recurringDraft.frequency} options={["WEEKLY", "MONTHLY", "QUARTERLY", "HALF_YEARLY", "ANNUALLY"]} onChange={(frequency) => setRecurringDraft({ ...recurringDraft, frequency })} />
      <Action label="Create recurring expense" disabled={busy || recurringDraft.title.trim().length < 2 || !recurringDraft.amount || !categories.length} onPress={addRecurring} />
      {recurring.map((item) => <RecordCard key={String(item.id)} title={text(item.title)} detail={`${inr(item.expectedAmountMinor)} · ${text(item.frequency)} · Next ${text(item.nextDueDate).slice(0, 10)}`} meta={item.active ? "Active" : "Inactive"} />)}
    </Card>
    <Card title="Expense budgets">
      <Field label="Budget name" value={budgetDraft.name} onChange={(name) => setBudgetDraft({ ...budgetDraft, name })} />
      <Field label="Allocated amount (INR)" value={budgetDraft.allocatedAmount} onChange={(allocatedAmount) => setBudgetDraft({ ...budgetDraft, allocatedAmount })} keyboardType="numeric" />
      <Choice label="Period" value={budgetDraft.periodType} options={["MONTHLY", "ANNUAL", "CATEGORY", "BRANCH", "CUSTOM"]} onChange={(periodType) => setBudgetDraft({ ...budgetDraft, periodType })} />
      <Field label="Start date" value={budgetDraft.startDate} onChange={(startDate) => setBudgetDraft({ ...budgetDraft, startDate })} />
      <Field label="End date" value={budgetDraft.endDate} onChange={(endDate) => setBudgetDraft({ ...budgetDraft, endDate })} />
      <Action label="Create budget" disabled={busy || budgetDraft.name.trim().length < 2 || !budgetDraft.allocatedAmount} onPress={addBudget} />
      {budgets.map((budget) => <RecordCard key={String(budget.id)} title={text(budget.name)} detail={`${inr(budget.allocatedMinor)} · ${text(budget.periodType)} · ${text(budget.startDate).slice(0, 10)} – ${text(budget.endDate).slice(0, 10)}`} />)}
    </Card>
    {payment ? <Card title="Record expense payment">
      <Field label="Payment amount (INR)" value={payment.amount} onChange={(amount) => setPayment({ ...payment, amount })} keyboardType="numeric" />
      <Action label="Save payment" disabled={busy} onPress={recordPayment} />
      <Action secondary label="Cancel" onPress={() => setPayment(null)} />
    </Card> : null}
    <Card title={`Expenses (${expenses.length})`}>
      {expenses.map((expense) => <RecordCard
        key={String(expense.id)}
        title={`${text(expense.title)} · ${inr(expense.totalAmountMinor)}`}
        detail={`${text(nested(expense, "category").name)} · ${text(nested(expense, "vendor").name, "No vendor")} · ${text(expense.expenseDate).slice(0, 10)}`}
        meta={`${text(expense.paymentStatus)} · paid ${inr(expense.paidAmountMinor)} · outstanding ${inr(expense.outstandingMinor)}`}
        action={<View style={styles.actionGroup}>
          {Number(expense.outstandingMinor) > 0 && expense.recordStatus === "ACTIVE"
            ? <Action secondary label="Record payment" onPress={() => setPayment({ expenseId: String(expense.id), amount: "" })} />
            : null}
          {expense.recordStatus === "ACTIVE" ? <Action secondary label="Cancel expense" disabled={busy} onPress={() => void act(
            () => requestMobileApi(props.token, "/api/gym/expenditures", { method: "POST", body: { action: "cancel-expense", expenseId: expense.id, reason: "Cancelled from mobile admin." } }),
            "Expense cancelled.",
          )} /> : null}
        </View>}
      />)}
      {!expenses.length ? <Text style={styles.muted}>No expenses found.</Text> : null}
    </Card>
  </Page>;
}

type AttendanceSettings = {
  staticQrEnabled: boolean;
  gpsValidationEnabled: boolean;
  gymLatitude: number | null;
  gymLongitude: number | null;
  allowedRadiusMeters: number;
  checkoutEnabled: boolean;
  restrictExpiredMemberships: boolean;
  restrictSuspendedMemberships: boolean;
  restrictFrozenMemberships: boolean;
  allowMultipleVisits: boolean;
  manualAttendanceEnabled: boolean;
  attendanceNotificationsEnabled: boolean;
};

function AttendanceQr(props: MobileModuleProps) {
  const { busy, act } = useAction(props);
  const [settings, setSettings] = useState<AttendanceSettings | null>(null);
  const [codes, setCodes] = useState<Row[]>([]);
  const load = useCallback(async () => {
    try {
      const result = await requestMobileApi<{ settings: AttendanceSettings; qrCodes: Row[] }>(props.token, "/api/attendance/qr");
      setSettings(result.settings);
      setCodes(result.qrCodes ?? []);
    } catch (error) { props.onError(error instanceof Error ? error.message : "Unable to load attendance QR settings."); }
  }, [props.token, props.onError]);
  useEffect(() => { void load(); }, [load, props.data]);
  const current = codes.find((code) => !code.revokedAt);
  const save = () => settings && void act(
    () => requestMobileApi(props.token, "/api/attendance/settings", { method: "PUT", body: settings }),
    "Attendance settings saved.",
  );
  const toggleQr = () => current && void act(
    () => requestMobileApi(props.token, "/api/attendance/qr/status", { method: "PATCH", body: { qrCodeId: current.id, isActive: !current.isActive } }),
    current.isActive ? "QR code disabled." : "QR code enabled.",
  );
  const generate = (regenerate: boolean) => void act(
    () => requestMobileApi(props.token, regenerate ? "/api/attendance/qr/regenerate" : "/api/attendance/qr", { method: "POST" }),
    regenerate ? "A new QR code was created; previous codes are invalid." : "QR code created.",
  );
  const boolOptions: [keyof AttendanceSettings, string][] = [
    ["staticQrEnabled", "Enable QR check-in for members and trainers"], ["checkoutEnabled", "Allow check-out"],
    ["allowMultipleVisits", "Allow multiple daily visits"], ["manualAttendanceEnabled", "Enable manual check-in for members, trainers, and staff"],
    ["restrictExpiredMemberships", "Restrict expired memberships"], ["restrictSuspendedMemberships", "Restrict suspended memberships"],
    ["restrictFrozenMemberships", "Restrict frozen memberships"], ["gpsValidationEnabled", "Require GPS validation"],
    ["attendanceNotificationsEnabled", "Enable attendance notifications"],
  ];
  return <Page>
    <Heading title="Attendance QR" detail="Manage QR status and attendance policy." />
    <Card title="QR code">
      <RecordCard title={current ? (current.isActive ? "Active QR code" : "QR code disabled") : "No QR code"} detail={current ? `Created ${text(current.createdAt)} · last used ${text(current.lastUsedAt, "Never")}` : "Generate a static QR for gym check-in."} />
      {typeof current?.token === "string" && current.isActive ? (
        <View style={styles.qrCode}>
          <QRCode value={current.token} size={220} />
          <Text style={styles.hint}>Display this code at your gym entrance for member or trainer check-in.</Text>
        </View>
      ) : null}
      {!current ? <Action label="Generate QR code" disabled={busy || !settings?.staticQrEnabled} onPress={() => generate(false)} /> : <>
        <Action secondary label={current.isActive ? "Disable QR code" : "Enable QR code"} disabled={busy} onPress={toggleQr} />
        <Action label="Regenerate QR code" disabled={busy || !settings?.staticQrEnabled} onPress={() => generate(true)} />
      </>}
    </Card>
    {settings ? <Card title="Attendance settings">
      <Text style={styles.hint}>QR and manual check-in can both be enabled for members and trainers.</Text>
      {boolOptions.map(([key, label]) => <View style={styles.switchRow} key={key}>
        <Text style={styles.label}>{label}</Text>
        <Switch value={Boolean(settings[key])} onValueChange={(value) => setSettings({ ...settings, [key]: value })} />
      </View>)}
      <Field label="Gym latitude" value={settings.gymLatitude === null ? "" : String(settings.gymLatitude)} onChange={(value) => setSettings({ ...settings, gymLatitude: value ? Number(value) : null })} keyboardType="numeric" />
      <Field label="Gym longitude" value={settings.gymLongitude === null ? "" : String(settings.gymLongitude)} onChange={(value) => setSettings({ ...settings, gymLongitude: value ? Number(value) : null })} keyboardType="numeric" />
      <Field label="Allowed radius (metres)" value={String(settings.allowedRadiusMeters)} onChange={(value) => setSettings({ ...settings, allowedRadiusMeters: Number(value) })} keyboardType="numeric" />
      <Action label={busy ? "Saving…" : "Save attendance settings"} disabled={busy} onPress={save} />
    </Card> : <Text style={styles.muted}>Loading attendance settings…</Text>}
  </Page>;
}

type GymInfo = { id?: string; code?: string; name?: string; timezone?: string; logoUrl?: string | null };

function GymSettings(props: MobileModuleProps) {
  const { busy, act } = useAction(props);
  const initial = asObject(props.data?.gym) as GymInfo;
  const [name, setName] = useState(initial.name ?? "");
  const [timezone, setTimezone] = useState(initial.timezone ?? "Asia/Kolkata");
  const [logoUrl, setLogoUrl] = useState(initial.logoUrl ?? null);
  const [logoBusy, setLogoBusy] = useState(false);
  useEffect(() => {
    let active = true;
    requestMobileApi<{ gym?: GymInfo }>(props.token, "/api/gym")
      .then((result) => {
        if (active && result.gym) {
          setName(result.gym.name ?? "");
          setTimezone(result.gym.timezone ?? "Asia/Kolkata");
          setLogoUrl(result.gym.logoUrl ?? null);
        }
      })
      .catch((error: unknown) => { if (active) props.onError(error instanceof Error ? error.message : "Unable to load gym settings."); });
    return () => { active = false; };
  }, [props.token, props.onError]);
  async function uploadLogo() {
    setLogoBusy(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        props.onError("Allow photo library access to choose a gym logo.");
        return;
      }
      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.85,
      });
      if (selection.canceled || !selection.assets[0]) return;
      const asset = selection.assets[0];
      const image = await fetch(asset.uri);
      if (!image.ok) throw new Error("Could not read the selected gym logo.");
      const form = new FormData();
      form.append("logo", await image.blob(), asset.fileName ?? "gym-logo.jpg");
      const response = await fetch(apiUrl("/api/branding"), {
        method: "PUT",
        headers: { Authorization: `Bearer ${props.token}` },
        body: form,
      });
      const result = await response.json() as { error?: string; logoUrl?: string; warning?: string };
      if (!response.ok) throw new Error(result.error ?? "Unable to upload the gym logo.");
      if (typeof result.logoUrl !== "string") throw new Error("The API did not return the uploaded logo.");
      setLogoUrl(result.logoUrl);
      props.onNotice(result.warning ?? "Gym logo updated.");
      await props.onReload();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : "Unable to upload the gym logo.");
    } finally {
      setLogoBusy(false);
    }
  }

  async function removeLogo() {
    setLogoBusy(true);
    try {
      const response = await requestMobileApi<{ warning?: string }>(props.token, "/api/branding", {
        method: "DELETE",
        body: {},
      });
      setLogoUrl(null);
      props.onNotice(response.warning ?? "Gym logo removed.");
      await props.onReload();
    } catch (error) {
      props.onError(error instanceof Error ? error.message : "Unable to remove the gym logo.");
    } finally {
      setLogoBusy(false);
    }
  }
  return <Page>
    <Heading title="Gym settings" detail="Update your gym name and timezone." />
    <Card title="Gym profile">
      <RecordCard title="Gym ID" detail={text(initial.code, text(initial.id))} />
      <Field label="Gym name" value={name} onChange={setName} />
      <Field label="Timezone (IANA)" value={timezone} onChange={setTimezone} placeholder="Asia/Kolkata" />
      <Action label={busy ? "Saving…" : "Save gym settings"} disabled={busy || name.trim().length < 2 || !timezone.trim()} onPress={() => void act(
        () => requestMobileApi(props.token, "/api/gym", { method: "PATCH", body: { name: name.trim(), timezone: timezone.trim() } }),
        "Gym settings updated.",
      )} />
    </Card>
    <Card title="Branding">
      {logoUrl ? (
        <Image
          accessibilityLabel="Gym logo"
          source={{ uri: apiUrl(logoUrl), headers: { Authorization: `Bearer ${props.token}` } }}
          style={styles.logoPreview}
        />
      ) : <Text style={styles.muted}>No gym logo has been uploaded.</Text>}
      <Action label={logoBusy ? "Uploading…" : logoUrl ? "Change logo" : "Choose logo"} disabled={logoBusy} onPress={() => void uploadLogo()} />
      {logoUrl ? <Action secondary label="Remove logo" disabled={logoBusy} onPress={() => void removeLogo()} /> : null}
      <Text style={styles.hint}>PNG, JPEG, or WebP up to 2 MB.</Text>
    </Card>
  </Page>;
}

function AdminProfile(props: MobileModuleProps) {
  const { busy, act } = useAction(props);
  const [profile, setProfile] = useState<Row>({});
  const [password, setPassword] = useState({ currentPassword: "", newPassword: "" });
  const person = nested(profile, "profile");
  const fields = useMemo(() => [
    ["firstName", "First name"], ["lastName", "Last name"], ["dateOfBirth", "Date of birth"],
    ["gender", "Gender"], ["bloodGroup", "Blood group"], ["occupation", "Occupation"],
    ["preferredLanguage", "Preferred language"], ["addressLine1", "Address line 1"],
    ["addressLine2", "Address line 2"], ["city", "City"], ["state", "State"],
    ["pinCode", "PIN code"], ["country", "Country"],
  ], []);
  const load = useCallback(async () => {
    try { setProfile(await requestMobileApi<Row>(props.token, "/api/admin-profile")); }
    catch (error) { props.onError(error instanceof Error ? error.message : "Unable to load your profile."); }
  }, [props.token, props.onError]);
  useEffect(() => { void load(); }, [load, props.data]);
  const change = (key: string, value: string) => setProfile((current) => ({ ...current, profile: { ...nested(current, "profile"), [key]: value || null } }));
  const saveProfile = () => {
    const body: Row = Object.fromEntries(fields.map(([key]) => [key, person[key] ?? null]));
    body.mobileNumber = profile.mobileNumber ?? "";
    void act(() => requestMobileApi(props.token, "/api/admin-profile", { method: "PATCH", body }), "Profile changes saved.");
  };
  const changePassword = () => {
    if (password.newPassword.length < 12) return props.onError("New password must be at least 12 characters.");
    void (async () => {
      try {
        await requestMobileApi(props.token, "/api/account", { method: "PATCH", body: password });
        props.onNotice("Password updated. Sign in again with your new password.");
        setPassword({ currentPassword: "", newPassword: "" });
        await props.onLogout?.();
      } catch (error) {
        props.onError(error instanceof Error ? error.message : "Unable to update your password.");
      }
    })();
  };
  return <Page>
    <Heading title="My profile" detail="Edit administrator profile and account password." />
    <Card title="Personal and address information">
      <RecordCard title="Email" detail={text(profile.email)} />
      <RecordCard title="Gym ID" detail={text(person.memberId)} />
      {fields.map(([key, label]) => <Field key={key} label={label} value={text(person[key], "")} onChange={(value) => change(key, value)} />)}
      <Field label="Mobile number" value={text(profile.mobileNumber, "")} onChange={(mobileNumber) => setProfile({ ...profile, mobileNumber })} keyboardType="phone-pad" />
      <Action label={busy ? "Saving…" : "Save profile"} disabled={busy} onPress={saveProfile} />
    </Card>
    <Card title="Change password">
      <Field label="Current password" value={password.currentPassword} onChange={(currentPassword) => setPassword({ ...password, currentPassword })} secureTextEntry />
      <Field label="New password (minimum 12 characters)" value={password.newPassword} onChange={(newPassword) => setPassword({ ...password, newPassword })} secureTextEntry />
      <Action label="Update password" disabled={busy || !password.currentPassword || password.newPassword.length < 12} onPress={changePassword} />
    </Card>
  </Page>;
}

export function GymAdminMobileModule(props: MobileModuleProps): React.ReactElement | null {
  const section: Section = props.section;
  switch (section) {
    case "shift-management":
      return <TrainerAssignmentModule {...props} />;
    case "member-shift-management":
      return <MemberShiftModule {...props} />;
    case "membership-plans":
      return <MembershipPlans {...props} />;
    case "client-subscriptions":
      return <ClientSubscriptions {...props} />;
    case "gym-payments":
      return <GymPayments {...props} />;
    case "gym-platform-plan":
      return <PlatformPlan {...props} />;
    case "monthly-revenue":
      return <MonthlyRevenue {...props} />;
    case "expenditure-management":
      return <Expenditure {...props} />;
    case "attendance-qr":
      return <AttendanceQr {...props} />;
    case "gym-settings":
      return <GymSettings {...props} />;
    case "admin-profile":
      return <AdminProfile {...props} />;
    default:
      return null;
  }
}

export default GymAdminMobileModule;

const styles = StyleSheet.create({
  page: { paddingBottom: 28, gap: 14 },
  heading: { gap: 5, marginBottom: 2 },
  title: { color: "#172033", fontSize: 23, fontWeight: "800" },
  muted: { color: "#687386", fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: "#ffffff", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#e5e9f0", gap: 12 },
  cardTitle: { color: "#202a3b", fontSize: 17, fontWeight: "700" },
  field: { gap: 6 },
  label: { color: "#354154", fontSize: 13, fontWeight: "600", flexShrink: 1 },
  input: { minHeight: 46, borderColor: "#d8dee8", borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: "#172033", backgroundColor: "#fff", fontSize: 15 },
  multiline: { minHeight: 82, textAlignVertical: "top" },
  choiceRow: { flexDirection: "row", alignItems: "center", borderColor: "#d8dee8", borderWidth: 1, borderRadius: 10, minHeight: 44 },
  choiceButton: { width: 48, minHeight: 42, alignItems: "center", justifyContent: "center" },
  choiceValue: { color: "#172033", fontSize: 14, fontWeight: "600", textAlign: "center", flex: 1, textTransform: "capitalize" },
  action: { backgroundColor: "#2457d6", borderRadius: 10, minHeight: 44, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", alignSelf: "stretch" },
  secondaryAction: { backgroundColor: "#edf2ff", borderWidth: 1, borderColor: "#cfdcff" },
  buttonText: { color: "#ffffff", fontWeight: "700", fontSize: 14 },
  secondaryText: { color: "#2448a8" },
  disabled: { opacity: 0.5 },
  record: { paddingVertical: 10, borderTopColor: "#edf0f5", borderTopWidth: 1, gap: 4 },
  recordTitle: { color: "#202a3b", fontSize: 15, fontWeight: "700" },
  recordDetail: { color: "#4f5c70", fontSize: 14, lineHeight: 19 },
  recordMeta: { color: "#7a8595", fontSize: 12, lineHeight: 17 },
  hint: { color: "#6d788a", fontSize: 12, lineHeight: 17 },
  switchRow: { minHeight: 46, alignItems: "center", flexDirection: "row", justifyContent: "space-between", gap: 12 },
  actionGroup: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  inline: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 8 },
  flex: { flex: 1 },
  link: { color: "#b42318", fontWeight: "600", padding: 8 },
  qrCode: { alignItems: "center", backgroundColor: "#fff", borderRadius: 14, gap: 12, padding: 16 },
  logoPreview: { alignSelf: "flex-start", borderRadius: 10, height: 96, width: 160, resizeMode: "contain" },
});
