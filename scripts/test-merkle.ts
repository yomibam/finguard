
import {
  buildMerkleTree,
  hashAuditEvent,
} from "../src/blockchain/merkle.js";

const events = [
  {
    id: "audit-001",
    actorReference: "analyst-001",
    action: "INVESTIGATION_OPENED",
    entityType: "Investigation",
    entityId: "investigation-001",
    details: { alertId: "alert-001" },
    createdAt: new Date("2026-12-10T10:00:00.000Z"),
  },
  {
    id: "audit-002",
    actorReference: "analyst-001",
    action: "INVESTIGATION_NOTE_ADDED",
    entityType: "Investigation",
    entityId: "investigation-001",
    details: { noteId: "note-001" },
    createdAt: new Date("2026-12-10T10:05:00.000Z"),
  },
  {
    id: "audit-003",
    actorReference: "analyst-002",
    action: "INVESTIGATION_STATUS_UPDATED",
    entityType: "Investigation",
    entityId: "investigation-001",
    details: { newStatus: "IN_PROGRESS" },
    createdAt: new Date("2026-12-10T10:10:00.000Z"),
  },
];

const tree = buildMerkleTree(events);

console.log("Merkle root:", tree.root);
console.log("Leaf count:", tree.leafCount);

for (let i = 0; i < events.length; i++) {
  console.log(`Event ${i + 1} hash:`, hashAuditEvent(events[i]));
  console.log(`Event ${i + 1} proof:`, tree.proofs[i]);
}
