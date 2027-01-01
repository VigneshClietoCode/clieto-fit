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
import {
  buildPaymentHistory,
  hasDuplicatePaymentReference,
} from "@/lib/payment-history";
import {
  addDays,
  calculateGymMembershipCharge,
  calculatePaymentInstallment,
  generateInvoiceNumber,
} from "@/lib/subscriptions";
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
        clientSubscriptions: {
          where: { status: { in: ["TRIAL", "PENDING", "ACTIVE", "PAST_DUE", "GRACE_PERIOD", "EXPIRED"] } },
          orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
          take: 1,
          select: {
            id: true,
            status: true,
            expectedAmountMinor: true,
            plan: {
              select: {
                id: true,
                name: true,
                amountMinor: true,
                promotionalAmountMinor: true,
                joiningFeeMinor: true,
                taxPercentMinor: true,
                currency: true,
              },
            },
          },
        },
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
    const [feePayments, transactions] = await Promise.all([
      db.payment.findMany({
        where: isAdmin ? { gymId } : { gymId, memberId: principal.id },
        include: {
          member: { select: { id: true, name: true, memberCode: true, email: true, phone: true } },
          fee: { select: { id: true, name: true } },
        },
        orderBy: [{ billingMonth: "desc" }, { recordedAt: "desc" }],
        take: 500,
      }),
      db.paymentTransaction.findMany({
        where: {
          billingLevel: "GYM_CLIENT",
          gymId,
          ...(isAdmin ? {} : { memberId: principal.id }),
          status: { in: ["PAID", "REFUNDED"] },
        },
        include: {
          member: { select: { id: true, name: true, memberCode: true, email: true, phone: true } },
          clientSubscription: {
            select: {
              expectedAmountMinor: true,
              plan: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ confirmedAt: "desc" }, { createdAt: "desc" }],
        take: 1000,
      }),
    ]);
    return buildPaymentHistory(feePayments, transactions);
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
  amountCents: z.number().int().positive().max(100_000_000),
  paymentType: z.enum(["FULL", "PARTIAL"]).default("FULL"),
  paymentMethod: z.string().trim().min(1).max(40).default("CASH"),
  transactionRef: z.string().trim().max(200).nullable().optional(),
  dueAt: z.coerce.date().nullable().optional(),
});
const offerSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(4000).default(""),
  enabled: z.boolean().default(true),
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
        const recordedAt = new Date();

        const result = await db.$transaction(async (transaction) => {
          const lockedMembers = await transaction.$queryRaw<Array<{ id: string; feeId: string | null }>>`
            SELECT "id", "feeId"
            FROM "User"
            WHERE "id" = ${input.memberId}
              AND "gymId" = ${gymId}
              AND "role" = 'USER'
              AND "status" = 'ACTIVE'
            FOR UPDATE
          `;
          const member = lockedMembers[0];
          if (!member) throw new ApiError("Member not found in this gym.", 404);

          const subscription = await transaction.clientSubscription.findFirst({
            where: {
              gymId,
              memberId: member.id,
              status: { in: ["TRIAL", "PENDING", "ACTIVE", "PAST_DUE", "GRACE_PERIOD", "EXPIRED"] },
            },
            include: {
              plan: {
                select: {
                  id: true,
                  name: true,
                  amountMinor: true,
                  promotionalAmountMinor: true,
                  joiningFeeMinor: true,
                  taxPercentMinor: true,
                  currency: true,
                  durationDays: true,
                  gracePeriodDays: true,
                },
              },
            },
            orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
          });
          const fee = !subscription && member.feeId
            ? await transaction.feeStructure.findFirst({
                where: { id: member.feeId, gymId, active: true },
                select: { id: true, name: true, amountCents: true },
              })
            : null;
          if (!subscription && !fee) {
            throw new ApiError("Assign an active fee or membership plan to this member first.", 400);
          }
          const planCharge = subscription
            ? calculateGymMembershipCharge(
                subscription.plan.promotionalAmountMinor ?? subscription.plan.amountMinor,
                subscription.plan.joiningFeeMinor,
                subscription.plan.taxPercentMinor,
              )
            : null;
          const expectedAmount = subscription
            ? subscription.expectedAmountMinor || planCharge!.amountMinor
            : fee!.amountCents;
          const currency = subscription?.plan.currency ?? "INR";

          if (input.transactionRef) {
            const priorReferences = await transaction.paymentTransaction.findMany({
              where: {
                billingLevel: "GYM_CLIENT",
                gymId,
                memberId: member.id,
                billingMonth: input.billingMonth,
                status: "PAID",
              },
              select: { offlineReference: true },
            });
            if (hasDuplicatePaymentReference(
              input.transactionRef,
              priorReferences.map((payment) => payment.offlineReference),
            )) {
              throw new ApiError(
                "This transaction/reference ID has already been recorded for this member and billing month.",
                409,
              );
            }
          }

          let previouslyPaid = 0;
          let existingMonthlyPayment: {
            amountCents: number;
            dueAt: Date | null;
          } | null = null;
          if (subscription) {
            const samePlanSubscriptions = await transaction.clientSubscription.findMany({
              where: { gymId, memberId: member.id, planId: subscription.plan.id },
              select: { id: true },
            });
            const priorPayments = await transaction.paymentTransaction.findMany({
              where: {
                billingLevel: "GYM_CLIENT",
                gymId,
                clientSubscriptionId: { in: samePlanSubscriptions.map((item) => item.id) },
                billingMonth: input.billingMonth,
                status: { in: ["PAID", "REFUNDED"] },
              },
              select: { amountMinor: true, taxMinor: true, refundedAmountMinor: true, status: true },
            });
            previouslyPaid = priorPayments.reduce(
              (total, payment) => total + (
                payment.status === "PAID"
                  ? Math.max(0, payment.amountMinor + payment.taxMinor - payment.refundedAmountMinor)
                  : 0
              ),
              0,
            );
          } else {
            existingMonthlyPayment = await transaction.payment.findUnique({
              where: {
                gymId_memberId_billingMonth: {
                  gymId,
                  memberId: member.id,
                  billingMonth: input.billingMonth,
                },
              },
              select: { amountCents: true, dueAt: true },
            });
            previouslyPaid = existingMonthlyPayment?.amountCents ?? 0;
          }

          const installment = calculatePaymentInstallment(
            expectedAmount,
            previouslyPaid,
            input.amountCents,
            input.paymentType,
          );
          if (!installment.valid) throw new ApiError(installment.reason, 400);

          const payment = await transaction.paymentTransaction.create({
            data: {
              billingLevel: "GYM_CLIENT",
              gymId,
              memberId: member.id,
              clientSubscriptionId: subscription?.id ?? null,
              billingMonth: input.billingMonth,
              amountMinor: input.amountCents,
              taxMinor: 0,
              expectedAmountMinor: expectedAmount,
              paymentType: input.paymentType,
              currency,
              status: "PAID",
              paymentMethod: input.paymentMethod,
              offlineReference: input.transactionRef ?? null,
              confirmedAt: recordedAt,
            },
            include: {
              member: {
                select: { id: true, name: true, memberCode: true, email: true, phone: true },
              },
              clientSubscription: {
                select: {
                  expectedAmountMinor: true,
                  plan: { select: { id: true, name: true } },
                },
              },
            },
          });
          await transaction.invoice.create({
            data: {
              transactionId: payment.id,
              invoiceNumber: generateInvoiceNumber(),
              billingLevel: "GYM_CLIENT",
              amountMinor: input.amountCents,
              currency,
            },
          });

          if (fee) {
            const paymentSummary = {
              gymId,
              memberId: member.id,
              feeId: fee.id,
              billingMonth: input.billingMonth,
              amountCents: installment.paidAmountMinor,
              expectedCents: expectedAmount,
              status: installment.pendingBalanceMinor === 0 ? "PAID" : "PARTIAL",
              paymentMethod: input.paymentMethod,
              transactionRef: input.transactionRef ?? null,
              dueAt: input.dueAt ?? existingMonthlyPayment?.dueAt ?? null,
            };
            await transaction.payment.upsert({
              where: {
                gymId_memberId_billingMonth: {
                  gymId,
                  memberId: member.id,
                  billingMonth: input.billingMonth,
                },
              },
              create: paymentSummary,
              update: paymentSummary,
            });
          }

          if (subscription) {
            let nextStatus = subscription.status;
            if (installment.pendingBalanceMinor === 0) {
              const startAt = subscription.status === "PENDING" || subscription.status === "TRIAL"
                ? recordedAt
                : subscription.endAt && subscription.endAt > recordedAt
                  ? subscription.endAt
                  : recordedAt;
              const endAt = addDays(startAt, subscription.plan.durationDays);
              await transaction.clientSubscription.update({
                where: { id: subscription.id },
                data: {
                  status: "ACTIVE",
                  expectedAmountMinor: expectedAmount,
                  startAt,
                  endAt,
                  graceEndsAt: subscription.plan.gracePeriodDays > 0
                    ? addDays(endAt, subscription.plan.gracePeriodDays)
                    : null,
                  suspendedAt: null,
                  cancelledAt: null,
                  cancelAt: null,
                },
              });
              nextStatus = "ACTIVE";
            }
            await transaction.subscriptionHistory.create({
              data: {
                billingLevel: "GYM_CLIENT",
                clientSubscriptionId: subscription.id,
                actorId: principal.id,
                eventType: installment.pendingBalanceMinor === 0
                  ? "PAYMENT_CONFIRMED"
                  : "PAYMENT_PARTIAL",
                fromStatus: subscription.status,
                toStatus: nextStatus,
              },
            });
          }

          await transaction.auditLog.create({
            data: {
              actorId: principal.id,
              action: "member_payment.recorded",
              entityType: "PaymentTransaction",
              entityId: payment.id,
            },
          });

          return {
            ...payment,
            billingMonth: input.billingMonth,
            amountCents: input.amountCents,
            expectedCents: expectedAmount,
            pendingBalanceCents: installment.pendingBalanceMinor,
            paymentType: input.paymentType,
            transactionRef: input.transactionRef ?? null,
            dueAt: input.dueAt ?? existingMonthlyPayment?.dueAt ?? null,
            recordedAt,
            currency,
            fee,
          };
        }, { isolationLevel: "ReadCommitted" });
        record = result;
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
