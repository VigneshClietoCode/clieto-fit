"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { readApiJson } from "@/lib/api-response";
import { apiUrl } from "@/lib/api-url";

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
type AttendanceQrCode = {
  id: string;
  isActive: boolean;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdBy: string;
  token: string | null;
};
type MemberOption = { id: string; name: string; memberCode: string | null; status: string };
type AttendanceHistory = {
  id: string;
  localDate: string;
  checkedAt: string;
  checkedOutAt: string | null;
  attendanceMethod: string;
  remarks: string | null;
  user: { id: string; name: string; memberCode: string | null };
};
type QrResponse = {
  settings: AttendanceSettings;
  qrCodes: AttendanceQrCode[];
  members: MemberOption[];
  attendance: AttendanceHistory[];
};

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

async function fetchQrData(): Promise<QrResponse> {
  const [qrResult, members, attendance] = await Promise.all([
    requestJson<{ settings: AttendanceSettings; qrCodes: AttendanceQrCode[] }>("/api/attendance/qr"),
    requestJson<{ records: MemberOption[] }>("/api/records/members"),
    requestJson<{ records: AttendanceHistory[] }>("/api/records/attendance"),
  ]);
  return { ...qrResult, members: members.records, attendance: attendance.records };
}

function formatDateTime(value: string | null): string {
  if (!value) return "Never";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function AttendanceQrManagement({
  gymName,
  logoUrl,
}: {
  gymName: string;
  logoUrl: string | null;
}) {
  const [data, setData] = useState<QrResponse | null>(null);
  const [generatedQr, setGeneratedQr] = useState<{ token: string; image: string }>({ token: "", image: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<AttendanceSettings | null>(null);
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [manualReason, setManualReason] = useState("");
  const currentQr = useMemo(
    () => data?.qrCodes.find((qrCode) => !qrCode.revokedAt) ?? null,
    [data],
  );
  const qrImage = currentQr?.token === generatedQr.token ? generatedQr.image : "";

  const load = useCallback(async () => {
    const result = await fetchQrData();
    setData(result);
    setSettings(result.settings);
    setError("");
  }, []);
  const filteredMembers = useMemo(() => {
    const query = memberSearch.trim().toLowerCase();
    return (data?.members ?? []).filter((member) =>
      member.status === "ACTIVE" &&
      (!query || member.name.toLowerCase().includes(query) || (member.memberCode ?? "").toLowerCase().includes(query)),
    );
  }, [data?.members, memberSearch]);
  const selectedMember = data?.members.find((member) => member.id === selectedMemberId);
  const selectedMemberIsOpen = Boolean(data?.attendance.some((attendance) =>
    attendance.user.id === selectedMemberId && !attendance.checkedOutAt,
  ));

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const result = await fetchQrData();
        if (!active) return;
        setData(result);
        setSettings(result.settings);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load attendance QR codes.");
      }
    }
    void initialize();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const token = currentQr?.token;
    if (!token) {
      return () => {
        active = false;
      };
    }
    const scanUrl = new URL("/attendance/scan", window.location.origin);
    scanUrl.hash = token;
    void QRCode.toDataURL(scanUrl.toString(), {
      width: 1200,
      margin: 4,
      errorCorrectionLevel: "H",
      color: { dark: "#111827", light: "#ffffff" },
    }).then((image) => {
      if (active) setGeneratedQr({ token, image });
    }).catch((qrError: unknown) => {
      if (active) setError(qrError instanceof Error ? qrError.message : "Unable to generate a QR preview.");
    });
    return () => {
      active = false;
    };
  }, [currentQr?.token]);

  async function runAction(action: () => Promise<void>, successMessage: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(successMessage);
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Attendance settings could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings) return;
    await runAction(async () => {
      await requestJson("/api/attendance/settings", "PUT", settings);
    }, "Attendance settings saved.");
  }

  function recordManualAttendance() {
    if (!selectedMemberId || manualReason.trim().length < 3) return;
    void runAction(async () => {
      await requestJson("/api/attendance/manual", "POST", {
        action: selectedMemberIsOpen ? "check-out" : "check-in",
        memberId: selectedMemberId,
        reason: manualReason.trim(),
      }, crypto.randomUUID());
      setManualReason("");
    }, selectedMemberIsOpen ? "Manual check-out recorded." : "Manual check-in recorded.");
  }

  function captureGymLocation() {
    if (!navigator.geolocation) {
      setError("Location services are not available in this browser.");
      return;
    }
    setBusy(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setSettings((current) => current && ({
          ...current,
          gymLatitude: position.coords.latitude,
          gymLongitude: position.coords.longitude,
        }));
        setBusy(false);
      },
      (locationError) => {
        setError(
          locationError.code === locationError.PERMISSION_DENIED
            ? "Allow location access to capture the gym coordinates."
            : "Unable to read the current location. Enter the coordinates manually.",
        );
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  }

  function generateQr(regenerate: boolean) {
    if (regenerate && !window.confirm("Regenerate this QR code? Any previously printed copies will stop working.")) {
      return;
    }
    void runAction(async () => {
      await requestJson(
        regenerate ? "/api/attendance/qr/regenerate" : "/api/attendance/qr",
        "POST",
      );
    }, regenerate ? "A new QR code was created. Previous copies are invalid." : "QR code created.");
  }

  function toggleQr() {
    if (!currentQr || currentQr.revokedAt) return;
    void runAction(async () => {
      await requestJson("/api/attendance/qr/status", "PATCH", {
        qrCodeId: currentQr.id,
        isActive: !currentQr.isActive,
      });
    }, currentQr.isActive ? "QR code disabled." : "QR code enabled.");
  }

  if (!settings) {
    return (
      <section className="section-card settings-card">
        {error ? <div className="alert alert-error" role="alert">{error}</div> : <p>Loading QR attendance settings…</p>}
      </section>
    );
  }

  return (
    <div className="resource-layout attendance-qr-layout">
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      <section className="section-card settings-card">
        <div className="panel-title-row">
          <div><span className="card-kicker">STATIC QR ATTENDANCE</span><h2>Gym entrance QR code</h2></div>
          <span className={`status-pill ${currentQr?.isActive && settings.staticQrEnabled ? "status-good" : "status-muted"}`}>
            <i />{currentQr?.isActive && settings.staticQrEnabled ? "Active" : "Inactive"}
          </span>
        </div>
        <p className="muted">Print one permanent QR code for your gym entrance. Members and trainers sign in before attendance can be recorded.</p>
        {!currentQr ? (
          <button className="button button-primary" type="button" disabled={busy || !settings.staticQrEnabled} onClick={() => generateQr(false)}>
            {busy ? "Creating…" : "Generate QR code"}
          </button>
        ) : (
          <div className="attendance-qr-actions">
            <button className="button button-outline" type="button" disabled={busy} onClick={toggleQr}>
              {currentQr.isActive ? "Disable QR code" : "Enable QR code"}
            </button>
            <button className="button button-outline" type="button" disabled={busy || !settings.staticQrEnabled} onClick={() => generateQr(true)}>
              Regenerate QR code
            </button>
            <a className="button button-outline" href={qrImage || undefined} download="clieto-fit-attendance-qr.png" aria-disabled={!qrImage}>
              Download PNG
            </a>
            <button className="button button-primary" type="button" disabled={!qrImage} onClick={() => window.print()}>
              Print / Save as PDF
            </button>
          </div>
        )}
        {currentQr && qrImage && (
          <div className="attendance-qr-preview">
            <Image src={qrImage} width={280} height={280} alt="Preview of the gym attendance QR code" unoptimized />
            <div>
              <strong>{gymName}</strong>
              <p>Created {formatDateTime(currentQr.createdAt)} · Last used {formatDateTime(currentQr.lastUsedAt)}</p>
              <small className="field-hint">To download a PDF, choose “Save as PDF” in your browser’s print dialog.</small>
            </div>
          </div>
        )}
      </section>

      <section className="section-card settings-card">
        <div className="panel-title-row"><div><span className="card-kicker">ATTENDANCE POLICY</span><h2>Attendance settings</h2></div></div>
        <p className="muted">QR and manual check-in can both be enabled. These options apply to members and trainers; reception staff can record manual check-ins when enabled.</p>
        <form className="attendance-settings-form" onSubmit={(event) => void saveSettings(event)}>
          <label className="check-field"><input type="checkbox" checked={settings.staticQrEnabled} onChange={(event) => setSettings({ ...settings, staticQrEnabled: event.target.checked })} /><span>Enable QR check-in for members and trainers</span></label>
          <label className="check-field"><input type="checkbox" checked={settings.checkoutEnabled} onChange={(event) => setSettings({ ...settings, checkoutEnabled: event.target.checked })} /><span>Allow member check-out</span></label>
          <label className="check-field"><input type="checkbox" checked={settings.allowMultipleVisits} onChange={(event) => setSettings({ ...settings, allowMultipleVisits: event.target.checked })} /><span>Allow multiple visits per gym-local day</span></label>
          <label className="check-field"><input type="checkbox" checked={settings.manualAttendanceEnabled} onChange={(event) => setSettings({ ...settings, manualAttendanceEnabled: event.target.checked })} /><span>Enable manual check-in for members, trainers, and reception staff</span></label>
          <label className="check-field"><input type="checkbox" checked={settings.restrictExpiredMemberships} onChange={(event) => setSettings({ ...settings, restrictExpiredMemberships: event.target.checked })} /><span>Restrict expired memberships</span></label>
          <label className="check-field"><input type="checkbox" checked={settings.restrictSuspendedMemberships} onChange={(event) => setSettings({ ...settings, restrictSuspendedMemberships: event.target.checked })} /><span>Restrict suspended memberships</span></label>
          <label className="check-field"><input type="checkbox" checked={settings.restrictFrozenMemberships} onChange={(event) => setSettings({ ...settings, restrictFrozenMemberships: event.target.checked })} /><span>Restrict frozen memberships</span></label>
          <label className="check-field"><input type="checkbox" checked={settings.gpsValidationEnabled} onChange={(event) => setSettings({ ...settings, gpsValidationEnabled: event.target.checked })} /><span>Require GPS location verification</span></label>
          <div className="attendance-coordinate-fields">
            <label className="field"><span>Gym latitude</span><input type="number" min="-90" max="90" step="any" value={settings.gymLatitude ?? ""} onChange={(event) => setSettings({ ...settings, gymLatitude: event.target.value === "" ? null : Number(event.target.value) })} /></label>
            <label className="field"><span>Gym longitude</span><input type="number" min="-180" max="180" step="any" value={settings.gymLongitude ?? ""} onChange={(event) => setSettings({ ...settings, gymLongitude: event.target.value === "" ? null : Number(event.target.value) })} /></label>
            <label className="field"><span>Allowed radius (metres)</span><input type="number" min="25" max="5000" step="1" value={settings.allowedRadiusMeters} onChange={(event) => setSettings({ ...settings, allowedRadiusMeters: Number(event.target.value) })} /></label>
            <button className="button button-outline" type="button" disabled={busy} onClick={captureGymLocation}>Use current location</button>
          </div>
          <label className="check-field"><input type="checkbox" checked={settings.attendanceNotificationsEnabled} onChange={(event) => setSettings({ ...settings, attendanceNotificationsEnabled: event.target.checked })} /><span>Enable attendance notifications (delivery is not configured)</span></label>
          <button className="button button-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save attendance settings"}</button>
        </form>
      </section>

      <section className="section-card settings-card">
          <div className="panel-title-row"><div><span className="card-kicker">RECEPTION FALLBACK</span><h2>Record manual attendance</h2></div></div>
          <p className="muted">
            {settings.manualAttendanceEnabled
              ? "Use this when a member cannot check in directly. Each staff action is recorded with your account and a required reason."
              : "Manual check-in is disabled. You can still record a check-out for a member who is currently checked in."}
          </p>
          <div className="attendance-manual-form">
            <label className="field"><span>Find member by name or membership ID</span><input value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)} placeholder="Search active members" /></label>
            <label className="field"><span>Member</span><select value={selectedMemberId} onChange={(event) => setSelectedMemberId(event.target.value)}><option value="">Choose a member</option>{filteredMembers.map((member) => <option key={member.id} value={member.id}>{member.name}{member.memberCode ? ` · ${member.memberCode}` : ""}</option>)}</select></label>
            {selectedMember && <span className={`status-pill ${selectedMemberIsOpen ? "status-good" : "status-muted"}`}><i />{selectedMemberIsOpen ? "Checked in" : "Not checked in"}</span>}
            <label className="field field-span"><span>Reason (required)</span><textarea value={manualReason} onChange={(event) => setManualReason(event.target.value)} minLength={3} maxLength={500} required placeholder="For example, member phone unavailable at reception" /></label>
            <button className="button button-primary" type="button" disabled={busy || !selectedMemberId || (!selectedMemberIsOpen && !settings.manualAttendanceEnabled) || manualReason.trim().length < 3} onClick={recordManualAttendance}>
              {busy ? "Recording…" : selectedMemberIsOpen ? "Record check-out" : "Record check-in"}
            </button>
          </div>
      </section>

      {data && data.qrCodes.length > 0 && (
        <section className="section-card records-card attendance-qr-history">
          <div className="panel-title-row"><div><span className="card-kicker">AUDIT HISTORY</span><h2>QR code history</h2></div></div>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Created</th><th>Created by</th><th>Status</th><th>Last used</th></tr></thead>
              <tbody>{data.qrCodes.map((qrCode) => (
                <tr key={qrCode.id}>
                  <td>{formatDateTime(qrCode.createdAt)}</td>
                  <td>{qrCode.createdBy}</td>
                  <td>{qrCode.revokedAt ? "Regenerated" : qrCode.isActive ? "Active" : "Disabled"}</td>
                  <td>{formatDateTime(qrCode.lastUsedAt)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}

      {data && data.attendance.length > 0 && (
        <section className="section-card records-card attendance-qr-history">
          <div className="panel-title-row"><div><span className="card-kicker">RECENT VISITS</span><h2>Attendance history</h2></div></div>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Member</th><th>Date</th><th>Check-in</th><th>Check-out</th><th>Method</th><th>Reason</th></tr></thead>
              <tbody>{data.attendance.slice(0, 20).map((attendance) => (
                <tr key={attendance.id}>
                  <td>{attendance.user.name}{attendance.user.memberCode ? ` · ${attendance.user.memberCode}` : ""}</td>
                  <td>{attendance.localDate}</td>
                  <td>{formatDateTime(attendance.checkedAt)}</td>
                  <td>{attendance.checkedOutAt ? formatDateTime(attendance.checkedOutAt) : "Open"}</td>
                  <td>{attendance.attendanceMethod === "STATIC_QR" ? "Static QR" : "Manual"}</td>
                  <td>{attendance.remarks ?? "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}

      {currentQr?.token && qrImage && (
        <div className="attendance-poster" aria-label="Printable Clieto Fit attendance poster">
          {logoUrl && <Image src={apiUrl(logoUrl)} width={72} height={72} alt="" unoptimized />}
          <span className="attendance-poster-brand">CLIETO FIT</span>
          <h1>{gymName}</h1>
          <h2>SCAN &amp; WORKOUT</h2>
          <Image src={qrImage} width={420} height={420} alt="Scan to mark your attendance" unoptimized />
          <h3>Scan to Mark Your Attendance</h3>
          <p>Open Camera → Scan QR Code → Check In / Check Out</p>
          <strong>Show up. Work hard. Stay fit.</strong>
          <footer>Powered by Clieto Fit</footer>
        </div>
      )}
    </div>
  );
}
