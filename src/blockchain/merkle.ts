
import {
  concat,
  keccak256,
  toUtf8Bytes,
} from "ethers";

export type AuditEventRecord = {
  id: string;
  actorReference: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: unknown;
  createdAt: Date | string;
};

function canonicalise(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();

  if (typeof value === "bigint") return value.toString();

  if (Array.isArray(value)) {
    return value.map(canonicalise);
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonicalise(item)]),
    );
  }

  return value;
}

export function hashAuditEvent(event: AuditEventRecord): string {
  const canonicalEvent = JSON.stringify(canonicalise(event));
  return keccak256(toUtf8Bytes(canonicalEvent));
}

function hashPair(a: string, b: string): string {
  const [left, right] =
    BigInt(a) <= BigInt(b) ? [a, b] : [b, a];

  return keccak256(concat([left, right]));
}

export function buildMerkleTree(events: AuditEventRecord[]) {
  if (events.length === 0) {
    throw new Error("Cannot build a Merkle tree without audit events.");
  }

  const leaves = events.map(hashAuditEvent);
  const layers: string[][] = [leaves];

  while (layers[layers.length - 1].length > 1) {
    const current = layers[layers.length - 1];
    const next: string[] = [];

    for (let i = 0; i < current.length; i += 2) {
      const left = current[i];
      const right = current[i + 1] ?? left;

      next.push(hashPair(left, right));
    }

    layers.push(next);
  }

  const root = layers[layers.length - 1][0];

  function getProof(index: number): string[] {
    if (!Number.isInteger(index) || index < 0 || index >= leaves.length) {
      throw new Error("Invalid Merkle leaf index.");
    }

    const proof: string[] = [];
    let position = index;

    for (let level = 0; level < layers.length - 1; level++) {
      const layer = layers[level];
      const siblingIndex =
        position % 2 === 0 ? position + 1 : position - 1;

      proof.push(layer[siblingIndex] ?? layer[position]);
      position = Math.floor(position / 2);
    }

    return proof;
  }

  return {
    root,
    leaves,
    leafCount: leaves.length,
    proofs: leaves.map((_, index) => getProof(index)),
  };
}
