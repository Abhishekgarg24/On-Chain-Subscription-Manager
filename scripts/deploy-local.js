/**
 * All-in-one local deployment: compile → deploy → seed.
 * Run with:  npx hardhat run scripts/deploy-local.js --network localhost
 *       or:  npm run deploy:local   (against a running hardhat node)
 *       or:  npm run deploy:memory  (in-process, no node needed)
 */
const { run } = require("hardhat");

async function main() {
  console.log("═══════════════════════════════════════════");
  console.log("  STEP 1 — Compile contracts");
  console.log("═══════════════════════════════════════════");
  await run("compile");

  console.log("\n═══════════════════════════════════════════");
  console.log("  STEP 2 — Deploy contracts");
  console.log("═══════════════════════════════════════════");
  await run("run", { script: "scripts/deploy.js" });

  console.log("\n═══════════════════════════════════════════");
  console.log("  STEP 3 — Seed local accounts");
  console.log("═══════════════════════════════════════════");
  await run("run", { script: "scripts/seed-local.js" });

  console.log("═══════════════════════════════════════════");
  console.log("  All done — contracts deployed & seeded");
  console.log("═══════════════════════════════════════════\n");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
