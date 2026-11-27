// Hardhat configuration
require("@nomicfoundation/hardhat-toolbox");
// Optional blockchain/.env with SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY, ETHERSCAN_API_KEY (see .env.example)
try {
  require("dotenv").config({ path: require("path").join(__dirname, ".env") });
} catch {
  /* dotenv not installed: use the shell environment */
}

// When running `npx hardhat node`, also mine a block every 2 seconds. Without this the local
// chain only mines when a transaction arrives, so block.timestamp (used for delegation and
// grant expiry) stays frozen while the app is idle and expired rights still look active.
// Real networks produce blocks every ~12 s. Unit tests keep plain automine so they stay
// deterministic.
const runningNode = process.argv.includes("node");

const { SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY, ETHERSCAN_API_KEY } = process.env;
const deployerKey = DEPLOYER_PRIVATE_KEY ? [DEPLOYER_PRIVATE_KEY.startsWith("0x") ? DEPLOYER_PRIVATE_KEY : `0x${DEPLOYER_PRIVATE_KEY}`] : [];

module.exports = {
  solidity: {
    version: "0.8.24",
    // runs: 1 optimizes for small bytecode: the contract must stay under the 24 KB limit
    // enforced by Sepolia and mainnet (it is ~23.6 KB).
    settings: { optimizer: { enabled: true, runs: 1 }, viaIR: true },
  },
  networks: {
    hardhat: runningNode ? { mining: { auto: true, interval: 2000 } } : {},
    // `npx hardhat node` starts this local chain (chainId 31337, 20 funded test accounts)
    localhost: { url: "http://127.0.0.1:8545" },
    // Public Ethereum testnet. Needs SEPOLIA_RPC_URL (Alchemy/Infura) and a funded DEPLOYER_PRIVATE_KEY.
    sepolia: { url: SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com", chainId: 11155111, accounts: deployerKey },
  },
  // `npx hardhat verify --network sepolia <address>` publishes the source on Etherscan
  etherscan: { apiKey: ETHERSCAN_API_KEY || "" },
  sourcify: { enabled: false },
};
