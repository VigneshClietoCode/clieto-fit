import { ApiError, handleApiError, requirePrincipal, requireRoles } from "@/lib/api";
import { isSafeLogoStorageKey } from "@/lib/branding-storage";
import { db, withDatabaseRoute } from "@/lib/db";
import { readStoredMedia } from "@/lib/media-storage";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ gymId: string }> };

function contentTypeFor(name: string | null): string | null {
  if (!isSafeLogoStorageKey(name)) return null;
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".jpg")) return "image/jpeg";
  return "image/webp";
}

async function getGymBranding(_request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["PLATFORM_ADMIN", "ADMIN", "USER"]);
    const { gymId } = await context.params;
    if (principal.role !== "PLATFORM_ADMIN" && principal.gymId !== gymId) {
      throw new ApiError("You cannot access another gym's branding.", 403);
    }
    const gym = await db.gym.findUnique({
      where: { id: gymId },
      select: { logoUrl: true },
    });
    const contentType = contentTypeFor(gym?.logoUrl ?? null);
    if (!contentType || !gym?.logoUrl) {
      throw new ApiError("Logo not found.", 404);
    }
    const bytes = await readStoredMedia("logos", gym.logoUrl);
    if (!bytes) throw new ApiError("Logo not found.", 404);
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getGymBranding);
