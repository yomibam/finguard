import "dotenv/config";
import { PrismaClient, UserRole } from "@prisma/client";
import { createUser } from "../src/auth.js";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const prisma = new PrismaClient();

const rl = createInterface({ input: stdin, output: stdout });

async function main() {
  const name = await rl.question("Admin name: ");
  const email = await rl.question("Admin email: ");
  const password = await rl.question("Admin password: ");

  const existingAdmin = await prisma.user.findFirst({
    where: { role: UserRole.ADMIN },
  });

  if (existingAdmin) {
    throw new Error("An administrator already exists.");
  }

  const user = await createUser(prisma, {
    name,
    email,
    password,
    role: UserRole.ADMIN,
  });

  console.log("Administrator created:", {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    rl.close();
    await prisma.$disconnect();
  });