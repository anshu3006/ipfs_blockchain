// IPFS service
// Where the (already encrypted) files go. IPFS_MODE:
//   auto   (default) local Kubo node if running, otherwise the local "mock" store in uploads/
//   kubo   local IPFS Kubo node (IPFS_API_URL, default http://127.0.0.1:5001)
//   pinata Pinata pinning service — use this when the backend is hosted (Render etc.).
//          Needs PINATA_JWT; PINATA_GATEWAY is your gateway domain (e.g. xyz.mypinata.cloud).
//   mock   local folder only (demo without IPFS)
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const API = () => (process.env.IPFS_API_URL || "http://127.0.0.1:5001").replace(/\/$/, "");
const MODE = () => (process.env.IPFS_MODE || "auto").toLowerCase();
const PINATA_API = () => (process.env.PINATA_API_URL || "https://api.pinata.cloud").replace(/\/$/, "");
const PINATA_GATEWAY = () => {
  const g = (process.env.PINATA_GATEWAY || "gateway.pinata.cloud").replace(/\/$/, "");
  return /^https?:\/\//.test(g) ? g : `https://${g}`;
};
const MOCK_DIR = path.join(__dirname, "..", "uploads");
const MOCK_PREFIX = "mock-";

async function kuboAvailable() {
  try {
    const res = await fetch(`${API()}/api/v0/version`, { method: "POST", signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

/** "kubo" | "pinata" | "mock" — the backend that new uploads go to. */
async function backend() {
  const mode = MODE();
  if (mode === "kubo" || mode === "pinata" || mode === "mock") return mode;
  return (await kuboAvailable()) ? "kubo" : "mock";
}

function pinataHeaders() {
  if (!process.env.PINATA_JWT) throw new Error("IPFS_MODE=pinata needs PINATA_JWT");
  return { Authorization: `Bearer ${process.env.PINATA_JWT}` };
}

async function add(data, filename) {
  const target = await backend();
  if (target === "kubo") {
    const form = new FormData();
    form.append("file", new Blob([data]), filename);
    const res = await fetch(`${API()}/api/v0/add?pin=true&cid-version=1`, { method: "POST", body: form });
    if (!res.ok) throw new Error(`IPFS add failed: ${res.status} ${await res.text()}`);
    return (await res.json()).Hash;
  }
  if (target === "pinata") {
    const form = new FormData();
    form.append("file", new Blob([data]), filename);
    form.append("pinataMetadata", JSON.stringify({ name: filename }));
    form.append("pinataOptions", JSON.stringify({ cidVersion: 1 }));
    const res = await fetch(`${PINATA_API()}/pinning/pinFileToIPFS`, { method: "POST", headers: pinataHeaders(), body: form });
    if (!res.ok) throw new Error(`Pinata upload failed: ${res.status} ${await res.text()}`);
    return (await res.json()).IpfsHash;
  }
  const cid = MOCK_PREFIX + crypto.createHash("sha256").update(data).digest("hex");
  fs.mkdirSync(MOCK_DIR, { recursive: true });
  fs.writeFileSync(path.join(MOCK_DIR, cid), data);
  return cid;
}

async function cat(cid) {
  if (cid.startsWith(MOCK_PREFIX)) {
    if (!/^mock-[0-9a-f]{64}$/.test(cid)) throw Object.assign(new Error("Invalid CID"), { status: 400 });
    const file = path.join(MOCK_DIR, cid);
    if (!fs.existsSync(file)) throw Object.assign(new Error("File not found in local store"), { status: 404 });
    return fs.readFileSync(file);
  }
  if (!/^[A-Za-z0-9]+$/.test(cid)) throw Object.assign(new Error("Invalid CID"), { status: 400 });
  if ((await backend()) === "pinata") {
    const headers = process.env.PINATA_GATEWAY_KEY ? { "x-pinata-gateway-token": process.env.PINATA_GATEWAY_KEY } : {};
    const res = await fetch(`${PINATA_GATEWAY()}/ipfs/${cid}`, { headers });
    if (!res.ok) throw Object.assign(new Error(`IPFS gateway fetch failed: ${res.status}`), { status: 502 });
    return Buffer.from(await res.arrayBuffer());
  }
  const res = await fetch(`${API()}/api/v0/cat?arg=${encodeURIComponent(cid)}`, { method: "POST" });
  if (!res.ok) throw Object.assign(new Error(`IPFS cat failed: ${res.status}`), { status: 502 });
  return Buffer.from(await res.arrayBuffer());
}

/** Stop keeping a file. Kubo may garbage-collect it later; Pinata unpins; the mock store deletes it now. */
async function unpin(cid) {
  if (cid.startsWith(MOCK_PREFIX)) {
    if (!/^mock-[0-9a-f]{64}$/.test(cid)) return false;
    const file = path.join(MOCK_DIR, cid);
    if (!fs.existsSync(file)) return false;
    fs.unlinkSync(file);
    return true;
  }
  try {
    if ((await backend()) === "pinata") {
      const res = await fetch(`${PINATA_API()}/pinning/unpin/${encodeURIComponent(cid)}`, {
        method: "DELETE",
        headers: pinataHeaders(),
      });
      return res.ok;
    }
    const res = await fetch(`${API()}/api/v0/pin/rm?arg=${encodeURIComponent(cid)}`, { method: "POST" });
    return res.ok;
  } catch {
    return false;
  }
}

/** Public gateway link for a CID (the content there is still encrypted), or null for mock CIDs. */
async function gatewayUrl(cid) {
  if (cid.startsWith(MOCK_PREFIX)) return null;
  return (await backend()) === "pinata" ? `${PINATA_GATEWAY()}/ipfs/${cid}` : `http://127.0.0.1:8080/ipfs/${cid}`;
}

async function status() {
  const mode = MODE();
  const kubo = mode === "pinata" ? false : await kuboAvailable();
  const using = await backend();
  return { mode, kuboRunning: kubo, using, gateway: using === "pinata" ? PINATA_GATEWAY() : using === "kubo" ? "http://127.0.0.1:8080" : null };
}

module.exports = { add, cat, unpin, status, gatewayUrl };
