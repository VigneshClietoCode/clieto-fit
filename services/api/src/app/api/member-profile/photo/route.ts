import { ApiError, handleApiError, requirePrincipal, requireRoles } from "@/lib/api";
import {
  createGymProfileImageStorageKey,
  imageContentTypeForFileName,
  isSafeGymAdminMediaStorageKey,
  isSafeGymProfileImageStorageKey,
} from "@/lib/branding-storage";
import { db, withDatabaseRoute } from "@/lib/db";
import { readImageUpload } from "@/lib/image-upload";
import { ensureMemberProfile } from "@/lib/member-profile";
import {
  deleteStoredMedia,
  MediaStorageConflictError,
  readStoredMedia,
  storeMedia,
  type MediaArea,
} from "@/lib/media-storage";
import { NextResponse } from "next/server";

function contentTypeFor(key: string | null): string | null {
  if (!key) return null;
  if (
    !isSafeGymProfileImageStorageKey(key) &&
    !isSafeGymAdminMediaStorageKey(key) &&
    !/^[0-9a-f-]{36}\.(png|jpe?g|webp)$/i.test(key)
  ) {
    return null;
  }
  return imageContentTypeForFileName(key.slice(key.lastIndexOf("/") + 1));
}

function areaForPhotoKey(key: string): MediaArea {
  if (isSafeGymProfileImageStorageKey(key)) return "gym-profile-images";
  return isSafeGymAdminMediaStorageKey(key) ? "profile-picture" : "member-photos";
}

async function removePhoto(key: string): Promise<void> {
  await deleteStoredMedia(areaForPhotoKey(key), key);
}

async function hasOtherImageReference(key: string, userId: string): Promise<boolean> {
  const [profile, gym] = await Promise.all([
    db.memberProfile.findFirst({
      where: { profilePhotoKey: key, userId: { not: userId } },
      select: { id: true },
    }),
    db.gym.findFirst({
      where: { logoUrl: key },
      select: { id: true },
    }),
  ]);
  return Boolean(profile || gym);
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
    if (
      principal.role !== "USER" &&
      principal.role !== "ADMIN" &&
      principal.role !== "TRAINER"
    ) {
      throw new ApiError("You do not have permission to upload a profile photo.", 403);
    }
    if (!principal.gymCode) throw new ApiError("Gym access is required.", 403);
    const image = await readImageUpload(request, "photo", "Profile photo");
    const { profile } = await ensureMemberProfile(principal.id);
    const key = createGymProfileImageStorageKey(principal.gymCode, principal.role, image.fileName);
    if (await hasOtherImageReference(key, principal.id)) {
      throw new ApiError("That filename is already in use. Choose a different filename.", 409);
    }
    const area: MediaArea = "gym-profile-images";
    const previousKey = profile.profilePhotoKey;
    const replaceExisting = previousKey === key;
    const previousImage = replaceExisting ? await readStoredMedia(area, key) : null;
    await storeMedia(area, key, image.bytes, image.contentType, { replaceExisting });
    try {
      const update = await db.memberProfile.updateMany({
        where: { userId: principal.id, profilePhotoKey: previousKey },
        data: { profilePhotoKey: key },
      });
      if (update.count !== 1) {
        throw new ApiError("The profile photo changed during upload. Please retry.", 409);
      }
    } catch (error) {
      if (previousKey !== key) {
        try {
          const current = await db.memberProfile.findUnique({
            where: { userId: principal.id },
            select: { profilePhotoKey: true },
          });
          if (current?.profilePhotoKey !== key && !(await hasOtherImageReference(key, principal.id))) {
            await removePhoto(key);
          }
        } catch {
          console.error(JSON.stringify({ event: "member_photo_upload_cleanup_failed" }));
        }
      } else if (previousImage) {
        try {
          await storeMedia(
            area,
            key,
            new Uint8Array(previousImage),
            contentTypeFor(key) ?? "application/octet-stream",
            { replaceExisting: true },
          );
        } catch {
          console.error(JSON.stringify({ event: "member_photo_upload_restore_failed" }));
        }
      }
      throw error;
    }
    let warning: string | undefined;
    if (previousKey && previousKey !== key && contentTypeFor(previousKey)) {
      try {
        if (!(await hasOtherImageReference(previousKey, principal.id))) {
          await removePhoto(previousKey);
        }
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
    if (error instanceof MediaStorageConflictError) {
      return handleApiError(new ApiError(error.message, 409));
    }
    return handleApiError(error);
  }
}

async function removeProfilePhoto() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["USER", "ADMIN", "TRAINER"]);
    const { profile } = await ensureMemberProfile(principal.id);
    const previousKey = profile.profilePhotoKey;
    if (!previousKey) return NextResponse.json({ ok: true });
    const validPreviousKey = contentTypeFor(previousKey) !== null;
    const shared = validPreviousKey
      ? await hasOtherImageReference(previousKey, principal.id)
      : false;
    const area = areaForPhotoKey(previousKey);
    const previousImage =
      validPreviousKey && !shared
        ? await readStoredMedia(area, previousKey)
        : null;
    const update = await db.memberProfile.updateMany({
      where: { userId: principal.id, profilePhotoKey: previousKey },
      data: { profilePhotoKey: null },
    });
    if (update.count !== 1) {
      throw new ApiError("The profile photo changed during removal. Refresh and try again.", 409);
    }
    if (validPreviousKey && !shared) {
      try {
        await removePhoto(previousKey);
      } catch {
        console.error(JSON.stringify({ event: "member_photo_remove_cleanup_failed" }));
        let previousImageRestored = false;
        if (previousImage) {
          try {
            await storeMedia(
              area,
              previousKey,
              new Uint8Array(previousImage),
              contentTypeFor(previousKey) ?? "application/octet-stream",
            );
          } catch (restoreError) {
            if (!(restoreError instanceof MediaStorageConflictError)) {
              console.error(JSON.stringify({ event: "member_photo_remove_restore_failed" }));
            }
          }
          const currentImage = await readStoredMedia(area, previousKey);
          previousImageRestored =
            currentImage !== null &&
            Buffer.from(currentImage).equals(Buffer.from(previousImage));
        }
        if (previousImageRestored && !(await hasOtherImageReference(previousKey, principal.id))) {
          const restoreReference = await db.memberProfile.updateMany({
            where: { userId: principal.id, profilePhotoKey: null },
            data: { profilePhotoKey: previousKey },
          });
          if (restoreReference.count !== 1) {
            console.error(JSON.stringify({ event: "member_photo_remove_restore_reference_failed" }));
          }
        }
        throw new ApiError("The profile photo could not be removed from storage. Please retry.", 503);
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof MediaStorageConflictError) {
      return handleApiError(new ApiError(error.message, 409));
    }
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getProfilePhoto);
export const PUT = withDatabaseRoute(uploadProfilePhoto);
export const DELETE = withDatabaseRoute(removeProfilePhoto);
