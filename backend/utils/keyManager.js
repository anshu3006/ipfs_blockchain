// Key manager utility
// Stores each file's AES key, wrapped (encrypted) with MASTER_KEY. Keys are only used inside
// the backend after the on-chain access check passes.
//
// KEY_STORE selects where the wrapped keys live:
//   file    (default) backend/data/keys.json — fine on your own machine
//   upstash Upstash Redis over its REST API — use this on Render/other hosts whose disk is wiped
//           on every deploy/restart (otherwise every file becomes undecryptable).
//           Needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (free tier is enough).
const fs = require("fs");
const path = require("path");
const { encrypt, decrypt } = require("../services/encryptionService");

const STORE = path.join(__dirname, "..", "data", "keys.json");
const PREFIX = "filekey:";

// MASTER_KEY: 64 hex characters (what `npm run setup` writes), or any random string of at least
// 32 characters (e.g. Render's "Generate value"), which is turned into a 32-byte key with SHA-256.
function masterKey() {
  const value = process.env.MASTER_KEY || "";
  if (/^[0-9a-fA-F]{64}$/.test(value)) return Buffer.from(value, "hex");
  if (value.length >= 32) return require("crypto").createHash("sha256").update(value).digest();
  throw new Error("MASTER_KEY must be 64 hex characters or a random string of 32+ characters (run `npm run setup`)");
}

// ---------------------------------------------------------------- stores

const fileStore = {
  name: "file",
  load() {
    if (!fs.existsSync(STORE)) return {};
    return JSON.parse(fs.readFileSync(STORE, "utf8"));
  },
  save(store) {
    fs.mkdirSync(path.dirname(STORE), { recursive: true });
    fs.writeFileSync(STORE, JSON.stringify(store, null, 2));
  },
  async get(cid) {
    return this.load()[cid] || null;
  },
  async set(cid, entry) {
    const store = this.load();
    store[cid] = entry;
    this.save(store);
  },
  async del(cid) {
    const store = this.load();
    if (!store[cid]) return false;
    delete store[cid];
    this.save(store);
    return true;
  },
};

const upstashStore = {
  name: "upstash",
  async command(...args) {
    const url = (process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/$/, "");
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) throw new Error("KEY_STORE=upstash needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN");
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) throw new Error(`Key store error: ${body.error || res.status}`);
    return body.result;
  },
  async get(cid) {
    const raw = await this.command("GET", PREFIX + cid);
    return raw ? JSON.parse(raw) : null;
  },
  async set(cid, entry) {
    await this.command("SET", PREFIX + cid, JSON.stringify(entry));
  },
  async del(cid) {
    return (await this.command("DEL", PREFIX + cid)) > 0;
  },
};

function store() {
  return (process.env.KEY_STORE || "file").toLowerCase() === "upstash" ? upstashStore : fileStore;
}

// ---------------------------------------------------------------- API (all async)

async function saveKey(cid, key, uploader) {
  await store().set(cid, {
    key: encrypt(key, masterKey()).toString("base64"),
    uploader: uploader.toLowerCase(),
    createdAt: new Date().toISOString(),
  });
}

async function getKey(cid) {
  const entry = await store().get(cid);
  if (!entry) return null;
  return decrypt(Buffer.from(entry.key, "base64"), masterKey());
}

async function hasKey(cid) {
  return Boolean(await store().get(cid));
}

/** Crypto-shredding: once a key is gone, every copy of the data it encrypted is unreadable. */
async function deleteKey(cid) {
  return store().del(cid);
}

function storeName() {
  return store().name;
}

module.exports = { saveKey, getKey, hasKey, deleteKey, storeName };
