import type { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api";

export type GymAccountCategory = "MEMBER" | "TRAINER";

export function gymCodePrefix(name: string): string {
  const letters = name.toUpperCase().match(/[A-Z]/g) ?? [];
  return `GYM-${letters.slice(0, 2).join("").padEnd(2, "X")}`;
}

export function formatGymCode(prefix: string, number: bigint): string {
  return number === BigInt(1)
    ? prefix
    : `${prefix}-${(number - BigInt(1)).toString().padStart(2, "0")}`;
}

export function formatGymAccountCode(
  gymCode: string,
  category: GymAccountCategory,
  number: bigint,
): string {
  const type = category === "MEMBER" ? "MEM" : "TRN";
  return `${gymCode}-${type}-${number.toString().padStart(4, "0")}`;
}

export async function nextGymCode(
  transaction: Prisma.TransactionClient,
  name: string,
): Promise<string> {
  const prefix = gymCodePrefix(name);
  const sequence = await transaction.gymCodeSequence.upsert({
    where: { prefix },
    create: { prefix, lastNumber: BigInt(1) },
    update: { lastNumber: { increment: BigInt(1) } },
    select: { lastNumber: true },
  });
  return formatGymCode(prefix, sequence.lastNumber);
}

export async function nextGymAccountCode(
  transaction: Prisma.TransactionClient,
  gymId: string,
  category: GymAccountCategory,
): Promise<string> {
  const gym = await transaction.gym.findUnique({
    where: { id: gymId },
    select: { code: true },
  });
  if (!gym) throw new ApiError("Gym not found.", 404);

  const sequence = await transaction.gymAccountSequence.upsert({
    where: { gymId_category: { gymId, category } },
    create: { gymId, category, lastNumber: BigInt(1) },
    update: { lastNumber: { increment: BigInt(1) } },
    select: { lastNumber: true },
  });
  return formatGymAccountCode(gym.code, category, sequence.lastNumber);
}
