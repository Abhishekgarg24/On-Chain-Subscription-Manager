# Kalp Subscription

Hardhat 2 project for Solidity smart contract development.

## Prerequisites

- Node.js >= 18
- npm >= 9

## Quick Start

```bash
npm install
npm run compile
npm test
```

## Available Scripts

| Command             | Description                             |
|---------------------|-----------------------------------------|
| `npm run compile`   | Compile Solidity contracts              |
| `npm test`          | Run tests with Hardhat                  |
| `npm run deploy:local` | Deploy to in-memory Hardhat network  |
| `npm run node`      | Start a local Hardhat JSON-RPC node     |
| `npm run clean`     | Clear cache and artifacts               |
| `npm run coverage`  | Generate test coverage report           |

## Project Structure

```
contracts/    — Solidity source files
scripts/      — Deployment and automation scripts
test/         — Test files (Mocha + Chai + Ethers.js)
hardhat.config.js — Hardhat configuration
```

## Deploying to a Live Network

1. Copy `.env.example` to `.env` and fill in your keys.
2. Uncomment the network config in `hardhat.config.js`.
3. Run: `npx hardhat run scripts/deploy.js --network sepolia`
