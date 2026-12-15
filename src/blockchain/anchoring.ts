
import { randomUUID } from "node:crypto";
import {
  keccak256,
  toUtf8Bytes,
  JsonRpcProvider
} from "ethers";
import { Prisma, PrismaClient } from "@prisma/client";

import { auditRegistry } from "./registry.js";
import {
  buildMerkleTree,
  hashAuditEvent,
  type AuditEventRecord
} from "./merkle.js";

const BATCH_SIZE = 100;
const SEPOLIA_CHAIN_ID = 11155111n;

export async function anchorAuditEvents(prisma: PrismaClient) {
  const batch = await prisma.$transaction(
    async (tx) => {
      const events = await tx.auditEvent.findMany({
        where: {
          auditBatchItems: {
            none: {}
          }
        },
        orderBy: [
          { createdAt: "asc" },
          { id: "asc" }
        ],
        take: BATCH_SIZE
      });

      if (events.length === 0) {
        return null;
      }

      const records: AuditEventRecord[] = events.map((event) => ({
        id: event.id,
        actorReference: event.actorReference,
        action: event.action,
        entityType: event.entityType,
        entityId: event.entityId,
        details: event.details,
        createdAt: event.createdAt
      }));

      const tree = buildMerkleTree(records);

      const batchId = randomUUID();

      const blockchainBatchId = keccak256(
        toUtf8Bytes(`FINGUARD-AUDIT-BATCH:${batchId}`)
      );

      const auditBatch = await tx.auditBatch.create({
        data: {
          id: batchId,
          merkleRoot: tree.root,
          blockchainBatchId,
          chainId: SEPOLIA_CHAIN_ID,
          contractAddress:
            process.env.FINGUARD_AUDIT_CONTRACT_ADDRESS,
          status: "PENDING"
        }
      });

      await tx.auditBatchItem.createMany({
        data: events.map((event, index) => ({
          auditBatchId: auditBatch.id,
          auditEventId: event.id,
          recordHash: tree.leaves[index],
          merkleProof: tree.proofs[index],
          leafIndex: index
        }))
      });

      return {
        auditBatch,
        blockchainBatchId,
        root: tree.root,
        leafCount: tree.leafCount
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    }
  );

  if (!batch) {
    return {
      success: true,
      message: "No unanchored audit events found.",
      batch: null
    };
  }

  try {
    const transaction = await auditRegistry.anchorBatch(
      batch.blockchainBatchId,
      batch.root,
      batch.leafCount
    );

    const receipt = await transaction.wait();

    if (!receipt || receipt.status !== 1) {
      throw new Error("Blockchain anchoring transaction failed.");
    }

    const provider = new JsonRpcProvider(
      process.env.SEPOLIA_RPC_URL
    );

    const network = await provider.getNetwork();

    const updatedBatch = await prisma.auditBatch.update({
      where: {
        id: batch.auditBatch.id
      },
      data: {
        status: "ANCHORED",
        transactionHash: receipt.hash,
        anchoredAt: new Date(),
        chainId: network.chainId
      },
      include: {
        items: true
      }
    });

    return {
      success: true,
      message: "Audit batch successfully anchored on Ethereum.",
      batch: updatedBatch
    };
  } catch (error) {
    console.error("Audit batch anchoring failed:", error);

    await prisma.auditBatch.update({
      where: {
        id: batch.auditBatch.id
      },
      data: {
        status: "FAILED"
      }
    });

    const reason =
      error instanceof Error ? error.message : String(error);

    throw new Error(
      `Blockchain anchoring failed. Batch ${batch.auditBatch.id} is saved for investigation. ${reason}`
    );
  }
}

export async function verifyAuditEvent(
  prisma: PrismaClient,
  auditEventId: string
) {
  const item = await prisma.auditBatchItem.findFirst({
    where: {
      auditEventId,
      auditBatch: {
        status: "ANCHORED"
      }
    },
    include: {
      auditBatch: true,
      auditEvent: true
    }
  });

  if (!item || !item.auditEvent) {
    throw new Error(
      `No anchored audit record found for event ${auditEventId}.`
    );
  }

  const batch = item.auditBatch;

  if (!batch.blockchainBatchId) {
    throw new Error("Blockchain batch ID is missing.");
  }

  if (!batch.transactionHash) {
    throw new Error("Blockchain transaction hash is missing.");
  }

  if (!item.merkleProof) {
    throw new Error("Merkle proof is missing for this audit event.");
  }

  // 1. Reconstruct the original audit event.
  const eventRecord: AuditEventRecord = {
    id: item.auditEvent.id,
    actorReference: item.auditEvent.actorReference,
    action: item.auditEvent.action,
    entityType: item.auditEvent.entityType,
    entityId: item.auditEvent.entityId,
    details: item.auditEvent.details,
    createdAt: item.auditEvent.createdAt
  };

  // 2. Recalculate its hash from the current database record.
  const recalculatedHash = hashAuditEvent(eventRecord);

  const integrityValid =
    recalculatedHash.toLowerCase() ===
    item.recordHash.toLowerCase();

  // 3. Stop if the stored event no longer matches its original hash.
  if (!integrityValid) {
    return {
      valid: false,
      integrityValid: false,
      proofValid: false,
      auditEventId,
      recordHash: item.recordHash,
      recalculatedHash,
      merkleRoot: batch.merkleRoot,
      batchId: batch.id,
      blockchainBatchId: batch.blockchainBatchId,
      transactionHash: batch.transactionHash,
      contractAddress: batch.contractAddress,
      chainId: batch.chainId?.toString(),
      message: "Audit event integrity check failed. Database record may have been modified."
    };
  }

  // 4. Verify the stored leaf and Merkle proof against Ethereum.
  const proof = item.merkleProof as string[];

  const proofValid = await auditRegistry.verifyLeaf(
    batch.blockchainBatchId,
    item.recordHash,
    proof
  );

  // 5. Return the combined verification result.
  const valid = integrityValid && proofValid;

  return {
    valid,
    integrityValid,
    proofValid,
    auditEventId,
    recordHash: item.recordHash,
    recalculatedHash,
    merkleRoot: batch.merkleRoot,
    batchId: batch.id,
    blockchainBatchId: batch.blockchainBatchId,
    transactionHash: batch.transactionHash,
    contractAddress: batch.contractAddress,
    chainId: batch.chainId?.toString(),
    message: valid
      ? "Audit event integrity and blockchain proof verified successfully."
      : "Audit event blockchain proof verification failed."
  };
}
