import { randomUUID } from "node:crypto";
import { ApiError, handleApiError, requirePrincipal, requireRoles } from "@/lib/api";
import { createGymAdminMediaStorageKey, isSafeGymAdminMediaStorageKey } from "@/lib/branding-storage";
import { db, withDatabaseRoute } from "@/lib/db";
import { ensureMemberProfile } from "@/lib/member-profile";
import { deleteStoredMedia, readStoredMedia, storeMedia } from "@/lib/media-storage";
import { NextResponse } from "next/server";

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_PHOTO_BYTES + 64 * 1024;

function detectImage(bytes: Buffer): { extension: string; contentType: string } | null {
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) return { extension: "png", contentType: "image/png" };
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) {
    return { extension: "jpg", contentType: "image/jpeg" };
  }
  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) return { extension: "webp", contentType: "image/webp" };
  return null;
}

function contentTypeFor(key: string | null): string | null {
  if (!key) return null;
  const fileName = isSafeGymAdminMediaStorageKey(key) ? key.slice(key.lastIndexOf("/") + 1) : key;
  if (!/^(?:[0-9a-f-]{36}|profile_pic)\.(png|jpg|webp)$/.test(fileName)) return null;
  if (fileName.endsWith(".png")) return "image/png";
  if (fileName.endsWith(".jpg")) return "image/jpeg";
  return "image/webp";
}

function areaForPhotoKey(key: string): "member-photos" | "profile-picture" {
  return isSafeGymAdminMediaStorageKey(key) ? "profile-picture" : "member-photos";
}

async function removePhoto(key: string): Promise<void> {
  await deleteStoredMedia(areaForPhotoKey(key), key);
}

async function readPhotoForm(request: Request): Promise<FormData> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_BYTES) {
    throw new ApiError("Profile photo must not exceed 2 MB.", 413);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError("Choose a PNG, JPEG, or WebP profile photo.", 400);
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_MULTIPART_BYTES) {
        await reader.cancel();
        throw new ApiError("Profile photo must not exceed 2 MB.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return await new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: Buffer.concat(chunks),
    }).formData();
  } catch {
    throw new ApiError("Choose a PNG, JPEG, or WebP profile photo.", 400);
  }
}

async function photoOwner(userId: string | null) {
  const principal = await requirePrincipal();
  if (principal.role === "USER" || principal.role === "TRAINER") {
    if (userId && userId !== principal.id) {
      throw new ApiError("You cannot access another member's profile photo.", 403);
    }
    return { ...(await ensureMemberProfile(principal.id)), principal };
  }
  requireRoles(principal, ["ADMIN"]);
  if (!userId || userId === principal.id) {
    return { ...(await ensureMemberProfile(principal.id)), principal };
  }
  if (!userId || !principal.gymId) throw new ApiError("Member access is required.", 403);
  const member = await db.user.findFirst({
    where: { id: userId, gymId: principal.gymId, role: "USER" },
    select: { id: true },
  });
  if (!member) throw new ApiError("Member not found.", 404);
  return { ...(await ensureMemberProfile(member.id)), principal };
}

async function getProfilePhoto(request: Request) {
  try {
    const userId = new URL(request.url).searchParams.get("userId");
    const { profile, principal } = await photoOwner(userId);
    const contentType = contentTypeFor(profile.profilePhotoKey);
    if (!contentType || !profile.profilePhotoKey) throw new ApiError("Profile photo not found.", 404);
    const bytes = await readStoredMedia(areaForPhotoKey(profile.profilePhotoKey), profile.profilePhotoKey);
    if (!bytes) throw new ApiError("Profile photo not found.", 404);
    if (principal.role === "ADMIN" && userId !== principal.id) {
      await db.auditLog.create({
        data: {
          actorId: principal.id,
          action: "member.profile_photo.viewed",
          entityType: "MemberProfile",
          entityId: profile.id,
        },
      });
    }
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function uploadProfilePhoto(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER", "ADMIN", "TRAINER"]);
    const form = await readPhotoForm(request);
    const uploaded = form.get("photo");
    if (!uploaded || typeof uploaded === "string") {
      throw new ApiError("Choose a PNG, JPEG, or WebP profile photo.", 400);
    }
    if (uploaded.size === 0 || uploaded.size > MAX_PHOTO_BYTES) {
      throw new ApiError("Profile photo must be between 1 byte and 2 MB.", 400);
    }
    const bytes = Buffer.from(await uploaded.arrayBuffer());
    const image = detectImage(bytes);
    if (!image) throw new ApiError("Only valid PNG, JPEG, and WebP files are accepted.", 400);

    const fileName = `${randomUUID()}.${image.extension}`;
    const isGymAdmin = principal.role === "ADMIN";
    let key = fileName;
    if (isGymAdmin) {
      if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
      key = createGymAdminMediaStorageKey(principal.gymId, fileName);
    }
    const area = isGymAdmin ? "profile-picture" : "member-photos";
    await storeMedia(area, key, bytes, image.contentType);
    const { profile } = await ensureMemberProfile(principal.id);
    try {
      await db.memberProfile.update({
        where: { userId: principal.id },
        data: { profilePhotoKey: key },
      });
    } catch (error) {
      if (profile.profilePhotoKey !== key) {
        try {
          await removePhoto(key);
        } catch {
          console.error(JSON.stringify({ event: "member_photo_upload_cleanup_failed" }));
        }
      }
      throw error;
    }
    let warning: string | undefined;
    if (profile.profilePhotoKey && contentTypeFor(profile.profilePhotoKey)) {
      try {
        await removePhoto(profile.profilePhotoKey);
      } catch {
        console.error(JSON.stringify({ event: "member_photo_old_file_cleanup_failed" }));
        warning = "Profile updated, but the previous photo could not be removed from storage.";
      }
    }
    return NextResponse.json({
      profilePhotoUrl: `/api/member-profile/photo?v=${Date.now()}`,
      ...(warning ? { warning } : {}),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function removeProfilePhoto() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER", "ADMIN", "TRAINER"]);
    const { profile } = await ensureMemberProfile(principal.id);
    const previousKey = profile.profilePhotoKey;
    await db.memberProfile.update({
      where: { userId: principal.id },
      data: { profilePhotoKey: null },
    });
    let warning: string | undefined;
    if (previousKey && contentTypeFor(previousKey)) {
      try {
        await removePhoto(previousKey);
      } catch {
        console.error(JSON.stringify({ event: "member_photo_remove_cleanup_failed" }));
        warning = "Photo was removed from your profile, but its file could not be removed from storage.";
      }
    }
    return NextResponse.json({ ok: true, ...(warning ? { warning } : {}) });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getProfilePhoto);
export const PUT = withDatabaseRoute(uploadProfilePhoto);
export const DELETE = withDatabaseRoute(removeProfilePhoto);
