
const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("FraudAuditRegistry", function () {
  async function deployRegistry() {
    const [owner, operator, outsider] = await ethers.getSigners();

    const Registry = await ethers.getContractFactory("FraudAuditRegistry");
    const registry = await Registry.deploy();

    await registry.waitForDeployment();

    return { registry, owner, operator, outsider };
  }

  it("sets the deployer as owner and operator", async function () {
    const { registry, owner } = await deployRegistry();

    expect(await registry.owner()).to.equal(owner.address);
    expect(await registry.operators(owner.address)).to.equal(true);
  });

  it("allows the owner to authorise an operator", async function () {
    const { registry, operator } = await deployRegistry();

    await registry.setOperator(operator.address, true);

    expect(await registry.operators(operator.address)).to.equal(true);
  });

  it("anchors an audit batch", async function () {
    const { registry } = await deployRegistry();

    const batchId = ethers.id("FINGUARD-BATCH-001");
    const merkleRoot = ethers.id("MERKLE-ROOT-001");

    await expect(
      registry.anchorBatch(batchId, merkleRoot, 10)
    ).to.emit(registry, "BatchAnchored");

    const batch = await registry.getBatch(batchId);

    expect(batch.merkleRoot).to.equal(merkleRoot);
    expect(batch.leafCount).to.equal(10);
    expect(batch.exists).to.equal(true);
  });

  it("rejects duplicate batches", async function () {
    const { registry } = await deployRegistry();

    const batchId = ethers.id("FINGUARD-BATCH-002");
    const root = ethers.id("ROOT-002");

    await registry.anchorBatch(batchId, root, 2);

    await expect(
      registry.anchorBatch(batchId, root, 2)
    ).to.be.revertedWith("Batch already anchored");
  });

  it("rejects unauthorised operators", async function () {
    const { registry, outsider } = await deployRegistry();

    await expect(
      registry
        .connect(outsider)
        .anchorBatch(
          ethers.id("BATCH-003"),
          ethers.id("ROOT-003"),
          1
        )
    ).to.be.revertedWith("Not authorised operator");
  });

  it("verifies a Merkle proof", async function () {
    const { registry } = await deployRegistry();

    const leafA = ethers.id("audit-event-A");
    const leafB = ethers.id("audit-event-B");

    const sortedLeaves =
      leafA.toLowerCase() < leafB.toLowerCase()
        ? [leafA, leafB]
        : [leafB, leafA];

    const root = ethers.keccak256(ethers.concat(sortedLeaves));

    const batchId = ethers.id("FINGUARD-BATCH-004");

    await registry.anchorBatch(batchId, root, 2);

    expect(
      await registry.verifyLeaf(batchId, leafA, [leafB])
    ).to.equal(true);

    expect(
      await registry.verifyLeaf(
        batchId,
        ethers.id("tampered-event"),
        [leafB]
      )
    ).to.equal(false);
  });
});
