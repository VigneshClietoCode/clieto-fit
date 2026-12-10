import { NextResponse } from "next/server";
import {
  ApiError,
  handleApiError,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";

async function getGymSubscription() {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);

    const subscription = await db.gymSubscription.findFirst({
      where: { gymId: principal.gymId },
      include: {
        plan: {
          select: {
            id: true,
            name: true,
            description: true,
            billingCycle: true,
            durationDays: true,
            amountMinor: true,
            currency: true,
            clientLimit: true,
            entitlements: {
              where: { enabled: true },
              include: { feature: { select: { name: true } } },
            },
          },
        },
        histories: {
          orderBy: { createdAt: "desc" },
          take: 20,
          select: {
            id: true,
            eventType: true,
            fromStatus: true,
            toStatus: true,
            reason: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ subscription });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getGymSubscription);
