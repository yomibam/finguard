/*
  Warnings:

  - A unique constraint covering the columns `[blockchainBatchId]` on the table `AuditBatch` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[auditBatchId,auditEventId]` on the table `AuditBatchItem` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "AuditBatch" ADD COLUMN     "blockchainBatchId" TEXT;

-- AlterTable
ALTER TABLE "AuditBatchItem" ADD COLUMN     "auditEventId" TEXT,
ADD COLUMN     "leafIndex" INTEGER,
ADD COLUMN     "merkleProof" JSONB,
ALTER COLUMN "transactionId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "AuditBatch_blockchainBatchId_key" ON "AuditBatch"("blockchainBatchId");

-- CreateIndex
CREATE INDEX "AuditBatchItem_auditEventId_idx" ON "AuditBatchItem"("auditEventId");

-- CreateIndex
CREATE UNIQUE INDEX "AuditBatchItem_auditBatchId_auditEventId_key" ON "AuditBatchItem"("auditBatchId", "auditEventId");

-- AddForeignKey
ALTER TABLE "AuditBatchItem" ADD CONSTRAINT "AuditBatchItem_auditEventId_fkey" FOREIGN KEY ("auditEventId") REFERENCES "AuditEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
