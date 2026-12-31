import bcrypt from "bcryptjs";
import { z } from "zod";
import {
  ApiError,
  handleApiError,
  readJson,
  requirePrincipal,
  requireRoles,
} from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { nextGymAccountCode } from "@/lib/account-ids";
import {
  assertWelcomeEmailConfigured,
  EmailConfigurationError,
  EmailDeliveryError,
  sendMemberWelcomeEmail,
  sendTrainerWelcomeEmail,
} from "@/lib/email";
import { isValidLocalDate, localDateForTimeZone } from "@/lib/policies";
import { contactPhoneSchema } from "@/lib/validation";
import { assertUniqueMemberPlanTitle } from "@/lib/plan-duplicates";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ resource: string }> };
type Resource =
  | "members"
  | "trainers"
  | "training"
  | "diets"
  | "attendance"
  | "fees"
  | "payments"
  | "offers"
  | "equipment";

const resourceNames = new Set<Resource>([
  "members",
  "trainers",
  "training",
  "diets",
  "attendance",
  "fees",
  "payments",
  "offers",
  "equipment",
]);

function parseResource(value: string): Resource {
  if (!resourceNames.has(value as Resource)) {
    throw new ApiError("Resource not found.", 404);
  }
  return value as Resource;
}

function requireGymId(principal: { gymId: string | null }): string {
  if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
  return principal.gymId;
}

async function assertMemberInGym(memberId: string, gymId: string, trainerId?: string) {
  const member = await db.user.findFirst({
    where: {
      id: memberId,
      gymId,
      role: "USER",
      status: "ACTIVE",
      ...(trainerId ? { assignedTrainerId: trainerId } : {}),
    },
    select: { id: true, feeId: true, fee: { select: { amountCents: true } } },
  });
  if (!member) {
    throw new ApiError(
      trainerId ? "Member is not assigned to you." : "Member not found in this gym.",
      404,
    );
  }
  return member;
}

async function assertTrainerInGym(trainerId: string, gymId: string) {
  const trainer = await db.user.findFirst({
    where: { id: trainerId, gymId, role: "TRAINER", status: "ACTIVE" },
    select: { id: true },
  });
  if (!trainer) throw new ApiError("Active trainer not found in this gym.", 404);
  return trainer;
}

type AttendanceDateRange = { from: string; to: string };

async function listResource(
  resource: Resource,
  principal: Awaited<ReturnType<typeof requirePrincipal>>,
  attendanceRange?: AttendanceDateRange,
) {
  const gymId = requireGymId(principal);
  const isAdmin = principal.role === "ADMIN";
  const isTrainer = principal.role === "TRAINER";

  if (isTrainer && !["members", "fees", "training", "diets"].includes(resource)) {
    throw new ApiError("You cannot access this resource.", 403);
  }

  if (resource === "members" && isAdmin) {
    return db.user.findMany({
      where: { gymId, role: "USER" },
      select: {
        id: true,
        name: true,
        memberCode: true,
        email: true,
        status: true,
        feeId: true,
        createdAt: true,
        fee: { select: { id: true, name: true, amountCents: true } },
      },
      orderBy: { name: "asc" },
    });
  }
  if (resource === "members" && isTrainer) {
    return db.user.findMany({
      where: { gymId, role: "USER", status: "ACTIVE", assignedTrainerId: principal.id },
      select: { id: true, name: true, memberCode: true },
      orderBy: { name: "asc" },
    });
  }
  if (resource === "members") throw new ApiError("You cannot access member accounts.", 403);
  if (resource === "trainers" && isAdmin) {
    return db.user.findMany({
      where: { gymId, role: "TRAINER" },
      select: {
        id: true,
        name: true,
        trainerCode: true,
        email: true,
        phone: true,
        status: true,
        createdAt: true,
      },
      orderBy: { name: "asc" },
    });
  }
  if (resource === "trainers") throw new ApiError("You cannot access trainer accounts.", 403);

  if (resource === "training") {
    return db.trainingPlan.findMany({
      where: isAdmin
        ? { gymId }
        : isTrainer
          ? {
              gymId,
              member: { is: { assignedTrainerId: principal.id } },
              OR: [
                { trainerId: principal.id },
                { trainerId: null, createdById: principal.id },
              ],
            }
          : { gymId, memberId: principal.id },
      include: {
        member: { select: { id: true, name: true } },
        trainer: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: "desc" },
    });
  }
  if (resource === "diets") {
    return db.dietPlan.findMany({
      where: isAdmin
        ? { gymId }
        : isTrainer
          ? { gymId, trainerId: principal.id, member: { is: { assignedTrainerId: principal.id } } }
          : { gymId, memberId: principal.id },
      include: isAdmin || isTrainer
        ? {
            member: { select: { id: true, name: true } },
            trainer: { select: { id: true, name: true } },
          }
        : undefined,
      orderBy: { updatedAt: "desc" },
    });
  }
  if (resource === "attendance") {
    return db.attendance.findMany({
      where: isAdmin
        ? { gymId, ...(attendanceRange ? { localDate: { gte: attendanceRange.from, lte: attendanceRange.to } } : {}) }
        : { gymId, userId: principal.id },
      include: isAdmin
        ? { user: { select: { id: true, name: true, memberCode: true } } }
        : undefined,
      orderBy: { checkedAt: "desc" },
      take: 200,
    });
  }
  if (resource === "fees") {
    if (!isAdmin && !isTrainer) {
      throw new ApiError("You cannot access this resource.", 403);
    }
    return db.feeStructure.findMany({
      where: isAdmin
        ? { gymId }
        : isTrainer
          ? { gymId, active: true }
          : { id: principal.feeId ?? "__unassigned__", gymId, active: true },
      orderBy: { amountCents: "asc" },
    });
  }
  if (resource === "payments") {
    return db.payment.findMany({
      where: isAdmin ? { gymId } : { gymId, memberId: principal.id },
      include: isAdmin
        ? {
            member: { select: { id: true, name: true } },
            fee: { select: { id: true, name: true } },
          }
        : undefined,
      orderBy: [{ billingMonth: "desc" }, { recordedAt: "desc" }],
      take: 500,
    });
  }
  if (resource === "offers") {
    const now = new Date();
    return db.offer.findMany({
      where: {
        gymId,
        ...(isAdmin
          ? {}
          : {
              enabled: true,
              AND: [
                { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
                { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
              ],
            }),
      },
      orderBy: { createdAt: "desc" },
    });
  }
  return db.equipment.findMany({ where: { gymId }, orderBy: { name: "asc" } });
}

const memberSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128),
  phone: contactPhoneSchema.nullable().optional(),
  feeId: z.string().cuid().nullable().optional(),
});
const trainerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128),
  phone: contactPhoneSchema.nullable().optional(),
});
const assignedPlanSchema = z.object({
  title: z.string().trim().min(2).max(120),
  details: z.string().trim().min(1).max(10000),
  memberId: z.string().cuid(),
});
const trainingPlanSchema = assignedPlanSchema.extend({
  trainerId: z.string().cuid().optional(),
  schedule: z.string().trim().max(5000).default(""),
});
const dietPlanSchema = assignedPlanSchema.extend({
  trainerId: z.string().cuid().nullable().optional(),
});
const feeSchema = z.object({
  name: z.string().trim().min(2).max(100),
  amountCents: z.number().int().positive().max(100_000_000),
  description: z.string().trim().max(2000).default(""),
});
const paymentSchema = z.object({
  memberId: z.string().cuid(),
  billingMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  amountCents: z.number().int().nonnegative().max(100_000_000),
  status: z.enum(["PAID", "PARTIAL", "OVERDUE", "REFUNDED"]),
  dueAt: z.coerce.date().nullable().optional(),
});
const offerSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(4000).default(""),
  enabled: z.boolean().default(false),
  startsAt: z.coerce.date().nullable().optional(),
  endsAt: z.coerce.date().nullable().optional(),
});
const equipmentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).default(""),
});

async function getRecords(request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER", "USER"]);
    const resource = parseResource((await context.params).resource);
    let attendanceRange: AttendanceDateRange | undefined;
    if (resource === "attendance" && principal.role === "ADMIN") {
      const searchParams = new URL(request.url).searchParams;
      const from = searchParams.get("from");
      const to = searchParams.get("to");
      if (from !== null || to !== null) {
        const today = localDateForTimeZone(
          new Date(),
          principal.gymTimezone ?? DEFAULT_TIME_ZONE,
        );
        if (
          !from ||
          !to ||
          !isValidLocalDate(from) ||
          !isValidLocalDate(to) ||
          from > to ||
          to > today
        ) {
          throw new ApiError("Choose a valid attendance date range.", 400);
        }
        attendanceRange = { from, to };
      }
    }
    return NextResponse.json({
      records: await listResource(resource, principal, attendanceRange),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function createRecord(request: Request, context: RouteContext) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN", "TRAINER", "USER"]);
    const resource = parseResource((await context.params).resource);
    const gymId = requireGymId(principal);
    const body = await readJson(request);
    let record: unknown;
    let emailSent: boolean | undefined;

    if (resource === "attendance") {
      throw new ApiError("Use the authenticated attendance workflow to record a visit.", 400);
    } else {
      if (resource === "members") {
        requireRoles(principal, ["ADMIN", "TRAINER"]);
        const input = memberSchema.parse(body);
        if (input.feeId) {
          const fee = await db.feeStructure.findFirst({
            where: { id: input.feeId, gymId },
            select: { id: true },
          });
          if (!fee) throw new ApiError("Fee structure not found in this gym.", 404);
        }
        try {
          assertWelcomeEmailConfigured();
        } catch (error) {
          if (!(error instanceof EmailConfigurationError)) throw error;
          throw new ApiError(
            "Member email delivery is not configured. Configure RESEND_API_KEY, RESEND_FROM_EMAIL, and APP_URL.",
            503,
          );
        }
        const member = await db.$transaction(async (transaction) => {
          const memberCode = await nextGymAccountCode(transaction, gymId, "MEMBER");
          return transaction.user.create({
            data: {
              name: input.name,
              email: input.email,
              username: input.email,
              phone: input.phone ?? null,
              passwordHash: await bcrypt.hash(input.password, 12),
              role: "USER",
              gymId,
              memberCode,
              feeId: input.feeId ?? null,
            },
            select: {
              id: true,
              name: true,
              email: true,
              status: true,
              feeId: true,
              memberCode: true,
            },
          });
        });
        record = member;
        try {
          await sendMemberWelcomeEmail({
            name: input.name,
            email: input.email,
            password: input.password,
          });
          emailSent = true;
        } catch (error) {
          if (!(error instanceof EmailDeliveryError || error instanceof EmailConfigurationError)) {
            throw error;
          }
          console.error(JSON.stringify({
            event: "member_welcome_email_failed",
            userId: member.id,
            status: error instanceof EmailDeliveryError ? error.status : undefined,
          }));
          emailSent = false;
        }
      } else if (resource === "training" || resource === "diets") {
        requireRoles(principal, ["ADMIN", "TRAINER"]);
        if (resource === "training") {
          const input = trainingPlanSchema.parse(body);
          const trainerId = principal.role === "TRAINER" ? principal.id : input.trainerId;
          if (!trainerId) throw new ApiError("Assign this training plan to a trainer.", 400);
          await assertMemberInGym(
            input.memberId,
            gymId,
            principal.role === "TRAINER" ? principal.id : undefined,
          );
          await assertTrainerInGym(trainerId, gymId);
          await assertUniqueMemberPlanTitle("training", gymId, input.memberId, input.title);
          record = await db.trainingPlan.create({
            data: {
              title: input.title,
              details: input.details,
              schedule: input.schedule,
              memberId: input.memberId,
              trainerId,
              gymId,
              createdById: principal.id,
            },
            include: {
              member: { select: { id: true, name: true } },
              trainer: { select: { id: true, name: true } },
            },
          });
        } else {
          const input = dietPlanSchema.parse(body);
          const trainerId = principal.role === "TRAINER" ? principal.id : input.trainerId;
          await assertMemberInGym(
            input.memberId,
            gymId,
            principal.role === "TRAINER" ? principal.id : undefined,
          );
          if (trainerId) await assertTrainerInGym(trainerId, gymId);
          await assertUniqueMemberPlanTitle("diets", gymId, input.memberId, input.title);
          record = await db.dietPlan.create({
            data: { ...input, trainerId, gymId, createdById: principal.id },
            include: {
              member: { select: { id: true, name: true } },
              trainer: { select: { id: true, name: true } },
            },
          });
        }
      } else if (resource === "fees") {
        requireRoles(principal, ["ADMIN"]);
        record = await db.feeStructure.create({
          data: { ...feeSchema.parse(body), gymId },
        });
      } else if (resource === "payments") {
        requireRoles(principal, ["ADMIN"]);
        const input = paymentSchema.parse(body);
        const member = await assertMemberInGym(input.memberId, gymId);
        const fee = member.feeId
          ? await db.feeStructure.findFirst({
              where: { id: member.feeId, gymId, active: true },
              select: { id: true, amountCents: true },
            })
          : null;
        if (!fee) throw new ApiError("Assign an active fee to this member first.", 400);
        if (input.status === "PAID" && input.amountCents < fee.amountCents) {
          throw new ApiError("A paid record must cover the full monthly fee.", 400);
        }
        record = await db.payment.create({
          data: {
            ...input,
            dueAt: input.dueAt ?? null,
            gymId,
            feeId: fee.id,
            expectedCents: fee.amountCents,
          },
        });
      } else if (resource === "offers") {
        requireRoles(principal, ["ADMIN"]);
        const input = offerSchema.parse(body);
        if (input.startsAt && input.endsAt && input.endsAt < input.startsAt) {
          throw new ApiError("Offer end date must be after its start date.", 400);
        }
        record = await db.offer.create({
          data: { ...input, startsAt: input.startsAt ?? null, endsAt: input.endsAt ?? null, gymId },
        });
      } else if (resource === "equipment") {
        requireRoles(principal, ["ADMIN"]);
        record = await db.equipment.create({
          data: { ...equipmentSchema.parse(body), gymId },
        });
      } else if (resource === "trainers") {
        requireRoles(principal, ["ADMIN"]);
        const input = trainerSchema.parse(body);
        try {
          assertWelcomeEmailConfigured();
        } catch (error) {
          if (!(error instanceof EmailConfigurationError)) throw error;
          throw new ApiError(
            "Trainer email delivery is not configured. Configure RESEND_API_KEY, RESEND_FROM_EMAIL, and APP_URL.",
            503,
          );
        }
        const trainer = await db.$transaction(async (transaction) => {
          const trainerCode = await nextGymAccountCode(transaction, gymId, "TRAINER");
          return transaction.user.create({
            data: {
              name: input.name,
              email: input.email,
              username: input.email,
              phone: input.phone ?? null,
              passwordHash: await bcrypt.hash(input.password, 12),
              role: "TRAINER",
              gymId,
              trainerCode,
            },
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              status: true,
              trainerCode: true,
            },
          });
        });
        record = trainer;
        try {
          await sendTrainerWelcomeEmail({
            name: input.name,
            email: input.email,
            password: input.password,
          });
          emailSent = true;
        } catch (error) {
          if (!(error instanceof EmailDeliveryError || error instanceof EmailConfigurationError)) {
            throw error;
          }
          console.error(JSON.stringify({
            event: "trainer_welcome_email_failed",
            userId: trainer.id,
            status: error instanceof EmailDeliveryError ? error.status : undefined,
          }));
          emailSent = false;
        }
      } else {
        throw new ApiError("This resource cannot be created.", 400);
      }
    }

    return NextResponse.json(
      { record, ...(["members", "trainers"].includes(resource) ? { emailSent } : {}) },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getRecords);
export const POST = withDatabaseRoute(createRecord);
