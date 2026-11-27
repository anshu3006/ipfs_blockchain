# Deploying to the internet (all free tiers)

| Part | Where | Why |
|---|---|---|
| Smart contract | **Sepolia** testnet | Public chain: anyone can open the contract and every transaction on **sepolia.etherscan.io** |
| Encrypted files | **Pinata** (IPFS pinning) | Real IPFS CIDs, reachable from anywhere |
| Wrapped file keys | **Upstash Redis** | Render's disk is wiped on every deploy/restart; keys must survive or files become unreadable |
| Backend API | **Render** (web service) | Runs `backend/` (Express) |
| Frontend | **Vercel** | Builds and hosts `frontend/` (Vite) |

Order matters: contract → Pinata/Upstash → backend → frontend → update CORS.

## 0. Accounts you need (free)

- MetaMask with a **fresh test wallet** (never one holding real money). This wallet becomes the contract **admin**.
- Sepolia test ETH for it: any Sepolia faucet (e.g. Google Cloud Web3 faucet, Alchemy faucet). ~0.05 ETH is plenty.
- **Alchemy** (or Infura) → create an app on *Ethereum Sepolia* → copy the HTTPS URL.
- **Etherscan** → API key (optional, to publish the source code).
- **Pinata** → *API Keys* → new key (Admin or pinFileToIPFS + unpin) → copy the **JWT**. *Gateways* → copy your gateway domain (`xyz.mypinata.cloud`).
- **Upstash** → create a Redis database → *REST API* → copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
- **Render** and **Vercel** accounts linked to your GitHub; push this project to a GitHub repo.

## 1. Contract on Sepolia

```bash
cd blockchain
cp .env.example .env        # fill SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY, ETHERSCAN_API_KEY
npm test                    # 61 tests should pass
npm run deploy:sepolia
npx hardhat verify --network sepolia <address printed above>
```

The deploy writes `backend/config/contract.sepolia.json` and `frontend/src/contract.sepolia.json`
(address, ABI, deploy block, Etherscan URL). **Commit both files** — the hosted backend and frontend read them.

```bash
git add backend/config/contract.sepolia.json frontend/src/contract.sepolia.json
git commit -m "Sepolia deployment" && git push
```

Open the printed `https://sepolia.etherscan.io/address/0x…` link: that is what you show in the demo.

## 2. Backend on Render

Render → **New + → Blueprint** → pick the repo. `render.yaml` sets everything up; it asks for:

| Variable | Value |
|---|---|
| `RPC_URL` | your Alchemy Sepolia URL |
| `FRONTEND_ORIGIN` | leave `*` for now; set to the Vercel URL in step 4 |
| `MASTER_KEY` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` — keep a copy, never change it |
| `PINATA_JWT`, `PINATA_GATEWAY` | from Pinata |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | from Upstash |

Already set by the blueprint: `CONTRACT_NETWORK=sepolia`, `IPFS_MODE=pinata`, `KEY_STORE=upstash`, random `JWT_SECRET`.

Check `https://<service>.onrender.com/api/health`: `blockchain.connected: true, chainId: 11155111`,
`ipfs.using: "pinata"`, `keyStore: "upstash"`.

Free Render services sleep after ~15 minutes idle; the first request then takes ~30–50 s. Open the health URL a minute before your demo.

## 3. Frontend on Vercel

Vercel → **Add New → Project** → import the repo → **Root Directory: `frontend`** (Vite is detected; `vercel.json` handles the rest).
Environment variables:

| Variable | Value |
|---|---|
| `VITE_API_URL` | `https://<service>.onrender.com/api` |
| `VITE_CONTRACT_NETWORK` | `sepolia` |

Deploy and note the URL, e.g. `https://secure-ipfs.vercel.app`.

## 4. Lock CORS

Render → service → Environment → `FRONTEND_ORIGIN=https://secure-ipfs.vercel.app` (comma-separate several, e.g. add `http://localhost:5173`). Save (Render redeploys).

## 5. First use

1. Open the Vercel URL, MetaMask on **Sepolia** with the deployer wallet → Connect → Admin page → register yourself and the other demo wallets (each needs a little Sepolia ETH to send transactions).
2. Upload, request, approve… exactly as locally. Every action links to Etherscan (Audit log → transaction → *View on Etherscan*).

## Troubleshooting

- **"Contract not deployed (contract.sepolia.json missing)"** — the file isn't committed, or `CONTRACT_NETWORK` is wrong.
- **CORS error in the browser console** — `FRONTEND_ORIGIN` must match the Vercel URL exactly (no trailing slash).
- **Audit log slow the first time** — the backend reads all events from the deploy block, in chunks (`LOG_CHUNK_SIZE`, halved automatically if the RPC refuses), then caches them.
- **"Decryption key not found"** on Render — `KEY_STORE` was `file` when the file was uploaded; those keys were lost on restart. Re-upload after setting `KEY_STORE=upstash`.
- **Transactions fail with "insufficient funds"** — that wallet needs Sepolia ETH from a faucet.
