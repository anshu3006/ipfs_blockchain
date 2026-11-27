// Deployment script
// Deploys FileStorage and writes its address + ABI where the backend and frontend can read it.
//   local:   npm run deploy           (Hardhat node on 127.0.0.1:8545)
//   testnet: npm run deploy:sepolia   (needs blockchain/.env, see .env.example)
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

const EXPLORERS = { 11155111: "https://sepolia.etherscan.io" };

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) throw new Error("No deployer account. Set DEPLOYER_PRIVATE_KEY in blockchain/.env.");
  console.log(`Deploying from ${deployer.address} on ${hre.network.name}…`);

  const contract = await hre.ethers.deployContract("FileStorage");
  await contract.waitForDeployment();
  const receipt = await contract.deploymentTransaction().wait();

  const address = await contract.getAddress();
  const { chainId } = await hre.ethers.provider.getNetwork();
  console.log(`FileStorage deployed to ${address} (chainId ${chainId}, block ${receipt.blockNumber})`);
  console.log(`Admin account: ${deployer.address}`);
  const explorer = EXPLORERS[Number(chainId)];
  if (explorer) console.log(`Etherscan: ${explorer}/address/${address}`);

  const artifact = await hre.artifacts.readArtifact("FileStorage");
  const info = {
    address,
    chainId: Number(chainId),
    network: hre.network.name,
    // The backend reads events from this block on, instead of from block 0 (matters on public chains)
    deployBlock: receipt.blockNumber,
    deployTx: receipt.hash,
    explorer: explorer || null,
    abi: artifact.abi,
  };

  const root = path.join(__dirname, "..", "..");
  const targets = [path.join(root, "backend", "config", "contract.json"), path.join(root, "frontend", "src", "contract.json")];
  // Public networks also get contract.<network>.json, which is NOT git-ignored: commit it so the
  // hosted backend (CONTRACT_NETWORK=sepolia) and frontend (VITE_CONTRACT_NETWORK=sepolia) find it.
  if (!["localhost", "hardhat"].includes(hre.network.name)) {
    targets.push(
      path.join(root, "backend", "config", `contract.${hre.network.name}.json`),
      path.join(root, "frontend", "src", `contract.${hre.network.name}.json`)
    );
  }
  for (const target of targets) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(info, null, 2));
    console.log(`Wrote ${path.relative(path.join(__dirname, "..", ".."), target)}`);
  }
  if (hre.network.name === "sepolia") {
    console.log("\nNext: verify the source so anyone can read it on Etherscan:");
    console.log(`  npx hardhat verify --network sepolia ${address}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
