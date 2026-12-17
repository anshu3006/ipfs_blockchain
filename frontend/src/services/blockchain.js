// Blockchain service
// Sends FileStorage transactions from the user's MetaMask wallet.
import { ethers } from "ethers";

// contract.json is written by `npm run deploy` in blockchain/. Loaded via glob so the
// app still builds (and shows a helpful message) before the contract is deployed.
// VITE_CONTRACT_NETWORK=sepolia (set on Vercel) uses contract.sepolia.json instead.
const found = import.meta.glob("../contract*.json", { eager: true, import: "default" });
const network = import.meta.env.VITE_CONTRACT_NETWORK;
export const contractInfo = found[network ? `../contract.${network}.json` : "../contract.json"] || null;

// Mirrors the contract's VersionReason enum.
const VERSION_REASON = { Initial: 0, Revocation: 1, KeyCompromise: 2, ContentUpdate: 3 };

let signer = null;

export function setSigner(value) {
  signer = value;
}

function contract() {
  if (!contractInfo) throw new Error("Contract not deployed. Run `npm run deploy` in blockchain/.");
  if (!signer) throw new Error("Wallet not connected");
  return new ethers.Contract(contractInfo.address, contractInfo.abi, signer);
}

/** Digs the most useful message out of MetaMask / ethers errors (which nest them several levels deep). */
export function readableError(err) {
  if (err?.code === "ACTION_REJECTED" || err?.code === 4001 || err?.info?.error?.code === 4001 || err?.error?.code === 4001) {
    return "Request rejected in MetaMask";
  }
  const candidates = [
    err?.reason,
    err?.revert?.args?.[0],
    err?.info?.error?.data?.originalError?.message,
    err?.info?.error?.data?.message,
    err?.info?.error?.message,
    err?.error?.data?.originalError?.message,
    err?.error?.data?.message,
    err?.error?.message,
    err?.data?.message,
    err?.shortMessage,
    err?.message,
  ].filter((m) => typeof m === "string" && m && !/could not coalesce error/i.test(m));
  let reason = candidates[0] || err?.shortMessage || err?.message || "Something went wrong";
  if (/nonce too (high|low)|invalid block tag|Nonce mismatch/i.test(reason)) {
    return "MetaMask still remembers transactions from an earlier run of the local chain (npm start always starts a fresh, empty chain). Fix: MetaMask → Settings → Advanced → Clear activity tab data, then try again. Do this once for each account you use.";
  }
  if (/Failed to fetch|ECONNREFUSED|fetch failed|could not coalesce/i.test(reason)) {
    reason += " — MetaMask could not talk to the local chain. In MetaMask open the Hardhat Local network settings and check: RPC URL http://127.0.0.1:8545, Chain ID 31337.";
  }
  return String(reason)
    .replace(/^execution reverted:?\s*/i, "")
    .replace(/^Error: VM Exception.*reverted with reason string '(.*)'$/, "$1");
}

async function send(method, ...args) {
  try {
    const tx = await contract()[method](...args);
    return await tx.wait();
  } catch (err) {
    throw new Error(readableError(err));
  }
}

function findEvent(receipt, name) {
  const iface = contract().interface;
  for (const log of receipt.logs) {
    try {
      const parsed = iface.parseLog(log);
      if (parsed?.name === name) return parsed;
    } catch {
      /* log from another contract */
    }
  }
  return null;
}

export const chain = {
  /** Hands the admin role to another wallet. The caller stops being admin. */
  transferAdmin: (address) => send("transferAdmin", address),

  registerUser: (address, role, department, organization) =>
    send("registerUser", address, role, department, organization),
  /** extra = { year: "4", … } — extra attributes usable in AND/OR policies */
  registerUserWithAttributes: (address, role, department, organization, extra = {}) => {
    const keys = Object.keys(extra).filter((k) => extra[k] !== undefined && extra[k] !== "");
    return keys.length
      ? send("registerUserWithAttributes", address, role, department, organization, keys, keys.map((k) => extra[k]))
      : send("registerUser", address, role, department, organization);
  },

  uploadFile: async (cid, name, contentHash, policy) => {
    const receipt = await send("uploadFile", cid, name, contentHash, policy.role, policy.department, policy.organization);
    const event = findEvent(receipt, "FileUploaded");
    return { txHash: receipt.hash, fileId: event ? Number(event.args.fileId) : null };
  },

  /** rules = Condition[] from utils/policy groupsToRules() */
  uploadFileWithRules: async (cid, name, contentHash, rules) => {
    const receipt = await send("uploadFileWithRules", cid, name, contentHash, rules);
    const event = findEvent(receipt, "FileUploaded");
    return { txHash: receipt.hash, fileId: event ? Number(event.args.fileId) : null };
  },
  setPolicyRules: (fileId, rules) => send("setPolicyRules", fileId, rules),
  updatePolicy: (fileId, policy) =>
    send("updatePolicy", fileId, policy.role, policy.department, policy.organization),

  // Approval workflow (US-19)
  /** duration = seconds wanted (0 = no expiry) */
  submitAccessRequest: async (fileId, duration, message) => {
    const receipt = await send("submitAccessRequest", fileId, duration, message);
    const event = findEvent(receipt, "AccessRequestSubmitted");
    return { txHash: receipt.hash, requestId: event ? Number(event.args.requestId) : null };
  },
  /** expiresAt = unix seconds, or 0 to use the duration the requester asked for */
  approveRequest: (requestId, expiresAt = 0) => send("approveRequest", requestId, expiresAt),
  rejectRequest: (requestId, reason) => send("rejectRequest", requestId, reason),
  cancelRequest: (requestId) => send("cancelRequest", requestId),
  /** expiresAt = unix seconds, or null for no expiry (a delegate's grant still ends with its delegation). */
  grantAccess: (fileId, address, expiresAt = null) =>
    expiresAt ? send("grantTemporaryAccess", fileId, address, expiresAt) : send("grantAccess", fileId, address),
  revokeAccess: (fileId, address) => send("revokeAccess", fileId, address),
  delegateManagement: (fileId, address, expiresAt) => send("delegateManagement", fileId, address, expiresAt),
  rotateKey: (fileId, newCid, reason) => send("rotateKey", fileId, newCid, VERSION_REASON[reason]),
  revokeAndRotate: (fileId, address, newCid) => send("revokeAndRotate", fileId, address, newCid),
  addVersion: (fileId, newCid, contentHash) => send("addVersion", fileId, newCid, contentHash),
  revokeDelegation: (fileId, address) => send("revokeDelegation", fileId, address),
  setFileActive: (fileId, active) => send("setFileActive", fileId, active),

  /** Records the access attempt on-chain (audit log) and returns the decision. */
  requestAccess: async (fileId) => {
    const receipt = await send("requestAccess", fileId);
    const event = findEvent(receipt, "AccessRequested");
    return { txHash: receipt.hash, granted: event ? event.args.granted : false };
  },
};
