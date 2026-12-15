
import "dotenv/config";
import { ApolloServer } from "@apollo/server";
import { startStandaloneServer } from "@apollo/server/standalone";
import { PrismaClient } from "@prisma/client";
import { readFile } from "node:fs/promises";
import { resolvers } from "./resolvers.js";
import { buildAuthContext } from "./auth-context.js";

const prisma = new PrismaClient();

const typeDefs = await readFile(
  new URL("./schema.graphql", import.meta.url),
  "utf8",
);

const server = new ApolloServer({
  typeDefs,
  resolvers,
  introspection: process.env.NODE_ENV !== "production",
});

const { url } = await startStandaloneServer(server, {
  listen: { port: Number(process.env.PORT ?? 4000) },
  context: async ({ req, res }) =>
    buildAuthContext(prisma, req, res),
});

console.log(`FinGuard GraphQL API ready at ${url}`);

async function shutdown() {
  await server.stop();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
