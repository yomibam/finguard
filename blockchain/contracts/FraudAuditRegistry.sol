
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract FraudAuditRegistry {
    address public immutable owner;

    struct AuditBatch {
        bytes32 merkleRoot;
        uint32 leafCount;
        uint64 anchoredAt;
        address submittedBy;
        bool exists;
    }

    mapping(bytes32 => AuditBatch) private batches;
    mapping(address => bool) public operators;

    event OperatorUpdated(address indexed operator, bool enabled);

    event BatchAnchored(
        bytes32 indexed batchId,
        bytes32 merkleRoot,
        uint32 leafCount,
        address indexed submittedBy,
        uint64 anchoredAt
    );

    constructor() {
        owner = msg.sender;
        operators[msg.sender] = true;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "Not contract owner");
        _;
    }

    modifier onlyOperator() {
        require(operators[msg.sender], "Not authorised operator");
        _;
    }

    function setOperator(address operator, bool enabled) external onlyOwner {
        require(operator != address(0), "Invalid operator");
        operators[operator] = enabled;
        emit OperatorUpdated(operator, enabled);
    }

    function anchorBatch(
        bytes32 batchId,
        bytes32 merkleRoot,
        uint32 leafCount
    ) external onlyOperator {
        require(batchId != bytes32(0), "Invalid batch ID");
        require(merkleRoot != bytes32(0), "Invalid Merkle root");
        require(leafCount > 0, "Empty batch");
        require(!batches[batchId].exists, "Batch already anchored");

        uint64 timestamp = uint64(block.timestamp);

        batches[batchId] = AuditBatch({
            merkleRoot: merkleRoot,
            leafCount: leafCount,
            anchoredAt: timestamp,
            submittedBy: msg.sender,
            exists: true
        });

        emit BatchAnchored(
            batchId,
            merkleRoot,
            leafCount,
            msg.sender,
            timestamp
        );
    }

    function getBatch(
        bytes32 batchId
    ) external view returns (AuditBatch memory) {
        require(batches[batchId].exists, "Batch not found");
        return batches[batchId];
    }

    function verifyLeaf(
        bytes32 batchId,
        bytes32 leaf,
        bytes32[] calldata proof
    ) external view returns (bool) {
        AuditBatch memory batch = batches[batchId];

        if (!batch.exists) return false;

        bytes32 computedHash = leaf;

        for (uint256 i = 0; i < proof.length; i++) {
            bytes32 proofElement = proof[i];

            if (computedHash <= proofElement) {
                computedHash = keccak256(
                    abi.encodePacked(computedHash, proofElement)
                );
            } else {
                computedHash = keccak256(
                    abi.encodePacked(proofElement, computedHash)
                );
            }
        }

        return computedHash == batch.merkleRoot;
    }
}
