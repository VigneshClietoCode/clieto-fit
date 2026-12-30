import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";

type PlanModule = "training" | "diets";

export async function assertUniqueMemberPlanTitle(
  module: PlanModule,
  gymId: string,
  memberId: string,
  title: string,
  excludeId?: string,
) {
  const where = {
    gymId,
    memberId,
    title: { equals: title.trim(), mode: "insensitive" as const },
    ...(excludeId ? { id: { not: excludeId } } : {}),
  };
  const duplicate = module === "training"
    ? await db.trainingPlan.findFirst({ where, select: { id: true } })
    : await db.dietPlan.findFirst({ where, select: { id: true } });

  if (duplicate) {
    const planName = module === "training" ? "training" : "diet";
    throw new ApiError(`A ${planName} plan with this title is already assigned to this member.`, 409);
  }
}
