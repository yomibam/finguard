import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { verifyAuditEvent } from "../src/blockchain/anchoring.js";

const prisma = new PrismaClient();

async function main() {
  const event = await prisma.auditEvent.findFirst({
    orderBy: { createdAt: "asc" }
  });

  if (!event) {
    throw new Error("No audit events found.");
  }

  console.log("Verifying audit event:", event.id);

  const result = await verifyAuditEvent(prisma, event.id);

  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());