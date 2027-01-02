import { handleApiError, requirePrincipal } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";
import { billingMonthForTimeZone, isPaymentFullyPaid, localDateForTimeZone } from "@/lib/policies";
import { latestSubscriptionPerMember, subscriptionExpiryDate } from "@/lib/subscriptions";
import { gymLogoDeliveryUrl } from "@/lib/branding-storage";
import { NextResponse } from "next/server";
import {
  DISABLED_ROLE_MENUS_SETTING,
  parseDisabledRoleMenus,
} from "@clieto-fit/shared/role-menus";

async function getPortal() {
  try {
    const principal = await requirePrincipal();

    if (principal.role === "PLATFORM_ADMIN") {
      const [gyms, admins, members, trainers, activeGyms] = await Promise.all([
        db.gym.count(),
        db.user.count({ where: { role: "ADMIN" } }),
        db.user.count({ where: { role: "USER" } }),
        db.user.count({ where: { role: "TRAINER", status: "ACTIVE" } }),
        db.gym.count({ where: { status: "ACTIVE" } }),
      ]);
      return NextResponse.json({
        user: principal,
        metrics: { gyms, admins, members, trainers, activeGyms },
        disabledMenus: [],
      });
    }

    const gymId = principal.gymId;
    if (!gymId) return NextResponse.json({ error: "Gym access is required." }, { status: 403 });
    const gym = await db.gym.findUnique({
      where: { id: gymId },
      select: { id: true, name: true, code: true, slug: true, timezone: true, logoUrl: true },
    });
    if (!gym) return NextResponse.json({ error: "Gym not found." }, { status: 404 });
    const menuSetting = await db.systemSetting.findUnique({
      where: { key: DISABLED_ROLE_MENUS_SETTING },
      select: { value: true },
    });
    const disabledMenus = parseDisabledRoleMenus(menuSetting?.value);

    const today = localDateForTimeZone(new Date(), gym.timezone);
    const billingMonth = billingMonthForTimeZone(new Date(), gym.timezone);
    if (principal.role === "ADMIN") {
      const [members, trainers, attendanceToday, eligibleMembers, paidMembers, unassignedFees, subscription] = await Promise.all([
        db.user.count({ where: { gymId, role: "USER", status: "ACTIVE" } }),
        db.user.count({ where: { gymId, role: "TRAINER", status: "ACTIVE" } }),
        db.attendance.count({ where: { gymId, localDate: today } }),
        db.user.count({
          where: {
            gymId,
            role: "USER",
            status: "ACTIVE",
            fee: { is: { active: true } },
          },
        }),
        db.payment.count({
          where: {
            gymId,
            billingMonth,
            status: "PAID",
            amountCents: { gte: db.payment.fields.expectedCents },
            member: {
              is: {
                gymId,
                role: "USER",
                status: "ACTIVE",
                fee: { is: { active: true } },
              },
            },
          },
        }),
        db.user.count({
          where: {
            gymId,
            role: "USER",
            status: "ACTIVE",
            OR: [{ feeId: null }, { fee: { is: { active: false } } }],
          },
        }),
        db.gymSubscription.findFirst({
          where: { gymId },
          select: {
            status: true,
            trialEndsAt: true,
            currentPeriodEnd: true,
            graceEndsAt: true,
            cancelAt: true,
            plan: { select: { name: true } },
          },
          orderBy: { createdAt: "desc" },
        }),
      ]);
      const expiresAt = subscription
        ? subscriptionExpiryDate(subscription.status, {
            periodEnd: subscription.currentPeriodEnd,
            trialEndsAt: subscription.trialEndsAt,
            graceEndsAt: subscription.graceEndsAt,
            cancelAt: subscription.cancelAt,
          })
        : null;
      return NextResponse.json({
        user: principal,
        gym: { ...gym, logoUrl: gymLogoDeliveryUrl(gym.id, gym.logoUrl) },
        subscription: subscription
          ? { status: subscription.status, planName: subscription.plan.name, expiresAt }
          : null,
        disabledMenus,
        metrics: {
          members,
          trainers,
          attendanceToday,
          billingMonth,
          paidMembers,
          unpaidMembers: eligibleMembers - paidMembers,
          unassignedFees,
        },
      });
    }

    if (principal.role === "TRAINER") {
      const [members, trainingPlans, assignedMembers] = await Promise.all([
        db.user.count({ where: { gymId, role: "USER", status: "ACTIVE" } }),
        db.trainingPlan.count({ where: { gymId } }),
        db.user.count({ where: { gymId, role: "USER", assignedTrainerId: principal.id } }),
      ]);
      return NextResponse.json({
        user: principal,
        gym,
        disabledMenus,
        metrics: { members, trainingPlans, assignedMembers },
      });
    }

    const [payment, subscriptions, trainingPlans, dietPlans, attendanceCount] = await Promise.all([
      db.payment.findUnique({
        where: { gymId_memberId_billingMonth: { gymId, memberId: principal.id, billingMonth } },
        select: { status: true, amountCents: true, expectedCents: true, dueAt: true },
      }),
      db.clientSubscription.findMany({
        where: { gymId, memberId: principal.id },
        select: {
          memberId: true,
          status: true,
          trialEndsAt: true,
          endAt: true,
          graceEndsAt: true,
          cancelAt: true,
          plan: { select: { name: true } },
        },
        orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
        take: 1000,
      }),
      db.trainingPlan.count({ where: { gymId, memberId: principal.id } }),
      db.dietPlan.count({ where: { gymId, memberId: principal.id } }),
      db.attendance.count({ where: { gymId, userId: principal.id } }),
    ]);
    const subscription = latestSubscriptionPerMember(subscriptions)[0] ?? null;
    const expiresAt = subscription
      ? subscriptionExpiryDate(subscription.status, {
          periodEnd: subscription.endAt,
          trialEndsAt: subscription.trialEndsAt,
          graceEndsAt: subscription.graceEndsAt,
          cancelAt: subscription.cancelAt,
        })
      : null;
    const paid = payment
      ? isPaymentFullyPaid(payment.status, payment.amountCents, payment.expectedCents)
      : false;
    return NextResponse.json({
      user: principal,
      gym,
      subscription: subscription
        ? { status: subscription.status, planName: subscription.plan.name, expiresAt }
        : null,
      disabledMenus,
      metrics: {
        billingMonth,
        paymentStatus: paid ? "PAID" : payment?.status ?? "UNRECORDED",
        amountPaidCents: payment?.amountCents ?? 0,
        dueAt: payment?.dueAt ?? null,
        trainingPlans,
        dietPlans,
        attendanceCount,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getPortal);
