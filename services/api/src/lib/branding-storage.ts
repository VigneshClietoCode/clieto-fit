import path from "node:path";

const logoFileNamePattern = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;
const gymSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const gymIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const gymScopedMediaFileNamePattern = /^(logo|profile_pic)\.(png|jpg|webp)$/;

export const logoDirectory =
  process.env.LOGO_STORAGE_DIR?.trim() ||
  path.resolve(process.cwd(), "..", "..", "storage", "logos");

function imageExtension(fileName: string): string {
  if (!logoFileNamePattern.test(fileName)) {
    throw new Error("Invalid Gym Admin media storage key.");
  }
  return fileName.slice(fileName.lastIndexOf(".") + 1);
}

function isGymId(value: string): boolean {
  return gymIdPattern.test(value);
}

export function createGymAdminMediaStorageKey(gymId: string, fileName: string): string {
  if (!isGymId(gymId)) throw new Error("Invalid Gym ID for media storage.");
  return `${gymId}/profile_pic.${imageExtension(fileName)}`;
}

export function isSafeGymAdminMediaStorageKey(value: string | null): value is string {
  if (!value) return false;
  const separator = value.indexOf("/");
  if (separator <= 0 || separator !== value.lastIndexOf("/")) return false;
  const folder = value.slice(0, separator);
  const fileName = value.slice(separator + 1);
  const isCurrentKey =
    isGymId(folder) &&
    fileName.startsWith("profile_pic.") &&
    gymScopedMediaFileNamePattern.test(fileName);
  const isLegacyKey =
    folder.length <= 60 && gymSlugPattern.test(folder) && logoFileNamePattern.test(fileName);
  return isCurrentKey || isLegacyKey;
}

export function createGymLogoStorageKey(gymId: string, fileName: string): string {
  if (!isGymId(gymId)) throw new Error("Invalid Gym ID for media storage.");
  return `${gymId}/logo.${imageExtension(fileName)}`;
}

export function isGymScopedMediaStorageKey(
  area: "logos" | "profile-picture",
  value: string | null,
): boolean {
  if (!value) return false;
  const separator = value.indexOf("/");
  if (separator <= 0 || separator !== value.lastIndexOf("/")) return false;
  const gymId = value.slice(0, separator);
  const fileName = value.slice(separator + 1);
  const expectedFileName =
    area === "logos" ? /^logo\.(png|jpg|webp)$/ : /^profile_pic\.(png|jpg|webp)$/;
  return isGymId(gymId) && expectedFileName.test(fileName);
}

export function isSafeLogoStorageKey(value: string | null): value is string {
  if (!value) return false;
  if (logoFileNamePattern.test(value)) return true;
  if (isGymScopedMediaStorageKey("logos", value)) return true;
  return isSafeGymAdminMediaStorageKey(value);
}
