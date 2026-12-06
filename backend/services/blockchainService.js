// Blockchain service
// Read-only connection to the FileStorage contract. Users send transactions
// themselves from MetaMask; the backend only reads state to enforce access.
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

// CONTRACT_NETWORK=sepolia reads config/contract.sepolia.json (committed for hosting); default contract.json
const CONFIG = path.join(
  __dirname,
  "..",
  "config",
  process.env.CONTRACT_NETWORK ? `contract.${process.env.CONTRACT_NETWORK}.json` : "contract.json"
);

let cached = null;
let config = null;

function loadConfig() {
  if (config) return config;
  if (!fs.existsSync(CONFIG)) {
    throw Object.assign(
      new Error(`Contract not deployed (${path.basename(CONFIG)} missing). Run \`npm run deploy\` in blockchain/ first.`),
      { status: 503 }
    );
  }
  config = JSON.parse(fs.readFileSync(CONFIG, "utf8"));
  return config;
}

function rpcUrls() {
  return (process.env.RPC_URL || "http://127.0.0.1:8545")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
}

function makeContract(url) {
  const { address, abi } = loadConfig();
  const provider = new ethers.JsonRpcProvider(url, undefined, {
    // Hardhat mines every 2 s; public RPCs rate-limit, so don't poll more than needed.
    pollingInterval: 4000,
  });
  return new ethers.Contract(address, abi, provider);
}

function getContract() {
  if (cached) return cached;
  cached = makeContract(rpcUrls()[0]);
  return cached;
}

// Extra endpoints (RPC_URL may list several, comma-separated) are only used to re-read event
// logs when the main one cannot serve a block range.
let backups = null;
function logReaders() {
  if (!backups) backups = rpcUrls().slice(1).map(makeContract);
  return [getContract(), ...backups];
}

const provider = () => getContract().runner.provider;

// Mirror the contract's enums.
const VERSION_REASONS = ["Initial", "Revocation", "KeyCompromise", "ContentUpdate"];
const OPS = ["Equals", "NotEquals"];
const REQUEST_STATUS = ["Pending", "Approved", "Rejected", "Cancelled"];
const FOREVER = 2n ** 64n - 1n;

function toDate(seconds) {
  seconds = BigInt(seconds);
  if (seconds === 0n) return null;
  return seconds >= FOREVER ? null : new Date(Number(seconds) * 1000).toISOString();
}

function formatRules(rules) {
  return rules.map((r) => ({ group: Number(r.group), attr: r.attr, op: OPS[Number(r.op)] || "Equals", value: r.value }));
}

function formatFile(f, rules = []) {
  return {
    id: Number(f.id),
    owner: f.owner,
    cid: f.cid,
    name: f.name,
    contentHash: f.contentHash,
    policy: {
      role: f.policy.role,
      department: f.policy.department,
      organization: f.policy.organization,
      rules: formatRules(rules),
    },
    active: f.active,
    uploadedAt: new Date(Number(f.uploadedAt) * 1000).toISOString(),
    version: Number(f.version),
  };
}

/** Every version of a file, oldest first; version numbers start at 1. */
async function getVersions(id) {
  const versions = await getContract().getVersions(id);
  return versions.map((v, i) => ({
    version: i + 1,
    cid: v.cid,
    contentHash: v.contentHash,
    reason: VERSION_REASONS.at(Number(v.reason)),
    by: v.by,
    createdAt: new Date(Number(v.createdAt) * 1000).toISOString(),
  }));
}

async function getFile(id) {
  try {
    const contract = getContract();
    const [file, rules] = await Promise.all([contract.getFile(id), contract.getPolicyRules(id)]);
    return formatFile(file, rules);
  } catch (err) {
    if (/File does not exist/.test(err.shortMessage || err.message)) {
      throw Object.assign(new Error("File does not exist"), { status: 404 });
    }
    throw err;
  }
}

/** role/department/organization plus extra attributes, e.g. { extra: { year: "4" } } */
async function getUser(address) {
  const contract = getContract();
  const [u, [keys, values]] = await Promise.all([contract.getUser(address), contract.getUserExtraAttributes(address)]);
  const extra = {};
  keys.forEach((k, i) => (extra[k] = values[i]));
  return { role: u.role, department: u.department, organization: u.organization, registered: u.registered, extra };
}

async function canAccess(id, address) {
  return getContract().canAccess(id, address);
}

async function isRevoked(id, address) {
  return getContract().revoked(id, address);
}

/** The explicit grant for this user, if it is currently active. expiresAt null = never expires. */
async function getActiveGrant(id, address) {
  const contract = getContract();
  if (!(await contract.hasActiveGrant(id, address))) return null;
  const [expiresAt, by] = await Promise.all([contract.grantExpiry(id, address), contract.grantedBy(id, address)]);
  return { expiresAt: toDate(expiresAt), by };
}

/** All explicit grants on a file that are active now (for the owner's countdown list). */
async function getActiveGrants(id) {
  const contract = getContract();
  const grantees = await contract.getGrantees(id);
  const rows = await Promise.all(
    grantees.map(async (address) => {
      const [active, revoked] = await Promise.all([contract.hasActiveGrant(id, address), contract.revoked(id, address)]);
      if (!active || revoked) return null;
      return { address, ...(await getActiveGrant(id, address)) };
    })
  );
  return rows.filter(Boolean);
}

async function isDelegate(id, address) {
  return getContract().isDelegate(id, address);
}

async function getDelegates(id) {
  const [delegates, expiries] = await getContract().getDelegates(id);
  return delegates.map((address, i) => ({ address, expiresAt: toDate(expiries[i]) }));
}

/** Files `address` may currently manage as a delegate, each with when that right ends. */
async function getManagedFiles(address) {
  const contract = getContract();
  const ids = await contract.getManagedFiles(address);
  return Promise.all(
    ids.map(async (id) => ({
      ...(await getFile(id)),
      delegationExpiresAt: toDate(await contract.delegationExpiry(id, address)),
    }))
  );
}

async function getFilesByOwner(address) {
  const ids = await getContract().getFilesByOwner(address);
  return Promise.all(ids.map((id) => getFile(id)));
}

async function getAccessibleFiles(address) {
  const ids = await getContract().getAccessibleFiles(address);
  return Promise.all(ids.map((id) => getFile(id)));
}

async function getAdmin() {
  return getContract().admin();
}

async function getFileCount() {
  return Number(await getContract().fileCount());
}

// ---------------------------------------------------------------- approval requests (US-19)

function formatRequest(r) {
  return {
    id: Number(r.id),
    fileId: Number(r.fileId),
    requester: r.requester,
    duration: Number(r.duration), // seconds; 0 = no expiry asked
    message: r.message,
    status: REQUEST_STATUS[Number(r.status)],
    createdAt: toDate(r.createdAt),
    decidedAt: toDate(r.decidedAt),
    decidedBy: r.decidedBy === ethers.ZeroAddress ? null : r.decidedBy,
    grantExpiresAt: r.grantExpiresAt === 0n ? null : toDate(r.grantExpiresAt),
    grantForever: r.grantExpiresAt === FOREVER,
    response: r.response,
  };
}

async function getFileRequests(fileId) {
  return (await getContract().getFileRequests(fileId)).map(formatRequest);
}

async function getUserRequests(address) {
  return (await getContract().getUserRequests(address)).map(formatRequest);
}

// ---------------------------------------------------------------- events / audit log

/** Turns ethers' decoded values into plain JSON (numbers, null for "forever", enum names). */
function plain(value, param) {
  if (param.baseType === "array") return Array.from(value).map((v) => plain(v, param.arrayChildren));
  if (param.baseType === "tuple") {
    const out = {};
    param.components.forEach((c, i) => (out[c.name] = plain(value[i], c)));
    return out;
  }
  if (param.name === "reason" && param.type === "uint8") return VERSION_REASONS.at(Number(value));
  if (param.name === "op" && param.type === "uint8") return OPS[Number(value)];
  if (param.name === "status" && param.type === "uint8") return REQUEST_STATUS[Number(value)];
  if (typeof value === "bigint") return value >= FOREVER ? null : Number(value);
  return value;
}

function decodeArgs(fragment, values) {
  const args = {};
  fragment.inputs.forEach((input, i) => (args[input.name] = plain(values[i], input)));
  return args;
}

// Events are read once and cached; later calls only fetch new blocks. Public RPCs limit the
// block range of eth_getLogs, so logs are read in chunks (LOG_CHUNK_SIZE, halved on error).
const logCache = { lastBlock: null, entries: [], syncing: null, gaps: [] };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// "the range you asked for is too wide" -> halve the chunk. Anything else (a pruned node behind a
// public endpoint, a rate limit, a hiccup) -> worth retrying, then worth trying another endpoint.
const TOO_WIDE = /too large|too many results|more than|exceed|range|limit/i;
function isTooWide(err) {
  const msg = `${err?.error?.message || ""} ${err?.shortMessage || ""} ${err?.message || ""}`;
  return TOO_WIDE.test(msg) && !/pruned|unavailable/i.test(msg);
}

/** Reads one block range, retrying and falling back to the other endpoints before giving up. */
async function readLogs(from, to) {
  let lastErr;
  for (const contract of logReaders()) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await contract.queryFilter("*", from, to);
      } catch (err) {
        lastErr = err;
        if (isTooWide(err)) throw Object.assign(err, { tooWide: true });
        if (attempt < 2) await sleep(250 * 2 ** attempt);
      }
    }
  }
  throw lastErr;
}
const blockTimes = new Map();

async function blockTime(blockNumber) {
  if (!blockTimes.has(blockNumber)) {
    let block = null;
    let lastErr = null;
    for (const reader of logReaders()) {
      try {
        block = await reader.runner.provider.getBlock(blockNumber);
        if (block) break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!block) throw lastErr || new Error(`Block ${blockNumber} not available`);
    blockTimes.set(blockNumber, new Date(block.timestamp * 1000).toISOString());
  }
  return blockTimes.get(blockNumber);
}

async function addEntries(logs) {
  for (const log of logs) {
    if (!log.fragment) continue;
    logCache.entries.push({
      event: log.fragment.name,
      args: decodeArgs(log.fragment, log.args),
      blockNumber: log.blockNumber,
      txHash: log.transactionHash,
      logIndex: log.index,
      timestamp: await blockTime(log.blockNumber),
    });
  }
}

function sortEntries() {
  logCache.entries.sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
}

async function syncLogs() {
  if (logCache.syncing) return logCache.syncing;
  logCache.syncing = (async () => {
    const latest = await provider().getBlockNumber();
    const start = loadConfig().deployBlock || 0;
    if (logCache.lastBlock === null || latest < logCache.lastBlock) {
      // first run, or the local chain was restarted
      logCache.lastBlock = start - 1;
      logCache.entries = [];
      logCache.gaps = [];
      blockTimes.clear();
    }
    // Ranges an endpoint could not serve earlier are retried first, so a temporary failure
    // fills itself in on the next poll instead of leaving a hole in the audit log.
    if (logCache.gaps.length) {
      const pending = logCache.gaps.splice(0, logCache.gaps.length);
      for (const [from, to] of pending) {
        try {
          await addEntries(await readLogs(from, to));
        } catch {
          logCache.gaps.push([from, to]);
        }
      }
      sortEntries();
    }

    let chunk = Number(process.env.LOG_CHUNK_SIZE) || 5000;
    let from = logCache.lastBlock + 1;
    const startedAt = logCache.lastBlock;
    const gapsBefore = logCache.gaps.length;
    let read = 0;
    let lastErr = null;
    while (from <= latest) {
      const to = Math.min(from + chunk - 1, latest);
      let logs;
      try {
        logs = await readLogs(from, to);
      } catch (err) {
        if (err.tooWide && chunk > 10) {
          chunk = Math.floor(chunk / 2);
          continue;
        }
        // Keep the rest of the history usable: remember the range and carry on.
        lastErr = err;
        logCache.gaps.push([from, to]);
        logCache.lastBlock = to;
        from = to + 1;
        continue;
      }
      read++;
      await addEntries(logs);
      logCache.lastBlock = to;
      from = to + 1;
    }
    // Nothing at all could be read: the endpoint is down, so say so instead of
    // pretending the audit log is empty.
    if (!read && lastErr) {
      logCache.gaps.length = gapsBefore;
      logCache.lastBlock = startedAt;
      throw lastErr;
    }
  })();
  try {
    await logCache.syncing;
  } finally {
    logCache.syncing = null;
  }
}

const PARTY_FIELDS = ["user", "owner", "by", "delegate", "requester", "oldAdmin", "newAdmin"];

/** All contract events, newest first, as the audit log. Filters: fileId, address, since (ISO). */
async function getAuditLog({ fileId, address, since } = {}) {
  await syncLogs();
  const a = address?.toLowerCase();
  const sinceMs = since ? Date.parse(since) : null;
  return logCache.entries
    .filter((e) => fileId === undefined || e.args.fileId === fileId)
    .filter((e) => !a || PARTY_FIELDS.some((k) => typeof e.args[k] === "string" && e.args[k].toLowerCase() === a))
    .filter((e) => !sinceMs || Date.parse(e.timestamp) >= sinceMs)
    .slice()
    .reverse();
}

/** Everything about one transaction (US-34): block, gas, fee, the function called and its events. */
async function getTransactionDetails(hash) {
  const contract = getContract();
  const p = provider();
  const [tx, receipt] = await Promise.all([p.getTransaction(hash), p.getTransactionReceipt(hash)]);
  if (!tx || !receipt) throw Object.assign(new Error("Transaction not found"), { status: 404 });
  const [block, latest] = await Promise.all([p.getBlock(receipt.blockNumber), p.getBlockNumber()]);
  const address = (await contract.getAddress()).toLowerCase();

  let call = null;
  try {
    const parsed = contract.interface.parseTransaction({ data: tx.data, value: tx.value });
    if (parsed) call = { name: parsed.name, signature: parsed.signature, args: decodeArgs(parsed.fragment, parsed.args) };
  } catch {
    /* not a FileStorage call (e.g. the deployment) */
  }
  if (!call && !tx.to) call = { name: "constructor", signature: "deploy FileStorage", args: {} };

  const events = [];
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== address) continue;
    try {
      const parsed = contract.interface.parseLog(log);
      if (parsed) events.push({ event: parsed.name, logIndex: log.index, args: decodeArgs(parsed.fragment, parsed.args) });
    } catch {
      /* unknown log */
    }
  }

  const gasPrice = receipt.gasPrice ?? tx.gasPrice ?? 0n;
  const fee = receipt.gasUsed * gasPrice;
  const { explorer } = loadConfig();
  return {
    hash: receipt.hash,
    status: receipt.status === 1 ? "success" : "failed",
    blockNumber: receipt.blockNumber,
    blockHash: receipt.blockHash,
    timestamp: new Date(block.timestamp * 1000).toISOString(),
    confirmations: latest - receipt.blockNumber + 1,
    from: tx.from,
    to: tx.to,
    nonce: tx.nonce,
    gasLimit: tx.gasLimit.toString(),
    gasUsed: receipt.gasUsed.toString(),
    gasUsedPercent: Number((receipt.gasUsed * 10000n) / tx.gasLimit) / 100,
    gasPriceGwei: ethers.formatUnits(gasPrice, "gwei"),
    feeEth: ethers.formatEther(fee),
    call,
    events,
    explorerUrl: explorer ? `${explorer}/tx/${receipt.hash}` : null,
  };
}

async function status() {
  try {
    const contract = getContract();
    const network = await contract.runner.provider.getNetwork();
    const { explorer, deployBlock } = loadConfig();
    const address = await contract.getAddress();
    const block = await contract.runner.provider.getBlock("latest");
    return {
      connected: true,
      // lets the web app align its countdowns with the chain's clock
      blockNumber: block.number,
      blockTimestamp: block.timestamp,
      chainId: Number(network.chainId),
      contract: address,
      deployBlock: deployBlock ?? null,
      explorerUrl: explorer ? `${explorer}/address/${address}` : null,
      // block ranges the RPC endpoint could not serve yet; they are retried on every poll
      historyGaps: logCache.gaps.length,
    };
  } catch (err) {
    return { connected: false, error: err.shortMessage || err.message };
  }
}

module.exports = {
  getFile,
  getUser,
  canAccess,
  isRevoked,
  getActiveGrant,
  getActiveGrants,
  isDelegate,
  getDelegates,
  getManagedFiles,
  getVersions,
  VERSION_REASONS,
  getFilesByOwner,
  getAccessibleFiles,
  getAdmin,
  getFileCount,
  getFileRequests,
  getUserRequests,
  getAuditLog,
  getTransactionDetails,
  status,
};
