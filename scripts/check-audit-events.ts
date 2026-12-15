
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const count = await prisma.auditEvent.count();

  console.log("Total audit events:", count);

  const events = await prisma.auditEvent.findMany({
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  console.table(events.map((event) => ({
    id: event.id,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    actor: event.actorReference,
    createdAt: event.createdAt.toISOString(),
  })));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
