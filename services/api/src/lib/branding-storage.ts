import path from "node:path";

const logoFileNamePattern = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;
const gymSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const logoDirectory =
  process.env.LOGO_STORAGE_DIR?.trim() ||
  path.resolve(process.cwd(), "..", "..", "storage", "logos");

export function createGymAdminMediaStorageKey(adminName: string, fileName: string): string {
  if (!logoFileNamePattern.test(fileName)) {
    throw new Error("Invalid Gym Admin media storage key.");
  }
  const adminFolder = adminName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "") || "gym-administrator";
  if (!gymSlugPattern.test(adminFolder)) {
    throw new Error("Invalid Gym Admin media folder.");
  }
  return `${adminFolder}/${fileName}`;
}

export function isSafeGymAdminMediaStorageKey(value: string | null): value is string {
  if (!value) return false;
  const separator = value.indexOf("/");
  if (separator <= 0 || separator !== value.lastIndexOf("/")) return false;
  const gymSlug = value.slice(0, separator);
  const fileName = value.slice(separator + 1);
  return gymSlug.length <= 60 && gymSlugPattern.test(gymSlug) && logoFileNamePattern.test(fileName);
}

export function createGymLogoStorageKey(adminName: string, fileName: string): string {
  return createGymAdminMediaStorageKey(adminName, fileName);
}

export function isSafeLogoStorageKey(value: string | null): value is string {
  if (!value) return false;
  if (logoFileNamePattern.test(value)) return true;
  return isSafeGymAdminMediaStorageKey(value);
}
