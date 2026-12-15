
import "dotenv/config";
import {
  Contract,
  JsonRpcProvider,
  Wallet,
} from "ethers";

const rpcUrl = process.env.SEPOLIA_RPC_URL;
const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
const contractAddress = process.env.FINGUARD_AUDIT_CONTRACT_ADDRESS;

if (!rpcUrl || !privateKey || !contractAddress) {
  throw new Error("Missing blockchain environment configuration.");
}

const abi = [
  "function owner() view returns (address)",
  "function operators(address) view returns (bool)",
  "function anchorBatch(bytes32 batchId, bytes32 merkleRoot, uint32 leafCount)",
  "function getBatch(bytes32 batchId) view returns (tuple(bytes32 merkleRoot, uint32 leafCount, uint64 anchoredAt, address submittedBy, bool exists))",
  "function verifyLeaf(bytes32 batchId, bytes32 leaf, bytes32[] proof) view returns (bool)",
  "event BatchAnchored(bytes32 indexed batchId, bytes32 merkleRoot, uint32 leafCount, address indexed submittedBy, uint64 anchoredAt)",
];

const provider = new JsonRpcProvider(rpcUrl);
const wallet = new Wallet(privateKey, provider);

export const auditRegistry = new Contract(
  contractAddress,
  abi,
  wallet,
);

export async function checkBlockchainConnection() {
  const network = await provider.getNetwork();
  const owner = await auditRegistry.owner();
  const operator = await auditRegistry.operators(wallet.address);

  return {
    connected: true,
    network: network.name,
    chainId: Number(network.chainId),
    contractAddress,
    walletAddress: wallet.address,
    owner,
    authorisedOperator: operator,
  };
}
