import { z } from "zod";
import { NextResponse } from "next/server";
import { ApiError, handleApiError, readJson, requirePrincipal, requireRoles } from "@/lib/api";
import { db, withDatabaseRoute } from "@/lib/db";

const paymentMethods = z.enum([
  "CASH",
  "UPI",
  "BANK_TRANSFER",
  "NEFT",
  "RTGS",
  "IMPS",
  "DEBIT_CARD",
  "CREDIT_CARD",
  "CHEQUE",
  "AUTO_DEBIT",
  "OTHER",
]);

const expenseInput = z.object({
  title: z.string().trim().min(2).max(160),
  categoryId: z.string().cuid(),
  subcategoryId: z.string().cuid().nullable().optional(),
  vendorId: z.string().cuid().nullable().optional(),
  expenseDate: z.string().min(10).max(10),
  branchId: z.string().trim().max(100).nullable().optional(),
  classification: z.enum(["OPERATING", "CAPITAL", "OTHER_CASH_OUTFLOW"]).default("OPERATING"),
  nature: z.enum(["FIXED", "VARIABLE"]).default("VARIABLE"),
  invoiceNumber: z.string().trim().max(100).nullable().optional(),
  baseAmount: z.number().positive().max(1_000_000_000),
  discountAmount: z.number().nonnegative().max(1_000_000_000).default(0),
  taxApplicable: z.boolean().default(false),
  taxType: z.enum(["NONE", "CGST_SGST", "IGST"]).default("NONE"),
  taxRatePercent: z.number().nonnegative().max(100).default(0),
  paidAmount: z.number().nonnegative().max(1_000_000_000).default(0),
  paymentMethod: paymentMethods.nullable().optional(),
  paymentDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  transactionRef: z.string().trim().max(200).nullable().optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  recurring: z.boolean().default(false),
  idempotencyKey: z.string().trim().max(100).nullable().optional(),
});

const defaultCategories: Array<{ code: string; name: string; subcategories: string[] }> = [
  { code: "rent-property", name: "Rent and property", subcategories: ["Gym premises rent", "Building maintenance", "Property tax", "Security deposit"] },
  { code: "employee-trainer", name: "Employee and trainer", subcategories: ["Salaries", "Trainer commissions", "Recruitment", "Training and welfare"] },
  { code: "equipment", name: "Gym equipment", subcategories: ["Machines", "Free weights", "Benches and racks", "Repairs and AMC"] },
  { code: "utilities", name: "Electricity and utilities", subcategories: ["Electricity", "Water", "Internet", "Air conditioning"] },
  { code: "cleaning-hygiene", name: "Cleaning and hygiene", subcategories: ["Cleaning materials", "Sanitizers", "Pest control", "Laundry"] },
  { code: "facility", name: "Facility maintenance", subcategories: ["Civil work", "Painting", "Plumbing", "CCTV and access control"] },
  { code: "marketing", name: "Marketing and advertising", subcategories: ["Social media", "Google Ads", "Print and events", "Agency charges"] },
  { code: "software", name: "Software and technology", subcategories: ["Subscriptions", "Cloud hosting", "Payment gateway", "IT support"] },
  { code: "legal-compliance", name: "Legal and compliance", subcategories: ["Licenses", "Audit and CA", "Legal consultation", "Tax consultation"] },
  { code: "insurance-safety", name: "Insurance and safety", subcategories: ["Property insurance", "Public liability", "First aid", "Safety inspections"] },
  { code: "office-admin", name: "Office and administration", subcategories: ["Stationery", "Courier", "Bank charges", "Refreshments"] },
  { code: "inventory", name: "Retail and inventory", subcategories: ["Supplements", "Energy drinks", "Merchandise", "Packaging"] },
  { code: "events", name: "Events and member engagement", subcategories: ["Competitions", "Workshops", "Events", "Prizes"] },
  { code: "travel", name: "Travel and transportation", subcategories: ["Fuel", "Taxi", "Tolls", "Vehicle maintenance"] },
  { code: "financial", name: "Financial expenses", subcategories: ["Loan interest", "Bank charges", "Payment gateway fees", "Late penalties"] },
  { code: "miscellaneous", name: "Miscellaneous", subcategories: ["Emergency repairs", "Donations", "Community activities", "Other"] },
];

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
}

async function ensureExpenseCategories(gymId: string) {
  for (const category of defaultCategories) {
    const saved = await db.expenseCategory.upsert({
      where: { gymId_code: { gymId, code: category.code } },
      create: { gymId, code: category.code, name: category.name },
      update: { name: category.name, active: true },
    });
    for (const subcategory of category.subcategories) {
      const code = slug(subcategory);
      await db.expenseSubcategory.upsert({
        where: { gymId_categoryId_code: { gymId, categoryId: saved.id, code } },
        create: { gymId, categoryId: saved.id, code, name: subcategory },
        update: { name: subcategory, active: true },
      });
    }
  }
}

function minor(amount: number) {
  return Math.round(amount * 100);
}

function deriveStatus(totalMinor: number, paidMinor: number, dueDate: Date | null, recordStatus: string) {
  if (recordStatus === "CANCELLED") return "CANCELLED";
  const outstanding = totalMinor - paidMinor;
  if (outstanding <= 0) return "PAID";
  if (paidMinor > 0) return "PARTIALLY_PAID";
  if (dueDate && dueDate.getTime() < Date.now()) return "OVERDUE";
  return "UNPAID";
}

async function getExpenditures(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const gymId = principal.gymId;
    await ensureExpenseCategories(gymId);
    const url = new URL(request.url);
    const search = url.searchParams.get("search")?.trim();
    const status = url.searchParams.get("status");
    const categoryId = url.searchParams.get("categoryId");
    const vendorId = url.searchParams.get("vendorId");
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");

    const where: Record<string, unknown> = { gymId, recordStatus: { not: "ARCHIVED" } };
    if (search) where.OR = [
      { title: { contains: search, mode: "insensitive" } },
      { expenseNumber: { contains: search, mode: "insensitive" } },
      { invoiceNumber: { contains: search, mode: "insensitive" } },
    ];
    if (status) where.paymentStatus = status;
    if (categoryId) where.categoryId = categoryId;
    if (vendorId) where.vendorId = vendorId;
    if (from || to) {
      where.expenseDate = {
        ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
        ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
      };
    }

    const [categories, vendors, expenses, recurring, budgets, payments] = await Promise.all([
      db.expenseCategory.findMany({
        where: { gymId, active: true },
        include: { subcategories: { where: { active: true }, orderBy: { name: "asc" } } },
        orderBy: { name: "asc" },
      }),
      db.expenseVendor.findMany({ where: { gymId, active: true }, orderBy: { name: "asc" } }),
      db.expense.findMany({
        where,
        include: { category: true, subcategory: true, vendor: true, payments: { where: { reversedAt: null }, orderBy: { paymentDate: "desc" } } },
        orderBy: { expenseDate: "desc" },
        take: 1000,
      }),
      db.recurringExpense.findMany({ where: { gymId }, orderBy: { nextDueDate: "asc" } }),
      db.expenseBudget.findMany({ where: { gymId, active: true }, orderBy: { startDate: "desc" } }),
      db.expensePayment.findMany({ where: { gymId, reversedAt: null }, include: { expense: { select: { expenseNumber: true, title: true } } }, orderBy: { paymentDate: "desc" }, take: 100 }),
    ]);

    const revenue = await db.paymentTransaction.aggregate({
      where: { gymId, billingLevel: "GYM_CLIENT", status: "PAID", confirmedAt: { not: null } },
      _sum: { amountMinor: true },
    });
    const totalExpenses = expenses.filter((expense) => expense.recordStatus === "ACTIVE" && expense.classification !== "OTHER_CASH_OUTFLOW").reduce((sum, expense) => sum + expense.totalAmountMinor, 0);
    const paidExpenses = expenses.filter((expense) => expense.recordStatus === "ACTIVE").reduce((sum, expense) => sum + expense.paidAmountMinor, 0);
    const outstanding = expenses.filter((expense) => expense.recordStatus === "ACTIVE").reduce((sum, expense) => sum + expense.outstandingMinor, 0);
    const overdue = expenses.filter((expense) => expense.recordStatus === "ACTIVE" && expense.paymentStatus === "OVERDUE").reduce((sum, expense) => sum + expense.outstandingMinor, 0);
    const capitalExpenditure = expenses.filter((expense) => expense.recordStatus === "ACTIVE" && expense.classification === "CAPITAL").reduce((sum, expense) => sum + expense.totalAmountMinor, 0);
    const totalRevenueMinor = revenue._sum.amountMinor ?? 0;

    const categoryTotals = expenses
      .filter((expense) => expense.recordStatus === "ACTIVE")
      .reduce<Record<string, { name: string; amountMinor: number }>>((totals, expense) => {
        const name = expense.category.name;
        totals[name] = { name, amountMinor: (totals[name]?.amountMinor ?? 0) + expense.totalAmountMinor };
        return totals;
      }, {});

    return NextResponse.json({
      categories,
      vendors,
      expenses,
      recurring,
      budgets,
      payments,
      dashboard: {
        totalExpensesMinor: totalExpenses,
        paidExpensesMinor: paidExpenses,
        outstandingMinor: outstanding,
        overdueMinor: overdue,
        upcomingMinor: expenses.filter((expense) => expense.recordStatus === "ACTIVE" && expense.paymentStatus === "UNPAID" && expense.dueDate).reduce((sum, expense) => sum + expense.outstandingMinor, 0),
        recurringMinor: recurring.filter((item) => item.active).reduce((sum, item) => sum + item.expectedAmountMinor, 0),
        totalRevenueMinor,
        netOperatingProfitMinor: totalRevenueMinor - totalExpenses,
        expenseToRevenuePercent: totalRevenueMinor > 0 ? Math.round((totalExpenses * 10000) / totalRevenueMinor) / 100 : 0,
        capitalExpenditureMinor: capitalExpenditure,
        categoryTotals: Object.values(categoryTotals).sort((a, b) => b.amountMinor - a.amountMinor),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function mutateExpenditures(request: Request) {
  try {
    const principal = await requirePrincipal();
    requireRoles(principal, ["ADMIN"]);
    if (!principal.gymId) throw new ApiError("Gym access is required.", 403);
    const gymId = principal.gymId;
    const body = await readJson(request) as Record<string, unknown>;
    const action = z.enum([
      "create-expense",
      "record-payment",
      "cancel-expense",
      "create-vendor",
      "create-category",
      "create-recurring",
      "create-budget",
    ]).parse(body.action);

    if (action === "create-category") {
      const input = z.object({ name: z.string().trim().min(2).max(100), subcategory: z.string().trim().min(2).max(100).optional() }).parse(body);
      const code = slug(input.name);
      const category = await db.expenseCategory.upsert({
        where: { gymId_code: { gymId, code } },
        create: { gymId, code, name: input.name },
        update: { name: input.name, active: true },
      });
      if (input.subcategory) {
        await db.expenseSubcategory.upsert({
          where: { gymId_categoryId_code: { gymId, categoryId: category.id, code: slug(input.subcategory) } },
          create: { gymId, categoryId: category.id, code: slug(input.subcategory), name: input.subcategory },
          update: { name: input.subcategory, active: true },
        });
      }
      await db.expenseAuditLog.create({ data: { gymId, actorId: principal.id, action: "expense.category_created", entityType: "ExpenseCategory", entityId: category.id, updated: { name: input.name } } });
      return NextResponse.json({ category }, { status: 201 });
    }

    if (action === "create-vendor") {
      const input = z.object({
        name: z.string().trim().min(2).max(160),
        contactPerson: z.string().trim().max(160).optional(),
        mobile: z.string().trim().max(25).optional(),
        email: z.string().email().nullable().optional(),
        gstin: z.string().trim().max(20).nullable().optional(),
        pan: z.string().trim().max(20).nullable().optional(),
        address: z.string().trim().max(500).nullable().optional(),
        paymentTerms: z.string().trim().max(200).nullable().optional(),
        notes: z.string().trim().max(4000).nullable().optional(),
      }).parse(body);
      const count = await db.expenseVendor.count({ where: { gymId } });
      const vendor = await db.expenseVendor.create({
        data: { gymId, vendorNumber: `VEN-${String(count + 1).padStart(4, "0")}`, createdById: principal.id, ...input },
      });
      await db.expenseAuditLog.create({ data: { gymId, actorId: principal.id, action: "expense.vendor_created", entityType: "ExpenseVendor", entityId: vendor.id, updated: { name: vendor.name } } });
      return NextResponse.json({ vendor }, { status: 201 });
    }

    if (action === "create-expense") {
      const input = expenseInput.parse(body);
      if (input.subcategoryId) {
        const subcategory = await db.expenseSubcategory.findFirst({ where: { id: input.subcategoryId, gymId, categoryId: input.categoryId } });
        if (!subcategory) throw new ApiError("Subcategory is invalid for this gym.", 400);
      }
      if (input.vendorId) {
        const vendor = await db.expenseVendor.findFirst({ where: { id: input.vendorId, gymId } });
        if (!vendor) throw new ApiError("Vendor not found in this gym.", 404);
      }
      const baseMinor = minor(input.baseAmount);
      const discountMinor = minor(input.discountAmount);
      if (discountMinor > baseMinor) throw new ApiError("Discount cannot exceed the base amount.", 400);
      const taxableMinor = baseMinor - discountMinor;
      const taxRateMinor = input.taxApplicable ? Math.round(input.taxRatePercent * 100) : 0;
      const taxMinor = input.taxApplicable ? Math.round((taxableMinor * taxRateMinor) / 10000) : 0;
      const totalMinor = taxableMinor + taxMinor;
      const paidMinor = minor(input.paidAmount);
      if (paidMinor > totalMinor) throw new ApiError("Paid amount cannot exceed the total amount.", 400);
      const expenseDate = new Date(`${input.expenseDate}T12:00:00.000Z`);
      const dueDate = input.dueDate ? new Date(`${input.dueDate}T23:59:59.999Z`) : null;
      const paymentDate = input.paymentDate ? new Date(`${input.paymentDate}T12:00:00.000Z`) : null;

      const result = await db.$transaction(async (transaction) => {
        const count = await transaction.expense.count({ where: { gymId } });
        const gym = await transaction.gym.findUnique({ where: { id: gymId }, select: { code: true } });
        const expenseNumber = `EXP-${gym?.code ?? "GYM"}-${String(count + 1).padStart(4, "0")}`;
        const status = deriveStatus(totalMinor, paidMinor, dueDate, "ACTIVE");
        const created = await transaction.expense.create({
          data: {
            gymId,
            expenseNumber,
            title: input.title,
            categoryId: input.categoryId,
            subcategoryId: input.subcategoryId ?? null,
            vendorId: input.vendorId ?? null,
            expenseDate,
            branchId: input.branchId ?? null,
            classification: input.classification,
            nature: input.nature,
            invoiceNumber: input.invoiceNumber ?? null,
            baseAmountMinor: baseMinor,
            discountMinor,
            taxableAmountMinor: taxableMinor,
            taxApplicable: input.taxApplicable,
            taxType: input.taxApplicable ? input.taxType : "NONE",
            taxRateMinor,
            taxAmountMinor: taxMinor,
            totalAmountMinor: totalMinor,
            paidAmountMinor: paidMinor,
            outstandingMinor: totalMinor - paidMinor,
            paymentMethod: paidMinor > 0 ? input.paymentMethod : null,
            paymentDate,
            dueDate,
            paymentStatus: status,
            transactionRef: input.transactionRef ?? null,
            paidById: paidMinor > 0 ? principal.id : null,
            recurring: input.recurring,
            description: input.description ?? null,
            notes: input.notes ?? null,
            idempotencyKey: input.idempotencyKey ?? null,
            createdById: principal.id,
          },
        });
        if (paidMinor > 0) {
          const paymentCount = await transaction.expensePayment.count({ where: { gymId } });
          await transaction.expensePayment.create({
            data: {
              gymId,
              expenseId: created.id,
              paymentNumber: `PAY-${String(paymentCount + 1).padStart(5, "0")}`,
              amountMinor: paidMinor,
              paymentDate: paymentDate ?? expenseDate,
              paymentMethod: input.paymentMethod ?? "OTHER",
              transactionRef: input.transactionRef ?? null,
              recordedById: principal.id,
            },
          });
        }
        await transaction.expenseAuditLog.create({
          data: { gymId, actorId: principal.id, action: "expense.created", entityType: "Expense", entityId: created.id, updated: { title: created.title, totalAmountMinor: totalMinor } },
        });
        return created;
      });
      return NextResponse.json({ expense: result }, { status: 201 });
    }

    if (action === "record-payment") {
      const input = z.object({
        expenseId: z.string().cuid(),
        amount: z.number().positive().max(1_000_000_000),
        paymentDate: z.string().min(10).max(10),
        paymentMethod: paymentMethods,
        transactionRef: z.string().trim().max(200).nullable().optional(),
        notes: z.string().trim().max(4000).nullable().optional(),
        idempotencyKey: z.string().trim().max(100).nullable().optional(),
      }).parse(body);
      const amountMinor = minor(input.amount);
      const result = await db.$transaction(async (transaction) => {
        const expense = await transaction.expense.findFirst({ where: { id: input.expenseId, gymId, recordStatus: "ACTIVE" } });
        if (!expense) throw new ApiError("Expense not found.", 404);
        if (amountMinor > expense.outstandingMinor) throw new ApiError("Payment exceeds the outstanding amount.", 400);
        const paymentCount = await transaction.expensePayment.count({ where: { gymId } });
        const payment = await transaction.expensePayment.create({
          data: {
            gymId,
            expenseId: expense.id,
            paymentNumber: `PAY-${String(paymentCount + 1).padStart(5, "0")}`,
            amountMinor,
            paymentDate: new Date(`${input.paymentDate}T12:00:00.000Z`),
            paymentMethod: input.paymentMethod,
            transactionRef: input.transactionRef ?? null,
            notes: input.notes ?? null,
            idempotencyKey: input.idempotencyKey ?? null,
            recordedById: principal.id,
          },
        });
        const paidAmountMinor = expense.paidAmountMinor + amountMinor;
        const outstandingMinor = expense.totalAmountMinor - paidAmountMinor;
        const status = deriveStatus(expense.totalAmountMinor, paidAmountMinor, expense.dueDate, "ACTIVE");
        await transaction.expense.update({
          where: { id: expense.id },
          data: { paidAmountMinor, outstandingMinor, paymentStatus: status, paymentMethod: input.paymentMethod, paymentDate: new Date(`${input.paymentDate}T12:00:00.000Z`) },
        });
        await transaction.expenseAuditLog.create({ data: { gymId, actorId: principal.id, action: "expense.payment_recorded", entityType: "ExpensePayment", entityId: payment.id, updated: { expenseId: expense.id, amountMinor } } });
        return { payment, paidAmountMinor, outstandingMinor, paymentStatus: status };
      });
      return NextResponse.json(result);
    }

    if (action === "cancel-expense") {
      const input = z.object({ expenseId: z.string().cuid(), reason: z.string().trim().min(2).max(500) }).parse(body);
      const expense = await db.expense.findFirst({ where: { id: input.expenseId, gymId } });
      if (!expense) throw new ApiError("Expense not found.", 404);
      await db.$transaction(async (transaction) => {
        await transaction.expense.update({
          where: { id: expense.id },
          data: { recordStatus: "CANCELLED", paymentStatus: "CANCELLED", outstandingMinor: 0 },
        });
        await transaction.expenseAuditLog.create({
          data: { gymId, actorId: principal.id, action: "expense.cancelled", entityType: "Expense", entityId: expense.id, previous: { recordStatus: expense.recordStatus }, updated: { recordStatus: "CANCELLED" }, reason: input.reason },
        });
      });
      return NextResponse.json({ cancelled: true });
    }

    if (action === "create-recurring") {
      const input = z.object({
        title: z.string().trim().min(2).max(160),
        categoryId: z.string().cuid(),
        subcategoryId: z.string().cuid().nullable().optional(),
        vendorId: z.string().cuid().nullable().optional(),
        expectedAmount: z.number().positive().max(1_000_000_000),
        fixedAmount: z.boolean().default(true),
        startDate: z.string().min(10).max(10),
        endDate: z.string().nullable().optional(),
        frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "HALF_YEARLY", "ANNUALLY", "CUSTOM"]),
        intervalDays: z.number().int().positive().max(3650).nullable().optional(),
        nextDueDate: z.string().min(10).max(10),
        reminderDays: z.number().int().nonnegative().max(365).default(3),
        autoGenerate: z.boolean().default(true),
      }).parse(body);
      const recurring = await db.recurringExpense.create({
        data: {
          gymId,
          title: input.title,
          categoryId: input.categoryId,
          subcategoryId: input.subcategoryId ?? null,
          vendorId: input.vendorId ?? null,
          expectedAmountMinor: minor(input.expectedAmount),
          fixedAmount: input.fixedAmount,
          startDate: new Date(`${input.startDate}T12:00:00.000Z`),
          endDate: input.endDate ? new Date(`${input.endDate}T23:59:59.999Z`) : null,
          frequency: input.frequency,
          intervalDays: input.frequency === "CUSTOM" ? input.intervalDays ?? null : null,
          nextDueDate: new Date(`${input.nextDueDate}T12:00:00.000Z`),
          reminderDays: input.reminderDays,
          autoGenerate: input.autoGenerate,
          createdById: principal.id,
        },
      });
      await db.expenseAuditLog.create({ data: { gymId, actorId: principal.id, action: "expense.recurring_created", entityType: "RecurringExpense", entityId: recurring.id, updated: { title: recurring.title } } });
      return NextResponse.json({ recurring }, { status: 201 });
    }

    const input = z.object({
      name: z.string().trim().min(2).max(160),
      periodType: z.enum(["MONTHLY", "ANNUAL", "CATEGORY", "BRANCH", "CUSTOM"]),
      startDate: z.string().min(10).max(10),
      endDate: z.string().min(10).max(10),
      categoryId: z.string().cuid().nullable().optional(),
      branchId: z.string().trim().max(100).nullable().optional(),
      allocatedAmount: z.number().positive().max(1_000_000_000),
    }).parse(body);
    if (input.startDate > input.endDate) throw new ApiError("Budget end date must be after its start date.", 400);
    const budget = await db.expenseBudget.create({
      data: {
        gymId,
        name: input.name,
        periodType: input.periodType,
        startDate: new Date(`${input.startDate}T00:00:00.000Z`),
        endDate: new Date(`${input.endDate}T23:59:59.999Z`),
        categoryId: input.categoryId ?? null,
        branchId: input.branchId ?? null,
        allocatedMinor: minor(input.allocatedAmount),
        createdById: principal.id,
      },
    });
    await db.expenseAuditLog.create({ data: { gymId, actorId: principal.id, action: "expense.budget_created", entityType: "ExpenseBudget", entityId: budget.id, updated: { name: budget.name, allocatedMinor: budget.allocatedMinor } } });
    return NextResponse.json({ budget }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET = withDatabaseRoute(getExpenditures);
export const POST = withDatabaseRoute(mutateExpenditures);
