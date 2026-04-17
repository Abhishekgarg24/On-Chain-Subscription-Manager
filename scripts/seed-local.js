const { ethers, network } = require("hardhat");
const fs = require("fs");
const path = require("path");
const config = require("../deploy.config");

async function main() {
  // ── Load deployed addresses ───────────────────────────────
  const addrFile = path.join(
    __dirname, "..", "deployments", `${network.name}.json`
  );

  if (!fs.existsSync(addrFile)) {
    console.error(`No deployment found for network "${network.name}". Run deploy first.`);
    process.exitCode = 1;
    return;
  }

  const addresses = JSON.parse(fs.readFileSync(addrFile, "utf8"));
  const usdc = await ethers.getContractAt("MockUSDC", addresses.mockUSDC);
  const manager = await ethers.getContractAt(
    "SubscriptionManager",
    addresses.subscriptionManager
  );

  const signers = await ethers.getSigners();
  const { fundAmount, accountsToFund, autoSubscribeFirst } = config.localSeed;
  const usersToFund = signers.slice(1, 1 + accountsToFund);

  console.log(`\nSeeding ${usersToFund.length} accounts on "${network.name}"...\n`);

  // ── Fund each user with USDC and approve the manager ──────
  for (const user of usersToFund) {
    await usdc.mint(user.address, fundAmount);
    await usdc.connect(user).approve(manager.target, ethers.MaxUint256);

    console.log(
      `  ${user.address}  →  ${ethers.formatUnits(fundAmount, 6)} USDC  ✓ approved`
    );
  }

  // ── Auto-subscribe the first funded account ───────────────
  if (autoSubscribeFirst && usersToFund.length > 0) {
    const firstUser = usersToFund[0];
    await manager.connect(firstUser).subscribe();

    const expiry = await manager.subscriptionExpiry(firstUser.address);
    const expiryDate = new Date(Number(expiry) * 1000).toISOString();

    console.log(
      `\n  ${firstUser.address}  subscribed — expires ${expiryDate}`
    );
  }

  console.log("\nLocal seed complete.\n");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
