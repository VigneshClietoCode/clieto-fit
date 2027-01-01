"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Html5Qrcode } from "html5-qrcode";

function attendanceTokenFromQr(value: string): string | null {
  const scanned = value.trim();
  if (/^[A-Za-z0-9_-]{43}$/.test(scanned)) return scanned;

  let url: URL;
  try {
    url = new URL(scanned, window.location.origin);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const legacyPath = url.pathname.match(/^\/attendance\/scan\/([A-Za-z0-9_-]{43})\/?$/);
  let token = url.pathname === "/attendance/scan" ? url.hash.slice(1) : legacyPath?.[1] ?? "";
  try {
    token = decodeURIComponent(token);
  } catch {
    return null;
  }
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export default function AttendanceQrScanner({
  onScan,
  onClose,
}: {
  onScan: (token: string) => void;
  onClose: () => void;
}) {
  const elementId = `attendance-qr-scanner-${useId().replace(/:/g, "")}`;
  const onScanRef = useRef(onScan);
  const [error, setError] = useState("");

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    let active = true;
    let handled = false;
    let scanner: Html5Qrcode | null = null;
    let stopPromise: Promise<void> | null = null;
    const stopScanner = () => {
      if (!stopPromise && scanner?.isScanning) stopPromise = scanner.stop();
      return stopPromise ?? Promise.resolve();
    };

    void import("html5-qrcode").then(async ({ Html5Qrcode, Html5QrcodeSupportedFormats }) => {
      if (!active) return;
      scanner = new Html5Qrcode(elementId, {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        verbose: false,
      });
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          if (!active || handled) return;
          const token = attendanceTokenFromQr(decodedText);
          if (!token) {
            setError("That is not a Clieto Fit attendance QR code. Scan the code displayed by your gym.");
            return;
          }
          handled = true;
          setError("");
          void stopScanner()
            .then(() => {
              if (active) onScanRef.current(token);
            })
            .catch((scanError: unknown) => {
              if (active) {
                setError(scanError instanceof Error ? scanError.message : "Unable to stop the camera.");
              }
            });
        },
        () => {},
      );
      if (!active) await stopScanner();
    }).catch((cameraError: unknown) => {
      if (active) {
        setError(
          cameraError instanceof Error && cameraError.name === "NotAllowedError"
            ? "Camera access was denied. Allow camera access in your browser settings and try again."
            : "Unable to start the camera. Use HTTPS and allow camera access, or scan the code with your phone camera.",
        );
      }
    });

    return () => {
      active = false;
      void stopScanner().catch((stopError: unknown) => {
        console.error("Unable to stop the attendance QR camera.", stopError);
      });
    };
  }, [elementId]);

  return (
    <div className="attendance-qr-scanner-backdrop">
      <section className="attendance-qr-scanner" role="dialog" aria-modal="true" aria-labelledby="attendance-qr-scanner-title">
        <div className="attendance-qr-scanner-heading">
          <div>
            <span className="card-kicker">ATTENDANCE CHECK-IN</span>
            <h2 id="attendance-qr-scanner-title">Scan gym QR code</h2>
          </div>
          <button className="button button-outline" type="button" onClick={onClose}>Close</button>
        </div>
        <p className="muted">Point your camera at the attendance QR code displayed at your gym entrance.</p>
        <div id={elementId} className="attendance-qr-scanner-camera" />
        {error && <div className="alert alert-error" role="alert">{error}</div>}
      </section>
    </div>
  );
}
