"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Principal } from "@clieto-fit/shared/auth-types";
import { readApiJson } from "@/lib/api-response";
import { apiUrl } from "@/lib/api-url";

type Gym = { id: string; name: string; logoUrl: string | null; timezone: string };
type Attendance = {
  id: string;
  localDate: string;
  checkedAt: string;
  checkedInAt?: string;
  checkedOutAt: string | null;
  durationMinutes?: number | null;
};
type CurrentStatus = {
  today: string;
  todayAttendance: Attendance | null;
  openAttendance: Attendance | null;
  todayRecords: Attendance[];
  checkoutEnabled: boolean;
};
type Membership = { status: string; endAt: string | null; plan: { name: string } };
type MemberSubscriptions = { subscriptions: Membership[] };
const SCAN_TOKEN_STORAGE_KEY = "clieto-fit:attendance-scan-token";

async function requestJson<T>(
  path: string,
  method = "GET",
  body?: unknown,
  idempotencyKey?: string,
): Promise<T> {
  const headers = new Headers();
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);
  const response = await fetch(apiUrl(path), {
    method,
    cache: "no-store",
    credentials: "include",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await readApiJson<T & { error?: string }>(response);
  if (!response.ok) throw new Error(result.error ?? "The request could not be completed.");
  return result;
}

function formatTime(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(value));
}

function locationFailure(error: { code: number }): string {
  if (error.code === 1) return "Location permission was denied. Enable location access or ask reception for help.";
  if (error.code === 3) return "Location request timed out. Try again or ask reception for help.";
  return "Your location is unavailable. Check that location services are enabled or ask reception for help.";
}

export default function AttendanceScan({ initialToken }: { initialToken?: string }) {
  const router = useRouter();
  const [token, setToken] = useState(initialToken ?? "");
  const [gym, setGym] = useState<Gym | null>(null);
  const [account, setAccount] = useState<Principal | null>(null);
  const [status, setStatus] = useState<CurrentStatus | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [completedAction, setCompletedAction] = useState<"check-in" | "check-out" | null>(null);
  const [completedAttendance, setCompletedAttendance] = useState<Attendance | null>(null);

  const loadStatus = useCallback(async (currentAccount: Principal): Promise<CurrentStatus> => {
    if (currentAccount.role === "TRAINER") {
      const response = await requestJson<{
        today: string;
        todayAttendance: Omit<Attendance, "checkedAt"> & { checkedInAt: string } | null;
        openAttendance: Omit<Attendance, "checkedAt"> & { checkedInAt: string } | null;
      }>("/api/trainer/attendance");
      const normalize = (attendance: typeof response.openAttendance): Attendance | null =>
        attendance ? { ...attendance, checkedAt: attendance.checkedInAt, durationMinutes: null } : null;
      const current: CurrentStatus = {
        today: response.today,
        todayAttendance: normalize(response.todayAttendance),
        openAttendance: normalize(response.openAttendance),
        todayRecords: [],
        checkoutEnabled: true,
      };
      setMembership(null);
      setStatus(current);
      return current;
    }
    const [current, subscriptions] = await Promise.all([
      requestJson<Omit<CurrentStatus, "todayAttendance">>("/api/attendance/current-status"),
      requestJson<MemberSubscriptions>("/api/member/subscriptions"),
    ]);
    const normalizedCurrent: CurrentStatus = {
      ...current,
      todayAttendance: current.todayRecords[0] ?? null,
    };
    setStatus(normalizedCurrent);
    const eligible = subscriptions.subscriptions.find((item) => ["ACTIVE", "TRIAL", "GRACE_PERIOD"].includes(item.status));
    setMembership(eligible ?? subscriptions.subscriptions[0] ?? null);
    return normalizedCurrent;
  }, []);

  const submitAttendance = useCallback(async (
    action: "check-in" | "check-out",
    currentAccount: Principal,
    attendanceToken: string,
    requireGps: boolean,
    currentAttendanceId?: string,
  ) => {
    setBusy(true);
    setError("");
    setCompletedAction(null);
    try {
      let body: Record<string, unknown> | undefined;
      const isTrainer = currentAccount.role === "TRAINER";
      if (action === "check-in") {
        body = { token: attendanceToken };
        if (requireGps) {
          if (!navigator.geolocation) {
            throw new Error("Location services are unavailable. Ask reception for help.");
          }
          const position = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 15_000,
              maximumAge: 0,
            });
          }).catch((locationError: unknown) => {
            if (
              typeof locationError === "object" &&
              locationError !== null &&
              "code" in locationError &&
              typeof locationError.code === "number"
            ) {
              throw new Error(locationFailure({ code: locationError.code }));
            }
            throw locationError;
          });
          body = {
            ...body,
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: position.coords.accuracy,
            locationTimestamp: position.timestamp,
          };
        }
      }
      let response: { attendance: Attendance };
      if (action === "check-in") {
        response = await requestJson<{ attendance: Omit<Attendance, "checkedAt"> & { checkedInAt?: string; checkedAt?: string } }>(
          isTrainer ? "/api/trainer/attendance" : "/api/attendance/check-in",
          "POST",
          body,
          crypto.randomUUID(),
        ).then((result) => ({
          attendance: {
            ...result.attendance,
            checkedAt: result.attendance.checkedAt ?? result.attendance.checkedInAt ?? "",
          },
        }));
      } else if (isTrainer) {
        if (!currentAttendanceId) throw new Error("No active check-in session was found.");
        response = await requestJson<{ attendance: Omit<Attendance, "checkedAt"> & { checkedInAt: string } }>(
          `/api/trainer/attendance/${encodeURIComponent(currentAttendanceId)}`,
          "PATCH",
        ).then((result) => ({
          attendance: { ...result.attendance, checkedAt: result.attendance.checkedInAt },
        }));
      } else {
        response = await requestJson<{ attendance: Attendance }>(
          "/api/attendance/check-out",
          "POST",
          undefined,
          crypto.randomUUID(),
        );
      }
      setCompletedAction(action);
      setCompletedAttendance(response.attendance);
      await loadStatus(currentAccount);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to record attendance. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }, [loadStatus]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const automaticCheckIn = new URLSearchParams(window.location.search).get("autoCheckIn") === "1";
        const fragmentToken = window.location.hash.slice(1);
        const resolvedToken =
          initialToken ||
          fragmentToken ||
          window.sessionStorage.getItem(SCAN_TOKEN_STORAGE_KEY) ||
          "";
        if (!/^[A-Za-z0-9_-]{43}$/.test(resolvedToken)) {
          throw new Error("This attendance QR code is invalid. Please contact reception.");
        }
        const cleanUrl = new URL(window.location.href);
        cleanUrl.hash = "";
        cleanUrl.searchParams.delete("autoCheckIn");
        window.history.replaceState(
          window.history.state,
          "",
          `${cleanUrl.pathname}${cleanUrl.search}`,
        );
        window.sessionStorage.setItem(SCAN_TOKEN_STORAGE_KEY, resolvedToken);
        setToken(resolvedToken);
        const validation = await requestJson<{ gym: Gym; gpsValidationEnabled: boolean }>(
          "/api/attendance/qr/validate",
          "POST",
          { token: resolvedToken },
        );
        if (!active) return;
        setGym(validation.gym);
        setGpsEnabled(validation.gpsValidationEnabled);
        const session = await requestJson<{ user: Principal | null }>("/api/auth/me");
        if (!active) return;
        if (!session.user) {
          const returnTo = automaticCheckIn ? "/attendance/scan?autoCheckIn=1" : "/attendance/scan";
          router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
          return;
        }
        if (!["USER", "TRAINER"].includes(session.user.role) || session.user.gymId !== validation.gym.id) {
          setError("This QR code is for a different gym account. Sign in with a member or trainer account for this gym.");
          return;
        }
        setAccount(session.user);
        const currentStatus = await loadStatus(session.user);
        if (!active) return;
        if (automaticCheckIn) {
          if (currentStatus.openAttendance) {
            setError("You are already checked in. Your attendance is already recorded.");
          } else {
            await submitAttendance("check-in", session.user, resolvedToken, validation.gpsValidationEnabled);
          }
        }
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : "Unable to validate this attendance QR code.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => {
      active = false;
    };
  }, [initialToken, loadStatus, router, submitAttendance]);

  const activeAttendance = status?.openAttendance;
  const shouldShowCheckout = Boolean(activeAttendance && (account?.role === "TRAINER" || status?.checkoutEnabled));

  if (loading) {
    return <main className="attendance-scan-shell"><section className="attendance-scan-card"><span className="spinner" /> Verifying your gym and attendance…</section></main>;
  }

  return (
    <main className="attendance-scan-shell">
      <section className="attendance-scan-card">
        <Link className="brand" href="/">
          <span className="brand-mark">C</span>
          <span>clieto<span className="brand-accent">fit</span></span>
        </Link>
        {gym && (
          <div className="attendance-scan-gym">
            {gym.logoUrl && account && <Image src={apiUrl(gym.logoUrl)} width={56} height={56} alt="" unoptimized />}
            <strong>{gym.name}</strong>
          </div>
        )}
        {account && (
          <div className="attendance-member-summary">
            <span>{account.name.slice(0, 1).toUpperCase()}</span>
            <div><strong>{account.name}</strong><small>{account.memberCode ? `Member ID ${account.memberCode}` : account.role === "TRAINER" ? "Gym trainer" : "Gym member"}</small></div>
          </div>
        )}
        {membership && (
          <p className="attendance-membership-summary">
            Membership: {membership.plan.name} · {membership.status}
            {membership.endAt ? ` · Expires ${new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(membership.endAt))}` : ""}
          </p>
        )}
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {completedAction && completedAttendance ? (
          <div className="attendance-scan-success" role="status">
            <span className="attendance-success-check" aria-hidden="true">✓</span>
            <h1>{completedAction === "check-in" ? "Check-in Successful!" : "Check-out Successful!"}</h1>
            <p>{account?.name} · {gym?.name}</p>
            {completedAction === "check-in" ? (
              <p>{formatTime(completedAttendance.checkedAt, gym?.timezone ?? "Asia/Kolkata")}<br />Have a great workout!</p>
            ) : account?.role === "TRAINER" ? (
              <p>Checked in: {formatTime(completedAttendance.checkedAt, gym?.timezone ?? "Asia/Kolkata")}<br />
                Checked out: {completedAttendance.checkedOutAt ? formatTime(completedAttendance.checkedOutAt, gym?.timezone ?? "Asia/Kolkata") : "—"}<br />
                Great work today!</p>
            ) : (
              <p>
                Checked in: {formatTime(completedAttendance.checkedAt, gym?.timezone ?? "Asia/Kolkata")}<br />
                Checked out: {completedAttendance.checkedOutAt ? formatTime(completedAttendance.checkedOutAt, gym?.timezone ?? "Asia/Kolkata") : "—"}<br />
                Workout duration: {completedAttendance.durationMinutes ?? 0} minutes<br />
                Great work today! See you again soon.
              </p>
            )}
          </div>
        ) : account && status ? (
          <>
            <div className="attendance-live-status">
              <span className={`status-pill ${activeAttendance ? "status-good" : "status-muted"}`}><i />{activeAttendance ? "Currently checked in" : "Not checked in"}</span>
              {activeAttendance && <p>Check-in time: {formatTime(activeAttendance.checkedAt, gym?.timezone ?? "Asia/Kolkata")}</p>}
            </div>
            {gpsEnabled && <p className="attendance-gps-note">Location verification is required for this gym. Your coordinates are not stored.</p>}
            <button
              className="button button-primary attendance-action-button"
              type="button"
              disabled={busy}
              onClick={() => void submitAttendance(
                shouldShowCheckout ? "check-out" : "check-in",
                account,
                token,
                gpsEnabled,
                status.openAttendance?.id,
              )}
            >
              {busy ? "Recording…" : shouldShowCheckout ? "Check Out" : "Check In"}
            </button>
            {!status.checkoutEnabled && <small className="field-hint">This gym records daily check-ins only.</small>}
          </>
        ) : null}
        <p className="attendance-scan-help">If you cannot check in, please ask gym reception for help.</p>
      </section>
    </main>
  );
}
