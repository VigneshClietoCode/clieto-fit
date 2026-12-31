import path from "node:path";

const logoFileNamePattern = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;
const gymSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const logoDirectory =
  process.env.LOGO_STORAGE_DIR?.trim() ||
  path.resolve(process.cwd(), "..", "..", "storage", "logos");

export function createGymLogoStorageKey(gymSlug: string, fileName: string): string {
  if (!gymSlugPattern.test(gymSlug) || gymSlug.length > 60 || !logoFileNamePattern.test(fileName)) {
    throw new Error("Invalid gym logo storage key.");
  }
  return `${gymSlug}/${fileName}`;
}

export function isSafeLogoStorageKey(value: string | null): value is string {
  if (!value) return false;
  if (logoFileNamePattern.test(value)) return true;
  const separator = value.indexOf("/");
  if (separator <= 0 || separator !== value.lastIndexOf("/")) return false;
  const gymSlug = value.slice(0, separator);
  const fileName = value.slice(separator + 1);
  return gymSlug.length <= 60 && gymSlugPattern.test(gymSlug) && logoFileNamePattern.test(fileName);
}
