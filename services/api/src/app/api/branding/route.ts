import {
  ApiError,
  handleApiError,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import {
  createGymLogoStorageKey,
  imageContentTypeForFileName,
  isSafeLogoStorageKey,
} from "@/lib/branding-storage";
import {
  deleteStoredMedia,
  MediaStorageConflictError,
  readStoredMedia,
  storeMedia,
} from "@/lib/media-storage";
import { readImageUpload } from "@/lib/image-upload";
import { NextResponse } from "next/server";

async function removeFile(fileName: string): Promise<void> {
  await deleteStoredMedia("logos", fileName);
}

async function hasOtherImageReference(key: string, gymId: string): Promise<boolean> {
  const [otherGym, profile] = await Promise.all([
    db.gym.findFirst({
      where: { logoUrl: key, id: { not: gymId } },
      select: { id: true },
    }),
    db.memberProfile.findFirst({
      where: { profilePhotoKey: key },
      select: { id: true },
    }),
  ]);
  return Boolean(otherGym || profile);
}

function contentTypeForKey(key: string): string {
  const fileName = key.slice(key.lastIndexOf("/") + 1);
  return imageContentTypeForFileName(fileName) ?? "application/octet-stream";
}

async function uploadBranding(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const image = await readImageUpload(request, "logo", "Logo");
    const gym = await db.gym.findUnique({
      where: { id: principal.gymId },
      select: { code: true, logoUrl: true },
    });
    if (!gym) throw new ApiError("Gym not found.", 404);
    const storageKey = createGymLogoStorageKey(gym.code, image.fileName);
    if (await hasOtherImageReference(storageKey, principal.gymId)) {
      throw new ApiError("That filename is already in use. Choose a different filename.", 409);
    }
    const previousImage =
      gym.logoUrl === storageKey ? await readStoredMedia("logos", storageKey) : null;
    await storeMedia("logos", storageKey, image.bytes, image.contentType, {
      replaceExisting: gym.logoUrl === storageKey,
    });
    try {
      const update = await db.gym.updateMany({
        where: { id: principal.gymId, logoUrl: gym.logoUrl },
        data: { logoUrl: storageKey },
      });
      if (update.count !== 1) {
        throw new ApiError("The gym logo changed during upload. Please retry.", 409);
      }
    } catch (error) {
      if (gym.logoUrl !== storageKey) {
        try {
          const current = await db.gym.findUnique({
            where: { id: principal.gymId },
            select: { logoUrl: true },
          });
          if (
            current?.logoUrl !== storageKey &&
            !(await hasOtherImageReference(storageKey, principal.gymId))
          ) {
            await removeFile(storageKey);
          }
        } catch {
          console.error(JSON.stringify({ event: "branding_upload_cleanup_failed" }));
        }
      } else if (previousImage) {
        try {
          await storeMedia(
            "logos",
            storageKey,
            new Uint8Array(previousImage),
            contentTypeForKey(storageKey),
            { replaceExisting: true },
          );
        } catch {
          console.error(JSON.stringify({ event: "branding_upload_restore_failed" }));
        }
      }
      throw error;
    }
    let warning: string | undefined;
    if (isSafeLogoStorageKey(gym.logoUrl) && gym.logoUrl !== storageKey) {
      try {
        if (!(await hasOtherImageReference(gym.logoUrl, principal.gymId))) {
          await removeFile(gym.logoUrl);
        }
      } catch {
        console.error(JSON.stringify({ event: "branding_old_file_cleanup_failed" }));
        warning = "The new logo was saved, but an older image could not be removed.";
      }
    }
    return NextResponse.json({
      logoUrl: `/api/branding/${principal.gymId}?v=${Date.now()}`,
      ...(warning ? { warning } : {}),
    });
  } catch (error) {
    if (error instanceof MediaStorageConflictError) {
      return handleApiError(new ApiError(error.message, 409));
    }
    return handleApiError(error);
  }
}

async function removeBranding() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const gym = await db.gym.findUnique({
      where: { id: principal.gymId },
      select: { logoUrl: true },
    });
    if (!gym) throw new ApiError("Gym not found.", 404);
    const previousKey = gym.logoUrl;
    const shared = previousKey
      ? await hasOtherImageReference(previousKey, principal.gymId)
      : false;
    const previousImage =
      previousKey && !shared && isSafeLogoStorageKey(previousKey)
        ? await readStoredMedia("logos", previousKey)
        : null;
    const update = await db.gym.updateMany({
      where: { id: principal.gymId, logoUrl: previousKey },
      data: { logoUrl: null },
    });
    if (update.count !== 1) {
      throw new ApiError("The logo changed during removal. Refresh and try again.", 409);
    }
    if (previousKey && !shared && isSafeLogoStorageKey(previousKey)) {
      try {
        await removeFile(previousKey);
      } catch {
        console.error(JSON.stringify({ event: "branding_remove_cleanup_failed" }));
        let previousImageRestored = false;
        if (previousImage) {
          try {
            await storeMedia(
              "logos",
              previousKey,
              new Uint8Array(previousImage),
              contentTypeForKey(previousKey),
            );
            previousImageRestored = true;
          } catch (restoreError) {
            if (!(restoreError instanceof MediaStorageConflictError)) {
              console.error(JSON.stringify({ event: "branding_remove_restore_failed" }));
            }
            const currentImage = await readStoredMedia("logos", previousKey);
            previousImageRestored =
              currentImage !== null &&
              Buffer.from(currentImage).equals(Buffer.from(previousImage));
          }
        }
        if (previousImageRestored) {
          const restoreReference = await db.gym.updateMany({
            where: { id: principal.gymId, logoUrl: null },
            data: { logoUrl: previousKey },
          });
          if (restoreReference.count !== 1) {
            console.error(JSON.stringify({ event: "branding_remove_restore_reference_failed" }));
          }
        }
        throw new ApiError("The logo could not be removed from storage. Please retry.", 503);
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export const PUT = withDatabaseRoute(uploadBranding);
export const DELETE = withDatabaseRoute(removeBranding);
