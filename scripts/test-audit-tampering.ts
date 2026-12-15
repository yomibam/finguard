
import { PrismaClient } from "@prisma/client";
import { verifyAuditEvent } from "../src/blockchain/anchoring.js";

const prisma = new PrismaClient();

const auditEventId = "cmxhki0t3000jn5k3v9572mib";

async function main() {
  let originalAction: string | null = null;

  try {
    const event = await prisma.auditEvent.findUnique({
      where: { id: auditEventId },
    });

    if (!event) {
      throw new Error("Audit event not found.");
    }

    originalAction = event.action;

    console.log("\n1. Checking original audit event...");

    const originalResult = await verifyAuditEvent(
      prisma,
      auditEventId,
    );

    console.log({
      valid: originalResult.valid,
      integrityValid: originalResult.integrityValid,
      proofValid: originalResult.proofValid,
    });

    if (!originalResult.valid) {
      throw new Error(
        "Original event is not valid. Aborting tamper test.",
      );
    }

    console.log("\n2. Temporarily modifying the audit event...");

    await prisma.auditEvent.update({
      where: { id: auditEventId },
      data: { action: "TAMPERED_AUDIT_EVENT" },
    });

    console.log("Audit event temporarily modified.");

    console.log("\n3. Verifying modified audit event...");

    const tamperedResult = await verifyAuditEvent(
      prisma,
      auditEventId,
    );

    console.log({
      valid: tamperedResult.valid,
      integrityValid: tamperedResult.integrityValid,
      proofValid: tamperedResult.proofValid,
      message: tamperedResult.message,
    });

    if (
    tamperedResult.valid !== false ||
    tamperedResult.integrityValid !== false
    ) {
    throw new Error(
        "Tampering was not correctly detected.",
    );
    }

    console.log("\nSUCCESS: FinGuard detected the tampering.",);  
    
    } finally {
    if (originalAction !== null) {
      console.log("\n4. Restoring original audit event...");

      await prisma.auditEvent.update({
        where: { id: auditEventId },
        data: { action: originalAction },
      });

      const restoredResult = await verifyAuditEvent(
        prisma,
        auditEventId,
      );

      console.log("Restoration verification:", {
        valid: restoredResult.valid,
        integrityValid: restoredResult.integrityValid,
        proofValid: restoredResult.proofValid,
      });

      if (!restoredResult.valid) {
        throw new Error("Original event restoration failed verification.");
      }

      console.log("Original audit event successfully restored.");
    }

    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("\nTamper test failed:", error);
  process.exitCode = 1;
});
