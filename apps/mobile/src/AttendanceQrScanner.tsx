import { useCallback, useState } from "react";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Location from "expo-location";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

function attendanceTokenFromQr(value: string): string | null {
  const scanned = value.trim();
  if (/^[A-Za-z0-9_-]{43}$/.test(scanned)) return scanned;

  let url: URL;
  try {
    url = new URL(scanned);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const legacyPath = url.pathname.match(/^\/attendance\/scan\/([A-Za-z0-9_-]{43})\/?$/);
  const token = url.pathname === "/attendance/scan"
    ? url.hash.slice(1)
    : legacyPath?.[1] ?? "";
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export default function AttendanceQrScanner({
  onScan,
  onClose,
  gpsRequired = false,
  roleLabel = "Member",
}: {
  onScan: (
    token: string,
    location?: {
      latitude: number;
      longitude: number;
      accuracyMeters: number;
      locationTimestamp: string;
    },
  ) => Promise<void>;
  onClose: () => void;
  gpsRequired?: boolean;
  roleLabel?: string;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState("");
  const [scanned, setScanned] = useState(false);
  const [locationEnabled, setLocationEnabled] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);

  const handleScan = useCallback(async ({ data }: { data: string }) => {
    if (scanned) return;
    const token = attendanceTokenFromQr(data);
    if (!token) {
      setError("That is not a Clieto Fit attendance QR code. Scan the code displayed by your gym.");
      return;
    }
    setScanned(true);
    setError("");
    try {
      let location: {
        latitude: number;
        longitude: number;
        accuracyMeters: number;
        locationTimestamp: string;
      } | undefined;
      if (locationEnabled || gpsRequired) {
        if (gpsRequired && !locationEnabled) {
          const permission = await Location.requestForegroundPermissionsAsync();
          if (!permission.granted) {
            throw new Error("Location permission is required by your gym to check in.");
          }
        }
        const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (current.coords.accuracy && current.coords.accuracy > 100) {
          throw new Error("Unable to verify your location accurately. Move to an open area and try again.");
        }
        location = {
          latitude: current.coords.latitude,
          longitude: current.coords.longitude,
          accuracyMeters: current.coords.accuracy ?? 100,
          locationTimestamp: new Date(current.timestamp).toISOString(),
        };
      }
      await onScan(token, location);
      onClose();
    } catch (caught) {
      setScanned(false);
      setError(caught instanceof Error ? caught.message : "Attendance check-in failed.");
    }
  }, [gpsRequired, locationEnabled, onClose, onScan, scanned]);

  async function enableLocation() {
    setLocationBusy(true);
    setError("");
    try {
      const result = await Location.requestForegroundPermissionsAsync();
      if (!result.granted) {
        setError("Location access was not granted. You can still scan if your gym does not require GPS verification.");
        return;
      }
      setLocationEnabled(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to enable location verification.");
    } finally {
      setLocationBusy(false);
    }
  }

  return (
    <View style={styles.backdrop}>
      <View style={styles.panel}>
        <View style={styles.heading}>
          <View style={styles.headingCopy}>
            <Text style={styles.kicker}>{roleLabel.toUpperCase()} CHECK-IN</Text>
            <Text style={styles.title}>Scan gym QR code</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>
        <Text style={styles.description}>
          Point your camera at the attendance QR code displayed at your gym entrance.
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={locationBusy || (gpsRequired && locationEnabled)}
          onPress={() => void enableLocation()}
          style={[styles.locationButton, locationEnabled && styles.locationEnabled]}
        >
          <Text style={styles.locationText}>
            {locationBusy
              ? "Requesting permission…"
              : locationEnabled
                ? "Location verification enabled"
                : gpsRequired
                  ? "Enable required location verification"
                  : "Enable location verification (if required by your gym)"}
          </Text>
        </Pressable>
        {!permission ? (
          <ActivityIndicator color="#9ce9ad" />
        ) : !permission.granted ? (
          <View style={styles.permission}>
            <Text style={styles.description}>
              Camera access is needed to scan your gym’s attendance code.
            </Text>
            <Pressable accessibilityRole="button" onPress={() => void requestPermission()} style={styles.actionButton}>
              <Text style={styles.actionText}>Allow camera access</Text>
            </Pressable>
          </View>
        ) : (
          <CameraView
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={scanned ? undefined : handleScan}
            style={styles.camera}
          />
        )}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.82)",
    bottom: 0,
    justifyContent: "center",
    left: 0,
    padding: 18,
    position: "absolute",
    right: 0,
    top: 0,
    zIndex: 10,
  },
  panel: {
    backgroundColor: "#151a20",
    borderColor: "#303943",
    borderRadius: 18,
    borderWidth: 1,
    gap: 14,
    maxWidth: 520,
    padding: 18,
    width: "100%",
  },
  heading: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  headingCopy: { gap: 4 },
  kicker: { color: "#9ce9ad", fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  title: { color: "#f5f7fa", fontSize: 20, fontWeight: "800" },
  closeButton: { backgroundColor: "#242c34", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 9 },
  closeText: { color: "#f5f7fa", fontWeight: "700" },
  description: { color: "#b1bac4", fontSize: 14, lineHeight: 20 },
  camera: { alignSelf: "center", aspectRatio: 1, borderRadius: 14, overflow: "hidden", width: "100%" },
  permission: { alignItems: "center", gap: 14, paddingVertical: 26 },
  actionButton: { backgroundColor: "#9ce9ad", borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12 },
  actionText: { color: "#101810", fontWeight: "800" },
  locationButton: { alignSelf: "flex-start", backgroundColor: "#20272f", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10 },
  locationEnabled: { backgroundColor: "#233528" },
  locationText: { color: "#dce2e8", fontSize: 12, fontWeight: "700" },
  error: { color: "#ff9ba5", fontSize: 13 },
});
