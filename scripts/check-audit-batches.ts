
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const batches = await prisma.auditBatch.findMany({
    include: {
      items: {
        include: {
          auditEvent: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  console.log("Total batches:", batches.length);

  for (const batch of batches) {
    console.log({
      id: batch.id,
      status: batch.status,
      merkleRoot: batch.merkleRoot,
      transactionHash: batch.transactionHash,
      itemCount: batch.items.length,
      auditEvents: batch.items.map(
        (item) => item.auditEvent?.action ?? "No linked audit event",
      ),
    });
  }

  const unbatched = await prisma.auditEvent.count({
    where: {
      auditBatchItems: {
        none: {},
      },
    },
  });

  console.log("Unbatched audit events:", unbatched);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
