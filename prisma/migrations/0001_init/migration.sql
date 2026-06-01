-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('CLIENT', 'CA', 'ADMIN');

-- CreateEnum
CREATE TYPE "DocType" AS ENUM ('TAX_INVOICE', 'BILL_OF_SUPPLY', 'CREDIT_NOTE', 'DEBIT_NOTE', 'RECEIPT', 'UPI_SCREENSHOT', 'BANK_STATEMENT', 'SALARY_SLIP', 'PROFORMA', 'DELIVERY_CHALLAN', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "SupplyType" AS ENUM ('INTRA_STATE', 'INTER_STATE', 'EXPORT', 'SEZ_WITH_PAYMENT', 'SEZ_WITHOUT_PAYMENT');

-- CreateEnum
CREATE TYPE "Direction" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "ProductType" AS ENUM ('GOODS', 'SERVICES');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'SENT', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'PROCESSING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT,
    "email" TEXT,
    "role" "Role" NOT NULL DEFAULT 'CLIENT',
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gstin" TEXT,
    "pan" TEXT,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "stateCode" TEXT,
    "pincode" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "bankName" TEXT,
    "bankAccount" TEXT,
    "bankIfsc" TEXT,
    "bankBranch" TEXT,
    "upiId" TEXT,
    "logoUrl" TEXT,
    "inviteCode" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT,
    "documentType" "DocType" NOT NULL DEFAULT 'TAX_INVOICE',
    "documentLanguage" TEXT,
    "financialYear" TEXT,
    "invoiceNumber" TEXT,
    "invoiceDate" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "imageUrl" TEXT,
    "sellerName" TEXT,
    "sellerGstin" TEXT,
    "sellerGstinValid" BOOLEAN,
    "sellerPan" TEXT,
    "sellerAddress" TEXT,
    "sellerCity" TEXT,
    "sellerState" TEXT,
    "sellerStateCode" TEXT,
    "sellerPhone" TEXT,
    "buyerName" TEXT,
    "buyerGstin" TEXT,
    "buyerGstinValid" BOOLEAN,
    "buyerPan" TEXT,
    "buyerState" TEXT,
    "buyerStateCode" TEXT,
    "placeOfSupply" TEXT,
    "placeOfSupplyCode" TEXT,
    "supplyType" "SupplyType",
    "reverseCharge" BOOLEAN NOT NULL DEFAULT false,
    "irn" TEXT,
    "ackNumber" TEXT,
    "ackDate" TIMESTAMP(3),
    "ewbNumber" TEXT,
    "subtotal" DECIMAL(12,2),
    "totalDiscount" DECIMAL(12,2),
    "totalCgst" DECIMAL(12,2),
    "totalSgst" DECIMAL(12,2),
    "totalIgst" DECIMAL(12,2),
    "totalCess" DECIMAL(12,2),
    "totalTax" DECIMAL(12,2),
    "roundOff" DECIMAL(8,2),
    "grandTotal" DECIMAL(12,2),
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "tdsApplicable" BOOLEAN NOT NULL DEFAULT false,
    "tdsSection" TEXT,
    "tdsAmount" DECIMAL(12,2),
    "tcsApplicable" BOOLEAN NOT NULL DEFAULT false,
    "tcsSection" TEXT,
    "tcsAmount" DECIMAL(12,2),
    "itcEligible" BOOLEAN,
    "itcType" TEXT,
    "itcBlockedReason" TEXT,
    "extractionConfidence" DECIMAL(3,2),
    "amountsMatchCheck" BOOLEAN,
    "extractionWarnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "category" TEXT,
    "transactionDirection" "Direction" NOT NULL DEFAULT 'EXPENSE',
    "paymentMode" TEXT,
    "bankName" TEXT,
    "ifsc" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineItem" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "slNo" INTEGER,
    "description" TEXT,
    "hsnCode" TEXT,
    "sacCode" TEXT,
    "productType" "ProductType",
    "quantity" DECIMAL(12,4),
    "unit" TEXT,
    "unitPrice" DECIMAL(12,2),
    "discountPercent" DECIMAL(5,2),
    "discountAmount" DECIMAL(12,2),
    "taxableValue" DECIMAL(12,2),
    "gstRatePercent" DECIMAL(5,2),
    "cgstRate" DECIMAL(5,2),
    "cgstAmount" DECIMAL(12,2),
    "sgstRate" DECIMAL(5,2),
    "sgstAmount" DECIMAL(12,2),
    "igstRate" DECIMAL(5,2),
    "igstAmount" DECIMAL(12,2),
    "cessRate" DECIMAL(5,2),
    "cessAmount" DECIMAL(12,2),
    "lineTotal" DECIMAL(12,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vendor" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gstin" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tradeName" TEXT,
    "state" TEXT,
    "stateCode" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "status" TEXT,
    "totalSpend" DECIMAL(14,2),
    "transactionCount" INTEGER NOT NULL DEFAULT 0,
    "lastTransactionAt" TIMESTAMP(3),
    "categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isRecurring" BOOLEAN NOT NULL DEFAULT false,
    "recurringFreq" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Vendor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankStatement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "bankName" TEXT,
    "accountNumber" TEXT,
    "periodFrom" TIMESTAMP(3),
    "periodTo" TIMESTAMP(3),
    "openingBalance" DECIMAL(14,2),
    "closingBalance" DECIMAL(14,2),
    "fileUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BankStatement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankTransaction" (
    "id" TEXT NOT NULL,
    "statementId" TEXT NOT NULL,
    "date" TIMESTAMP(3),
    "description" TEXT,
    "reference" TEXT,
    "debit" DECIMAL(14,2),
    "credit" DECIMAL(14,2),
    "balance" DECIMAL(14,2),
    "category" TEXT,
    "categoryConfidence" DECIMAL(3,2),
    "linkedTransactionId" TEXT,
    CONSTRAINT "BankTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "invoiceDate" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3),
    "sellerName" TEXT NOT NULL,
    "sellerGstin" TEXT NOT NULL,
    "sellerAddress" TEXT,
    "sellerState" TEXT,
    "sellerStateCode" TEXT,
    "buyerName" TEXT NOT NULL,
    "buyerGstin" TEXT,
    "buyerAddress" TEXT,
    "buyerState" TEXT,
    "buyerStateCode" TEXT,
    "supplyType" "SupplyType",
    "subtotal" DECIMAL(12,2) NOT NULL,
    "totalTax" DECIMAL(12,2) NOT NULL,
    "grandTotal" DECIMAL(12,2) NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "htmlContent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceItem" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "hsnCode" TEXT,
    "quantity" DECIMAL(12,4) NOT NULL,
    "unit" TEXT,
    "rate" DECIMAL(12,2) NOT NULL,
    "discount" DECIMAL(12,2),
    "gstRate" DECIMAL(5,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    CONSTRAINT "InvoiceItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QueueJob" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "fileName" TEXT,
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "result" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    CONSTRAINT "QueueJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorrectionRule" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "conditions" JSONB NOT NULL,
    "actions" JSONB NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 50,
    "scope" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "appliedCount" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CorrectionRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroundTruth" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "correctedData" JSONB NOT NULL,
    "correctedBy" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GroundTruth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvalRun" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "totalCases" INTEGER NOT NULL,
    "avgScore" DECIMAL(5,4) NOT NULL,
    "fieldScores" JSONB NOT NULL,
    "ranAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EvalRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "User_phone_idx" ON "User"("phone");
CREATE UNIQUE INDEX "Session_token_key" ON "Session"("token");
CREATE INDEX "Session_token_idx" ON "Session"("token");
CREATE UNIQUE INDEX "Organization_inviteCode_key" ON "Organization"("inviteCode");
CREATE INDEX "Transaction_userId_idx" ON "Transaction"("userId");
CREATE INDEX "Transaction_organizationId_idx" ON "Transaction"("organizationId");
CREATE INDEX "Transaction_financialYear_idx" ON "Transaction"("financialYear");
CREATE INDEX "Transaction_invoiceDate_idx" ON "Transaction"("invoiceDate");
CREATE INDEX "Transaction_sellerGstin_idx" ON "Transaction"("sellerGstin");
CREATE INDEX "LineItem_transactionId_idx" ON "LineItem"("transactionId");
CREATE INDEX "Vendor_userId_idx" ON "Vendor"("userId");
CREATE UNIQUE INDEX "Vendor_userId_gstin_key" ON "Vendor"("userId", "gstin");
CREATE INDEX "BankStatement_userId_idx" ON "BankStatement"("userId");
CREATE INDEX "BankTransaction_statementId_idx" ON "BankTransaction"("statementId");
CREATE INDEX "Invoice_userId_idx" ON "Invoice"("userId");
CREATE INDEX "QueueJob_userId_status_idx" ON "QueueJob"("userId", "status");
CREATE INDEX "CorrectionRule_orgId_active_idx" ON "CorrectionRule"("orgId", "active");
CREATE UNIQUE INDEX "GroundTruth_transactionId_key" ON "GroundTruth"("transactionId");
CREATE INDEX "GroundTruth_orgId_idx" ON "GroundTruth"("orgId");
CREATE INDEX "EvalRun_orgId_idx" ON "EvalRun"("orgId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LineItem" ADD CONSTRAINT "LineItem_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "BankStatement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvoiceItem" ADD CONSTRAINT "InvoiceItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
