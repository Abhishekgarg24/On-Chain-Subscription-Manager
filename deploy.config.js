/**
 * Central deploy parameters — tweak values here instead of hunting through scripts.
 *
 * All USDC amounts use 6 decimals (1 USDC = 1_000_000).
 */
module.exports = {
  mockUSDC: {
    initialSupply: 1_000_000_000_000n, // 1,000,000 USDC minted to deployer
  },

  subscriptionManager: {
    monthlyPrice: 10_000_000n, // 10 USDC per month
  },

  localSeed: {
    fundAmount: 500_000_000n, // 500 USDC given to each test user
    accountsToFund: 3, // number of hardhat signers (after deployer) to fund
    autoSubscribeFirst: true, // first funded account subscribes automatically
  },
};
