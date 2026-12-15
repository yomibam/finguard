
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { anchorAuditEvents } from "../src/blockchain/anchoring.js";

const prisma = new PrismaClient();

async function main() {
  console.log("Starting FinGuard audit anchoring...");

  const result = await anchorAuditEvents(prisma);

  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });
