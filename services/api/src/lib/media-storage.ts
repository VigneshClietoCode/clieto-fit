import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  isGymScopedMediaStorageKey,
  isSafeGymAdminMediaStorageKey,
  logoDirectory,
} from "@/lib/branding-storage";
import { memberPhotoDirectory } from "@/lib/member-photo-storage";

type MediaArea = "logos" | "member-photos" | "profile-picture";

type StoredObject = {
  arrayBuffer(): Promise<ArrayBuffer>;
};

type MediaBucket = {
  get(key: string): Promise<StoredObject | null>;
  put(key: string, value: Uint8Array, options: { httpMetadata: { contentType: string } }): Promise<unknown>;
  delete(key: string): Promise<void>;
};

declare global {
  interface CloudflareEnv {
    R2_MEDIA_BUCKET?: MediaBucket;
  }
}

export function shouldUseR2MediaStorage(
  nodeEnvironment: string | undefined,
  userAgent: string | undefined,
): boolean {
  return nodeEnvironment === "production" || Boolean(userAgent?.includes("Cloudflare-Workers"));
}

const profilePictureDirectory =
  process.env.PROFILE_PICTURE_STORAGE_DIR?.trim() ||
  path.resolve(process.cwd(), "..", "..", "storage", "profile-picture");

function isCloudflareWorker(): boolean {
  return shouldUseR2MediaStorage(
    process.env.NODE_ENV,
    typeof navigator !== "undefined" ? navigator.userAgent : undefined,
  );
}

function getAreaDirectory(area: MediaArea): string {
  if (area === "logos") return logoDirectory;
  if (area === "profile-picture") return profilePictureDirectory;
  return memberPhotoDirectory;
}

function getBucket(): MediaBucket {
  const bucket = getCloudflareContext().env.R2_MEDIA_BUCKET;
  if (!bucket) {
    throw new Error("The R2_MEDIA_BUCKET binding must be configured for the API Worker.");
  }
  return bucket;
}

export function getR2MediaStorageKeys(area: MediaArea, key: string): string[] {
  const legacyKey = `${area}/${key}`;
  if (
    (area === "logos" || area === "profile-picture") &&
    isGymScopedMediaStorageKey(area, key)
  ) {
    return [key];
  }
  if ((area === "logos" || area === "profile-picture") && isSafeGymAdminMediaStorageKey(key)) {
    const separator = key.indexOf("/");
    const adminFolder = key.slice(0, separator);
    const fileName = key.slice(separator + 1);
    const folder = area === "logos" ? "logo" : "Profile Picture";
    const currentKey = `${adminFolder}/${folder}/${fileName}`;
    return currentKey === legacyKey ? [currentKey] : [currentKey, legacyKey];
  }
  return [legacyKey];
}

export async function storeMedia(
  area: MediaArea,
  key: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  if (isCloudflareWorker()) {
    const [storageKey] = getR2MediaStorageKeys(area, key);
    await getBucket().put(storageKey, bytes, { httpMetadata: { contentType } });
    return;
  }

  const directory = getAreaDirectory(area);
  const filePath = path.join(directory, key);
  await mkdir(path.dirname(filePath), { recursive: true });
  const flag =
    (area === "logos" || area === "profile-picture") && isGymScopedMediaStorageKey(area, key)
      ? "w"
      : "wx";
  await writeFile(filePath, bytes, { flag, mode: 0o600 });
}

export async function readStoredMedia(
  area: MediaArea,
  key: string,
): Promise<ArrayBuffer | null> {
  if (isCloudflareWorker()) {
    const bucket = getBucket();
    for (const storageKey of getR2MediaStorageKeys(area, key)) {
      const object = await bucket.get(storageKey);
      if (object) return object.arrayBuffer();
    }
    return null;
  }

  try {
    const file = await readFile(path.join(getAreaDirectory(area), key));
    const bytes = new Uint8Array(file.byteLength);
    bytes.set(file);
    return bytes.buffer;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return null;
    }
    throw error;
  }
}

export async function deleteStoredMedia(area: MediaArea, key: string): Promise<void> {
  if (isCloudflareWorker()) {
    const bucket = getBucket();
    for (const storageKey of getR2MediaStorageKeys(area, key)) {
      await bucket.delete(storageKey);
    }
    return;
  }

  try {
    await unlink(path.join(getAreaDirectory(area), key));
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return;
    }
    throw error;
  }
}
