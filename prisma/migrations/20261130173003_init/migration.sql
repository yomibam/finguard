-- CreateEnum
CREATE TYPE "TransactionStatus" AS ENUM ('RECEIVED', 'UNDER_REVIEW', 'CLEARED', 'FLAGGED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "RiskLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'ESCALATED', 'RESOLVED', 'FALSE_POSITIVE');

-- CreateEnum
CREATE TYPE "InvestigationStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'CLOSED');

-- CreateEnum
CREATE TYPE "AuditBatchStatus" AS ENUM ('PENDING', 'ANCHORED', 'FAILED');

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL,
    "externalReference" TEXT NOT NULL,
    "accountReference" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "countryCode" VARCHAR(2),
    "merchantCategory" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "TransactionStatus" NOT NULL DEFAULT 'RECEIVED',

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RiskAssessment" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "rulesScore" INTEGER NOT NULL,
    "modelScore" DECIMAL(5,4),
    "combinedScore" INTEGER NOT NULL,
    "riskLevel" "RiskLevel" NOT NULL,
    "triggeredRules" JSONB NOT NULL,
    "modelVersion" TEXT,
    "explanation" TEXT NOT NULL,
    "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiskAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FraudAlert" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'OPEN',
    "severity" "RiskLevel" NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FraudAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Investigation" (
    "id" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "status" "InvestigationStatus" NOT NULL DEFAULT 'OPEN',
    "assignedTo" TEXT,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "Investigation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestigationNote" (
    "id" TEXT NOT NULL,
    "investigationId" TEXT NOT NULL,
    "authorReference" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvestigationNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditBatch" (
    "id" TEXT NOT NULL,
    "merkleRoot" TEXT NOT NULL,
    "chainId" BIGINT,
    "contractAddress" TEXT,
    "transactionHash" TEXT,
    "status" "AuditBatchStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "anchoredAt" TIMESTAMP(3),

    CONSTRAINT "AuditBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditBatchItem" (
    "id" TEXT NOT NULL,
    "auditBatchId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "recordHash" TEXT NOT NULL,

    CONSTRAINT "AuditBatchItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_externalReference_key" ON "Transaction"("externalReference");

-- CreateIndex
CREATE INDEX "Transaction_accountReference_occurredAt_idx" ON "Transaction"("accountReference", "occurredAt");

-- CreateIndex
CREATE INDEX "Transaction_status_receivedAt_idx" ON "Transaction"("status", "receivedAt");

-- CreateIndex
CREATE INDEX "Transaction_currency_occurredAt_idx" ON "Transaction"("currency", "occurredAt");

-- CreateIndex
CREATE INDEX "RiskAssessment_transactionId_assessedAt_idx" ON "RiskAssessment"("transactionId", "assessedAt");

-- CreateIndex
CREATE INDEX "RiskAssessment_riskLevel_assessedAt_idx" ON "RiskAssessment"("riskLevel", "assessedAt");

-- CreateIndex
CREATE INDEX "FraudAlert_status_createdAt_idx" ON "FraudAlert"("status", "createdAt");

-- CreateIndex
CREATE INDEX "FraudAlert_severity_createdAt_idx" ON "FraudAlert"("severity", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Investigation_alertId_key" ON "Investigation"("alertId");

-- CreateIndex
CREATE INDEX "InvestigationNote_investigationId_createdAt_idx" ON "InvestigationNote"("investigationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AuditBatch_transactionHash_key" ON "AuditBatch"("transactionHash");

-- CreateIndex
CREATE INDEX "AuditBatchItem_transactionId_idx" ON "AuditBatchItem"("transactionId");

-- CreateIndex
CREATE UNIQUE INDEX "AuditBatchItem_auditBatchId_transactionId_key" ON "AuditBatchItem"("auditBatchId", "transactionId");

-- AddForeignKey
ALTER TABLE "RiskAssessment" ADD CONSTRAINT "RiskAssessment_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FraudAlert" ADD CONSTRAINT "FraudAlert_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Investigation" ADD CONSTRAINT "Investigation_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "FraudAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestigationNote" ADD CONSTRAINT "InvestigationNote_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditBatchItem" ADD CONSTRAINT "AuditBatchItem_auditBatchId_fkey" FOREIGN KEY ("auditBatchId") REFERENCES "AuditBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditBatchItem" ADD CONSTRAINT "AuditBatchItem_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
