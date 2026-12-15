
import { checkBlockchainConnection } from "../src/blockchain/registry.ts";

const result = await checkBlockchainConnection();

console.log("FinGuard blockchain connection:");
console.log(JSON.stringify(result, null, 2));
