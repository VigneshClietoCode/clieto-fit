import path from "node:path";

const logoFileNamePattern = /^[0-9a-f-]{36}\.(png|jpe?g|webp)$/;
const gymSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const gymCodeSegmentPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const gymCodePattern = /^[A-Z0-9][A-Z0-9_-]{0,127}$/;
const legacyGymIdPattern = /^c[a-z0-9]{20,30}$/i;
const imageExtensionPattern = /\.(jpe?g|png|webp)$/i;
const imageBaseNamePattern = /^[\p{L}\p{N}][\p{L}\p{N} _().-]{0,99}$/u;

export type GymProfileImageCategory = "admin_profile" | "trainer_profile" | "member_profile";
export type GymProfileRole = "ADMIN" | "TRAINER" | "USER";

export const logoDirectory =
  process.env.LOGO_STORAGE_DIR?.trim() ||
  path.resolve(process.cwd(), "..", "..", "storage", "logos");

function isGymCodeSegment(value: string): boolean {
  return gymCodeSegmentPattern.test(value);
}

function isLegacyGymId(value: string): boolean {
  return legacyGymIdPattern.test(value);
}

export function isSafeImageFileName(fileName: string): boolean {
  const extensionMatch = imageExtensionPattern.exec(fileName);
  if (!extensionMatch || fileName.length > 120) return false;
  const baseName = fileName.slice(0, extensionMatch.index);
  return imageBaseNamePattern.test(baseName) && !baseName.endsWith(".") && !baseName.endsWith(" ");
}

export function imageContentTypeForFileName(fileName: string): string | null {
  if (!isSafeImageFileName(fileName)) return null;
  const extension = fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  return "image/webp";
}

export function gymLogoDeliveryUrl(gymId: string, logoKey: string | null): string | null {
  return logoKey
    ? `/api/branding/${encodeURIComponent(gymId)}?v=${Date.now()}`
    : null;
}

function validateGymImageKeyInput(gymCode: string, fileName: string): void {
  if (!isGymCodeSegment(gymCode) || !gymCodePattern.test(gymCode)) {
    throw new Error("Invalid Gym code for media storage.");
  }
  if (!isSafeImageFileName(fileName)) throw new Error("Invalid image filename.");
}

export function createGymProfileImageStorageKey(
  gymCode: string,
  role: GymProfileRole,
  fileName: string,
): string {
  validateGymImageKeyInput(gymCode, fileName);
  const category =
    role === "ADMIN" ? "admin_profile" : role === "TRAINER" ? "trainer_profile" : "member_profile";
  return `${gymCode}/${category}/${fileName}`;
}

export function isSafeGymProfileImageStorageKey(value: string | null): value is string {
  if (!value) return false;
  const parts = value.split("/");
  return (
    parts.length === 3 &&
    isGymCodeSegment(parts[0]) &&
    gymCodePattern.test(parts[0]) &&
    (parts[1] === "admin_profile" ||
      parts[1] === "trainer_profile" ||
      parts[1] === "member_profile") &&
    isSafeImageFileName(parts[2])
  );
}

export function isSafeGymAdminMediaStorageKey(value: string | null): value is string {
  if (!value) return false;
  const separator = value.indexOf("/");
  if (separator <= 0 || separator !== value.lastIndexOf("/")) return false;
  const folder = value.slice(0, separator);
  const fileName = value.slice(separator + 1);
  const isCurrentKey =
    isGymCodeSegment(folder) &&
    (gymCodePattern.test(folder) || isLegacyGymId(folder)) &&
    fileName.startsWith("profile_pic.") &&
    /^(profile_pic)\.(jpg|jpeg|png|webp)$/i.test(fileName);
  const isLegacyKey =
    folder.length <= 60 && gymSlugPattern.test(folder) && logoFileNamePattern.test(fileName);
  return isCurrentKey || isLegacyKey;
}

export function createGymLogoStorageKey(gymCode: string, fileName: string): string {
  validateGymImageKeyInput(gymCode, fileName);
  return `${gymCode}/${fileName}`;
}

export function isGymScopedMediaStorageKey(
  area: "logos" | "profile-picture",
  value: string | null,
): boolean {
  if (!value) return false;
  const parts = value.split("/");
  if (parts.length !== 2) return false;
  const [gymCode, fileName] = parts;
  if (
    !isGymCodeSegment(gymCode) ||
    (!gymCodePattern.test(gymCode) && !isLegacyGymId(gymCode))
  ) {
    return false;
  }
  if (area === "profile-picture") {
    return /^profile_pic\.(jpg|jpeg|png|webp)$/i.test(fileName);
  }
  if (isLegacyGymId(gymCode)) return /^logo\.(jpg|jpeg|png|webp)$/i.test(fileName);
  return isSafeImageFileName(fileName);
}

export function isSafeLogoStorageKey(value: string | null): value is string {
  if (!value) return false;
  if (isGymScopedMediaStorageKey("logos", value)) return true;
  if (logoFileNamePattern.test(value)) return true;
  return isSafeGymAdminMediaStorageKey(value);
}
