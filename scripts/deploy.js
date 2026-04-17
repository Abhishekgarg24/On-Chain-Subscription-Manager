const { ethers, network } = require("hardhat");
const fs = require("fs");
const path = require("path");
const config = require("../deploy.config");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log(`\nNetwork : ${network.name}`);
  console.log(`Deployer: ${deployer.address}\n`);

  // ── MockUSDC ──────────────────────────────────────────────
  const MockUSDC = await ethers.getContractFactory("MockUSDC");
  const usdc = await MockUSDC.deploy(config.mockUSDC.initialSupply);
  await usdc.waitForDeployment();
  console.log(`MockUSDC             → ${usdc.target}`);
  console.log(`  Initial supply     : ${ethers.formatUnits(config.mockUSDC.initialSupply, 6)} USDC`);

  // ── SubscriptionManager ───────────────────────────────────
  const SubscriptionManager = await ethers.getContractFactory("SubscriptionManager");
  const manager = await SubscriptionManager.deploy(
    usdc.target,
    config.subscriptionManager.monthlyPrice
  );
  await manager.waitForDeployment();
  console.log(`SubscriptionManager  → ${manager.target}`);
  console.log(`  Monthly price      : ${ethers.formatUnits(config.subscriptionManager.monthlyPrice, 6)} USDC`);

  // ── Persist addresses so other scripts can pick them up ───
  const addresses = {
    network: network.name,
    deployer: deployer.address,
    mockUSDC: usdc.target,
    subscriptionManager: manager.target,
    deployedAt: new Date().toISOString(),
  };

  const outDir = path.join(__dirname, "..", "deployments");
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const outFile = path.join(outDir, `${network.name}.json`);
  fs.writeFileSync(outFile, JSON.stringify(addresses, null, 2));
  console.log(`\nAddresses saved to ${outFile}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
