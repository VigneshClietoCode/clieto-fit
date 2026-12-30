CREATE TABLE "ExpenseCategory" (
    "id" TEXT NOT NULL,
    "gymId" TEXT,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ExpenseCategory_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ExpenseCategory_gymId_code_key" ON "ExpenseCategory"("gymId", "code");
CREATE INDEX "ExpenseCategory_gymId_active_idx" ON "ExpenseCategory"("gymId", "active");

CREATE TABLE "ExpenseSubcategory" (
    "id" TEXT NOT NULL,
    "gymId" TEXT,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ExpenseSubcategory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ExpenseSubcategory_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExpenseSubcategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ExpenseSubcategory_gymId_categoryId_code_key" ON "ExpenseSubcategory"("gymId", "categoryId", "code");
CREATE INDEX "ExpenseSubcategory_gymId_categoryId_active_idx" ON "ExpenseSubcategory"("gymId", "categoryId", "active");

CREATE TABLE "ExpenseVendor" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "vendorNumber" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactPerson" TEXT,
    "mobile" TEXT,
    "email" TEXT,
    "gstin" TEXT,
    "pan" TEXT,
    "address" TEXT,
    "category" TEXT,
    "paymentTerms" TEXT,
    "bankDetails" JSONB,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ExpenseVendor_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ExpenseVendor_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ExpenseVendor_gymId_vendorNumber_key" ON "ExpenseVendor"("gymId", "vendorNumber");
CREATE UNIQUE INDEX "ExpenseVendor_gymId_name_key" ON "ExpenseVendor"("gymId", "name");
CREATE INDEX "ExpenseVendor_gymId_active_name_idx" ON "ExpenseVendor"("gymId", "active", "name");

CREATE TABLE "RecurringExpense" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "subcategoryId" TEXT,
    "vendorId" TEXT,
    "expectedAmountMinor" INTEGER NOT NULL,
    "fixedAmount" BOOLEAN NOT NULL DEFAULT true,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "frequency" TEXT NOT NULL,
    "intervalDays" INTEGER,
    "nextDueDate" TIMESTAMP(3) NOT NULL,
    "reminderDays" INTEGER NOT NULL DEFAULT 3,
    "autoGenerate" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RecurringExpense_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RecurringExpense_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "RecurringExpense_gymId_active_nextDueDate_idx" ON "RecurringExpense"("gymId", "active", "nextDueDate");

CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "expenseNumber" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "subcategoryId" TEXT,
    "vendorId" TEXT,
    "expenseDate" TIMESTAMP(3) NOT NULL,
    "branchId" TEXT,
    "classification" TEXT NOT NULL DEFAULT 'OPERATING',
    "nature" TEXT NOT NULL DEFAULT 'VARIABLE',
    "invoiceNumber" TEXT,
    "baseAmountMinor" INTEGER NOT NULL,
    "discountMinor" INTEGER NOT NULL DEFAULT 0,
    "taxableAmountMinor" INTEGER NOT NULL,
    "taxApplicable" BOOLEAN NOT NULL DEFAULT false,
    "taxType" TEXT NOT NULL DEFAULT 'NONE',
    "taxRateMinor" INTEGER NOT NULL DEFAULT 0,
    "taxAmountMinor" INTEGER NOT NULL DEFAULT 0,
    "totalAmountMinor" INTEGER NOT NULL,
    "paidAmountMinor" INTEGER NOT NULL DEFAULT 0,
    "outstandingMinor" INTEGER NOT NULL,
    "paymentMethod" TEXT,
    "paymentDate" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
    "transactionRef" TEXT,
    "paidById" TEXT,
    "recurring" BOOLEAN NOT NULL DEFAULT false,
    "recurringId" TEXT,
    "description" TEXT,
    "notes" TEXT,
    "approvalStatus" TEXT NOT NULL DEFAULT 'APPROVED',
    "recordStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
    "idempotencyKey" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Expense_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Expense_subcategoryId_fkey" FOREIGN KEY ("subcategoryId") REFERENCES "ExpenseSubcategory"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Expense_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "ExpenseVendor"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Expense_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "RecurringExpense"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Expense_gymId_expenseNumber_key" ON "Expense"("gymId", "expenseNumber");
CREATE UNIQUE INDEX "Expense_gymId_idempotencyKey_key" ON "Expense"("gymId", "idempotencyKey");
CREATE INDEX "Expense_gymId_expenseDate_paymentStatus_recordStatus_idx" ON "Expense"("gymId", "expenseDate", "paymentStatus", "recordStatus");
CREATE INDEX "Expense_gymId_categoryId_expenseDate_idx" ON "Expense"("gymId", "categoryId", "expenseDate");
CREATE INDEX "Expense_gymId_vendorId_expenseDate_idx" ON "Expense"("gymId", "vendorId", "expenseDate");

CREATE TABLE "ExpensePayment" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "paymentNumber" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "paymentDate" TIMESTAMP(3) NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "transactionRef" TEXT,
    "notes" TEXT,
    "idempotencyKey" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalReason" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExpensePayment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ExpensePayment_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExpensePayment_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ExpensePayment_gymId_paymentNumber_key" ON "ExpensePayment"("gymId", "paymentNumber");
CREATE UNIQUE INDEX "ExpensePayment_gymId_idempotencyKey_key" ON "ExpensePayment"("gymId", "idempotencyKey");
CREATE INDEX "ExpensePayment_gymId_expenseId_paymentDate_idx" ON "ExpensePayment"("gymId", "expenseId", "paymentDate");

CREATE TABLE "ExpenseBudget" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "periodType" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "categoryId" TEXT,
    "branchId" TEXT,
    "allocatedMinor" INTEGER NOT NULL,
    "alert75" BOOLEAN NOT NULL DEFAULT true,
    "alert90" BOOLEAN NOT NULL DEFAULT true,
    "alert100" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ExpenseBudget_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ExpenseBudget_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ExpenseBudget_gymId_active_startDate_endDate_idx" ON "ExpenseBudget"("gymId", "active", "startDate", "endDate");

CREATE TABLE "ExpenseAttachment" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExpenseAttachment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ExpenseAttachment_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExpenseAttachment_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ExpenseAttachment_gymId_expenseId_idx" ON "ExpenseAttachment"("gymId", "expenseId");

CREATE TABLE "ExpenseApproval" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "approverId" TEXT,
    "status" TEXT NOT NULL,
    "comments" TEXT,
    "actedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExpenseApproval_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ExpenseApproval_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ExpenseApproval_gymId_expenseId_status_idx" ON "ExpenseApproval"("gymId", "expenseId", "status");

CREATE TABLE "ExpenseAuditLog" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "previous" JSONB,
    "updated" JSONB,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExpenseAuditLog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ExpenseAuditLog_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ExpenseAuditLog_gymId_entityType_entityId_createdAt_idx" ON "ExpenseAuditLog"("gymId", "entityType", "entityId", "createdAt");
