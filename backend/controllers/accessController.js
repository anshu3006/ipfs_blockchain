// Access controller
const { ethers } = require("ethers");
const accessControl = require("../services/accessControlService");
const chain = require("../services/blockchainService");
const { parseFileId } = require("./fileController");

/** Explains whether the signed-in wallet (or ?address=) may access a file, and why. */
async function check(req, res, next) {
  try {
    const address = req.query.address || req.user.address;
    if (!ethers.isAddress(address)) return res.status(400).json({ error: "Invalid address" });
    res.json(await accessControl.evaluate(parseFileId(req.params.id), ethers.getAddress(address)));
  } catch (err) {
    next(err);
  }
}

async function userAttributes(req, res, next) {
  try {
    const { address } = req.params;
    if (!ethers.isAddress(address)) return res.status(400).json({ error: "Invalid address" });
    res.json({ address: ethers.getAddress(address), ...(await chain.getUser(address)) });
  } catch (err) {
    next(err);
  }
}

function auditFilters(query) {
  const filters = {};
  if (query.fileId) filters.fileId = parseFileId(query.fileId);
  if (query.address) {
    if (!ethers.isAddress(query.address)) throw Object.assign(new Error("Invalid address"), { status: 400 });
    filters.address = query.address;
  }
  if (query.since) {
    if (Number.isNaN(Date.parse(query.since))) throw Object.assign(new Error("Invalid since date"), { status: 400 });
    filters.since = query.since;
  }
  return filters;
}

/** On-chain audit log. Optional filters: ?fileId=1, ?address=0x..., ?since=ISO date */
async function audit(req, res, next) {
  try {
    res.json(await chain.getAuditLog(auditFilters(req.query)));
  } catch (err) {
    next(err);
  }
}

const csvCell = (v) => {
  const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  // quote everything; neutralise spreadsheet formulas (CSV injection)
  return `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};

/** Audit log download (US-33): ?format=csv (default) or json, same filters as /audit. */
async function exportAudit(req, res, next) {
  try {
    const entries = await chain.getAuditLog(auditFilters(req.query));
    const status = await chain.status();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const format = (req.query.format || "csv").toLowerCase();

    if (format === "json") {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Content-Disposition", `attachment; filename="audit-log-${stamp}.json"`);
      return res.send(JSON.stringify({ exportedAt: new Date().toISOString(), chainId: status.chainId, contract: status.contract, filters: req.query, entries }, null, 2));
    }
    if (format !== "csv") return res.status(400).json({ error: "format must be csv or json" });

    const header = ["timestamp", "block", "tx_hash", "log_index", "event", "file_id", "actor", "subject", "details_json"];
    const rows = entries.map((e) => {
      const { fileId, ...rest } = e.args;
      // actor = who sent the transaction, subject = whom it is about
      const adminEvent = ["UserRegistered", "UserAttributeSet", "AdminTransferred"].includes(e.event);
      const actor = adminEvent ? "admin" : e.args.by || e.args.owner || e.args.requester || e.args.user || "";
      const subject = e.args.user || e.args.requester || e.args.delegate || "";
      return [e.timestamp, e.blockNumber, e.txHash, e.logIndex, e.event, fileId ?? "", actor, subject, rest].map(csvCell).join(",");
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="audit-log-${stamp}.csv"`);
    res.send("﻿" + [header.join(","), ...rows].join("\r\n"));
  } catch (err) {
    next(err);
  }
}

/** One transaction in detail (US-34): block, gas used, fee, decoded call and events. */
async function transaction(req, res, next) {
  try {
    const { hash } = req.params;
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) return res.status(400).json({ error: "Invalid transaction hash" });
    res.json(await chain.getTransactionDetails(hash));
  } catch (err) {
    next(err);
  }
}

module.exports = { check, userAttributes, audit, exportAudit, transaction };
