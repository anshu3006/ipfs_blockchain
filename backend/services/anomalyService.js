// Anomaly detection (US-35)
// Looks for suspicious patterns in the on-chain audit log plus the backend's own log of
// denied downloads (those are refused by the API before anything reaches the chain).
// Nothing here changes access: it only raises alerts for people to look at.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const chain = require("./blockchainService");

const DENIALS_FILE = path.join(__dirname, "..", "data", "denials.json");
const MAX_DENIALS = 2000;

const num = (name, fallback) => Number(process.env[name]) || fallback;
const MIN = 60 * 1000;

// Thresholds (override in .env)
const CFG = () => ({
  deniedCount: num("ALERT_DENIED_COUNT", 3), // denied attempts by one wallet…
  deniedWindow: num("ALERT_DENIED_WINDOW_MIN", 10) * MIN, // …each within this many minutes of the previous one
  probeFiles: num("ALERT_PROBE_FILES", 3), // denied on this many different files…
  probeWindow: num("ALERT_PROBE_WINDOW_MIN", 30) * MIN, // …within this window
  massCount: num("ALERT_MASS_COUNT", 5), // grants or revocations by one wallet…
  massWindow: num("ALERT_MASS_WINDOW_MIN", 5) * MIN, // …each within this many minutes of the previous one
  rejectCount: num("ALERT_REJECT_COUNT", 3), // rejected approval requests for one wallet in 24 h
});

// ---------------------------------------------------------------- off-chain denials

let denials = null;
function loadDenials() {
  if (denials) return denials;
  try {
    denials = JSON.parse(fs.readFileSync(DENIALS_FILE, "utf8"));
  } catch {
    denials = [];
  }
  return denials;
}

/** Called when the API refuses a download. */
function recordDenial({ address, fileId, endpoint }) {
  const list = loadDenials();
  list.push({ address, fileId, endpoint, timestamp: new Date().toISOString() });
  if (list.length > MAX_DENIALS) list.splice(0, list.length - MAX_DENIALS);
  try {
    fs.mkdirSync(path.dirname(DENIALS_FILE), { recursive: true });
    fs.writeFileSync(DENIALS_FILE, JSON.stringify(list));
  } catch {
    /* read-only disk: keep in memory */
  }
}

// ---------------------------------------------------------------- helpers

const lc = (a) => (a || "").toLowerCase();
const t = (e) => Date.parse(e.timestamp);

/** Splits time-sorted events into bursts where each event is within `gap` ms of the previous one. */
function bursts(events, gap) {
  const out = [];
  let cur = [];
  for (const e of events) {
    if (cur.length && t(e) - t(cur[cur.length - 1]) > gap) {
      out.push(cur);
      cur = [];
    }
    cur.push(e);
  }
  if (cur.length) out.push(cur);
  return out;
}

function groupBy(list, key) {
  const m = new Map();
  for (const x of list) {
    const k = key(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

function alert({ type, severity, title, detail, subject, events, fileIds }) {
  const sorted = events.slice().sort((a, b) => t(a) - t(b));
  const first = sorted[0];
  const id = crypto.createHash("sha1").update(`${type}|${lc(subject)}|${first.timestamp}|${first.txHash || ""}`).digest("hex").slice(0, 12);
  return {
    id,
    type,
    severity, // "high" | "medium" | "info"
    title,
    detail,
    subject,
    fileIds: [...new Set(fileIds ?? sorted.map((e) => e.fileId).filter((x) => x !== undefined))],
    count: sorted.length,
    firstSeen: first.timestamp,
    lastSeen: sorted[sorted.length - 1].timestamp,
    evidence: sorted.map((e) => ({ timestamp: e.timestamp, fileId: e.fileId, txHash: e.txHash || null, source: e.source })),
  };
}

// ---------------------------------------------------------------- detection

/** Runs every rule over `log` (audit entries, oldest or newest first) and `offchain` denials. */
function detect(log, offchain = [], cfg = CFG()) {
  const entries = log.slice().sort((a, b) => t(a) - t(b) || (a.blockNumber - b.blockNumber));
  const alerts = [];

  // Every denied attempt: on-chain requestAccess that returned false + API download refusals
  const denied = [
    ...entries
      .filter((e) => e.event === "AccessRequested" && !e.args.granted)
      .map((e) => ({ address: e.args.user, fileId: e.args.fileId, timestamp: e.timestamp, txHash: e.txHash, source: "on-chain" })),
    ...offchain.map((d) => ({ ...d, source: "api" })),
  ].sort((a, b) => t(a) - t(b));

  for (const list of groupBy(denied, (d) => lc(d.address)).values()) {
    const who = list[0].address;
    // R1: repeated denied attempts in a short burst
    for (const b of bursts(list, cfg.deniedWindow)) {
      if (b.length >= cfg.deniedCount) {
        alerts.push(
          alert({
            type: "REPEATED_DENIALS",
            severity: "high",
            title: "Repeated denied access attempts",
            detail: `${b.length} denied attempts by this wallet, each within ${cfg.deniedWindow / MIN} min of the previous one.`,
            subject: who,
            events: b,
          })
        );
      }
    }
    // R2: denied on many different files → probing / enumeration
    for (let i = 0; i < list.length; i++) {
      const windowEnd = t(list[i]) + cfg.probeWindow;
      const win = list.filter((d, j) => j >= i && t(d) <= windowEnd);
      const files = new Set(win.map((d) => d.fileId));
      if (files.size >= cfg.probeFiles) {
        alerts.push(
          alert({
            type: "PROBING",
            severity: "high",
            title: "Possible file enumeration",
            detail: `Denied on ${files.size} different files within ${cfg.probeWindow / MIN} min — looks like someone trying file IDs.`,
            subject: who,
            events: win,
          })
        );
        i += win.length - 1; // don't report overlapping windows again
      }
    }
  }

  // R3: attempts after the user was revoked from that file
  // (a later grant clears the revocation, so only revocations still in force count)
  const revokedAt = new Map(); // "fileId|addr" -> revoke entry
  for (const e of entries) {
    const key = `${e.args.fileId}|${lc(e.args.user)}`;
    if (e.event === "AccessRevoked") revokedAt.set(key, e);
    if (e.event === "AccessGranted") revokedAt.delete(key);
  }
  const afterRevoke = groupBy(
    denied.filter((d) => {
      const r = revokedAt.get(`${d.fileId}|${lc(d.address)}`);
      return r && t(d) >= t(r);
    }),
    (d) => `${d.fileId}|${lc(d.address)}`
  );
  for (const list of afterRevoke.values()) {
    alerts.push(
      alert({
        type: "ACCESS_AFTER_REVOKE",
        severity: "high",
        title: "Revoked user still trying to open the file",
        detail: `This wallet was revoked from file #${list[0].fileId} and then tried to access it ${list.length} time(s).`,
        subject: list[0].address,
        events: list,
      })
    );
  }

  // R4/R5: mass grants or revocations by one wallet
  for (const [event, type, title] of [
    ["AccessGranted", "MASS_GRANTS", "Burst of access grants"],
    ["AccessRevoked", "MASS_REVOCATIONS", "Burst of revocations"],
  ]) {
    const acts = entries.filter((e) => e.event === event).map((e) => ({ ...e, fileId: e.args.fileId, actor: e.args.by }));
    for (const list of groupBy(acts, (a) => lc(a.actor)).values()) {
      for (const b of bursts(list, cfg.massWindow)) {
        if (b.length >= cfg.massCount) {
          alerts.push(
            alert({
              type,
              severity: "medium",
              title,
              detail: `${b.length} ${event === "AccessGranted" ? "grants" : "revocations"} by this wallet in quick succession${
                type === "MASS_GRANTS" ? " — check the files are not being shared too widely" : ""
              }.`,
              subject: b[0].actor,
              events: b,
            })
          );
        }
      }
    }
  }

  // R6: many rejected approval requests for one wallet in 24 h
  const rejections = entries
    .filter((e) => e.event === "AccessRequestRejected")
    .map((e) => ({ ...e, fileId: e.args.fileId, address: e.args.requester }));
  for (const list of groupBy(rejections, (r) => lc(r.address)).values()) {
    for (const b of bursts(list, 24 * 60 * MIN)) {
      if (b.length >= cfg.rejectCount) {
        alerts.push(
          alert({
            type: "REPEATED_REJECTIONS",
            severity: "medium",
            title: "Access requests rejected repeatedly",
            detail: `${b.length} of this wallet's access requests were rejected within 24 h.`,
            subject: b[0].address,
            events: b,
          })
        );
      }
    }
  }

  // R7: owner reported a key compromise
  for (const e of entries.filter((x) => x.event === "KeyRotated" && x.args.reason === "KeyCompromise")) {
    alerts.push(
      alert({
        type: "KEY_COMPROMISE",
        severity: "info",
        title: "Key compromise reported",
        detail: `File #${e.args.fileId} was re-encrypted because its key may have leaked (now v${e.args.version}). The old key was destroyed.`,
        subject: e.args.by,
        events: [{ ...e, fileId: e.args.fileId }],
      })
    );
  }

  const rank = { high: 0, medium: 1, info: 2 };
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity] || Date.parse(b.lastSeen) - Date.parse(a.lastSeen));
}

/**
 * Alerts the signed-in wallet may see: the admin sees all; everyone else sees alerts about
 * themselves or touching files they own.
 */
async function alertsFor(address, isAdmin) {
  const log = await chain.getAuditLog();
  const all = detect(log, loadDenials());
  if (isAdmin) return all;
  const owned = new Set((await chain.getFilesByOwner(address)).map((f) => f.id));
  return all.filter((a) => lc(a.subject) === lc(address) || a.fileIds.some((id) => owned.has(id)));
}

module.exports = { detect, alertsFor, recordDenial, CFG };
