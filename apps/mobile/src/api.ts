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
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!configured) {
    throw new ApiError(
      "Set EXPO_PUBLIC_API_URL in apps/mobile/.env to your API server address.",
    );
  }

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
  options: { token?: string; method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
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
    throw new ApiError("Could not reach the API. Check the server address and network connection.");
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new ApiError("The API returned an unreadable response.", response.status);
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
  const result = await request<{ records: RecordSummary[] }>(
    `/api/records/${resource}`,
    { token },
  );
  return result.records;
}

export function checkIn(
  token: string,
  memberId?: string,
): Promise<{ record: RecordSummary }> {
  return request("/api/records/attendance", {
    token,
    method: "POST",
    body: memberId ? { memberId } : {},
  });
}

export function signOut(token: string): Promise<{ ok: boolean }> {
  return request("/api/auth/logout", { token, method: "POST", body: {} });
}
