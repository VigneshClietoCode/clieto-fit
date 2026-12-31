import type {
  PortalResponse,
  Principal,
  RecordSummary,
  Section,
} from "./types";
import type {
  MemberProfile,
  MemberProfileOnboardingFields,
  MemberProfileResponse,
} from "@clieto-fit/shared/member-profile";
import * as Crypto from "expo-crypto";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function getApiBaseUrl(): string {
  const configured =
    process.env.EXPO_PUBLIC_API_URL?.trim()
    || "https://api.clietofit.clietocode.com";

  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new ApiError("EXPO_PUBLIC_API_URL must be a valid HTTP or HTTPS URL.");
  }

  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password
  ) {
    throw new ApiError("EXPO_PUBLIC_API_URL must be an HTTP or HTTPS URL without credentials.");
  }
  if (!__DEV__ && url.protocol !== "https:") {
    throw new ApiError("The mobile app requires HTTPS for production API connections.");
  }
  return url.toString().replace(/\/+$/, "");
}

export function apiUrl(path: string): string {
  return `${getApiBaseUrl()}${path}`;
}

async function request<T>(
  path: string,
  options: {
    token?: string;
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  Object.assign(headers, options.headers);
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      headers,
      ...(options.body === undefined
        ? {}
        : { body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new ApiError(
      `Could not reach the API at ${getApiBaseUrl()}. Check the server address and network connection.`,
    );
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new ApiError(
      `The API at ${getApiBaseUrl()} returned an unreadable response (HTTP ${response.status}).`,
      response.status,
    );
  }

  if (!response.ok) {
    const responseBody =
      typeof result === "object" && result !== null ? result : null;
    const message =
      responseBody && "error" in responseBody && typeof responseBody.error === "string"
        ? responseBody.error
        : "The request could not be completed.";
    const details =
      responseBody && "details" in responseBody && Array.isArray(responseBody.details)
        ? responseBody.details
            .flatMap((detail) => {
              if (
                typeof detail !== "object" ||
                detail === null ||
                !("message" in detail) ||
                typeof detail.message !== "string"
              ) {
                return [];
              }
              const path =
                "path" in detail && typeof detail.path === "string"
                  ? `${detail.path}: `
                  : "";
              return [`${path}${detail.message}`];
            })
            .join("; ")
        : "";
    throw new ApiError(details ? `${message} ${details}` : message, response.status);
  }
  return result as T;
}

export function requestMobileApi<T>(
  token: string,
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  return request<T>(path, { token, ...options });
}

export async function signIn(
  email: string,
  password: string,
  portal: Principal["role"],
): Promise<{ accessToken: string }> {
  const result = await request<{
    accessToken?: string;
    tokenType?: string;
  }>("/api/auth/login", {
    method: "POST",
    body: { email, password, portal, client: "mobile" },
  });
  if (result.tokenType !== "Bearer" || typeof result.accessToken !== "string") {
    throw new ApiError("The API did not return a valid mobile session.");
  }
  return { accessToken: result.accessToken };
}

export async function signInWithGoogle(
  idToken: string,
): Promise<{ accessToken: string }> {
  const result = await request<{
    accessToken?: string;
    tokenType?: string;
  }>("/api/auth/google", {
    method: "POST",
    body: { idToken, client: "mobile" },
  });
  if (result.tokenType !== "Bearer" || typeof result.accessToken !== "string") {
    throw new ApiError("The API did not return a valid mobile session.");
  }
  return { accessToken: result.accessToken };
}

export function getCurrentUser(token: string): Promise<{ user: Principal }> {
  return request("/api/auth/me", { token });
}

export function getPortal(token: string): Promise<PortalResponse> {
  return request("/api/portal", { token });
}

export function getMemberProfile(token: string): Promise<MemberProfileResponse> {
  return request("/api/member-profile", { token });
}

export function updateMemberProfile(
  token: string,
  profile: MemberProfile,
  mobileNumber: string,
): Promise<MemberProfileResponse> {
  return request("/api/member-profile", {
    token,
    method: "PATCH",
    body: { ...profile, mobileNumber },
  });
}

export function submitMemberProfileOnboardingStep(
  token: string,
  stepIndex: number,
  profile: MemberProfileOnboardingFields,
  skip = false,
): Promise<MemberProfileResponse> {
  return request("/api/member-profile/onboarding", {
    token,
    method: "PATCH",
    body: { stepIndex, profile, skip },
  });
}

export async function uploadMemberProfilePhoto(
  token: string,
  uri: string,
  filename: string,
): Promise<{ profilePhotoUrl: string; warning?: string }> {
  const assetResponse = await fetch(uri);
  if (!assetResponse.ok) {
    throw new ApiError("Could not read the selected profile photo.");
  }
  const photo = await assetResponse.blob();
  const form = new FormData();
  form.append("photo", photo, filename);

  let response: Response;
  try {
    response = await fetch(apiUrl("/api/member-profile/photo"), {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
  } catch {
    throw new ApiError("Could not reach the API. Check the server address and network connection.");
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new ApiError("The API returned an unreadable response.", response.status);
  }
  if (!response.ok) {
    const message =
      typeof result === "object" &&
      result !== null &&
      "error" in result &&
      typeof result.error === "string"
        ? result.error
        : "The profile photo could not be uploaded.";
    throw new ApiError(message, response.status);
  }
  if (
    typeof result !== "object" ||
    result === null ||
    !("profilePhotoUrl" in result) ||
    typeof result.profilePhotoUrl !== "string"
  ) {
    throw new ApiError("The API did not return a valid profile photo.");
  }
  return {
    profilePhotoUrl: result.profilePhotoUrl,
    ...("warning" in result && typeof result.warning === "string"
      ? { warning: result.warning }
      : {}),
  };
}

export function deleteMemberProfilePhoto(
  token: string,
): Promise<{ ok: boolean; warning?: string }> {
  return request("/api/member-profile/photo", {
    token,
    method: "DELETE",
  });
}

export async function getRecords(
  token: string,
  resource: Exclude<Section, "overview">,
): Promise<RecordSummary[]> {
  const endpointResource = resource === "trainer-management" ? "trainers" : resource;
  const result = await request<{ records: RecordSummary[] }>(
    `/api/records/${endpointResource}`,
    { token },
  );
  return result.records;
}

export function checkIn(
  token: string,
  memberId: string,
): Promise<{ attendance: Record<string, unknown> }> {
  return request("/api/attendance/manual", {
    token,
    method: "POST",
    headers: { "Idempotency-Key": Crypto.randomUUID() },
    body: {
      action: "check-in",
      memberId,
      reason: "Recorded by gym administrator using the mobile app.",
    },
  });
}

export function checkInWithQr(
  token: string,
  qrToken: string,
  location?: {
    latitude: number;
    longitude: number;
    accuracyMeters: number;
    locationTimestamp: string;
  },
): Promise<{ attendance: Record<string, unknown> }> {
  return request("/api/attendance/check-in", {
    token,
    method: "POST",
    headers: { "Idempotency-Key": Crypto.randomUUID() },
    body: { token: qrToken, ...location },
  });
}

export function checkInSelfManually(
  token: string,
  trainer = false,
): Promise<{ attendance: Record<string, unknown> }> {
  return request(trainer ? "/api/trainer/attendance" : "/api/member/attendance", {
    token,
    method: "POST",
    headers: { "Idempotency-Key": Crypto.randomUUID() },
    body: {},
  });
}

export function checkInTrainerWithQr(
  token: string,
  qrToken: string,
  location?: {
    latitude: number;
    longitude: number;
    accuracyMeters: number;
    locationTimestamp: string;
  },
): Promise<{ attendance: Record<string, unknown> }> {
  return request("/api/trainer/attendance", {
    token,
    method: "POST",
    headers: { "Idempotency-Key": Crypto.randomUUID() },
    body: { token: qrToken, ...location },
  });
}

export function signOut(token: string): Promise<{ ok: boolean }> {
  return request("/api/auth/logout", { token, method: "POST", body: {} });
}

export function getMobileSection(
  token: string,
  section: Section,
): Promise<Record<string, unknown>> {
  const endpoints: Partial<Record<Section, string>> = {
    "trainer-management": "/api/records/trainers",
    "membership-plans": "/api/gym/membership-plans",
    "client-subscriptions": "/api/gym/client-subscriptions",
    "gym-payments": "/api/gym/payments",
    "gym-platform-plan": "/api/gym/subscription",
    "gym-settings": "/api/gym",
    "attendance-qr": "/api/attendance/qr/status",
    "admin-profile": "/api/admin-profile",
    "monthly-revenue": "/api/gym/revenue",
    "expenditure-management": "/api/gym/expenditures",
    "shift-management": "/api/trainer-assignments",
    "member-shift-management": "/api/member-shifts",
    "trainer-attendance": "/api/trainer/attendance",
    "available-memberships": "/api/member/subscriptions?discovery=true",
    "my-subscription": "/api/member/subscriptions",
    "platform-subscriptions": "/api/platform/subscriptions",
    "menu-management": "/api/platform",
    "system-settings": "/api/platform",
    activity: "/api/platform",
    platform: "/api/platform",
    tickets: "/api/tickets",
  };
  const endpoint = endpoints[section];
  if (!endpoint) throw new ApiError(`This mobile section is not available: ${section}`);
  return request(endpoint, { token });
}
