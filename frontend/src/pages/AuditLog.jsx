// AuditLog page: every FileStorage event, read from the blockchain
import { useCallback, useEffect, useState } from "react";
import { api, saveBlob } from "../services/api";
import Notice from "../components/Notice";
import TxDetails from "../components/TxDetails";
import { shortAddress } from "../utils/wallet";
import { formatDate, formatDuration } from "../utils/time";
import { conditionText } from "../utils/policy";
import { txUrl } from "../utils/explorer";

const LABELS = {
  UserRegistered: "User registered",
  FileUploaded: "File uploaded",
  PolicyUpdated: "Policy set",
  AccessGranted: "Access granted",
  AccessRevoked: "Access revoked",
  FileStatusChanged: "Status changed",
  AccessRequested: "Access requested",
  AdminTransferred: "Admin transferred",
  ManagementDelegated: "Delegated",
  DelegationRevoked: "Delegation removed",
  KeyRotated: "Key rotated",
  VersionAdded: "New version",
  UserAttributeSet: "Attribute set",
  PolicyRulesUpdated: "AND/OR rules set",
  AccessRequestSubmitted: "Approval requested",
  AccessRequestApproved: "Request approved",
  AccessRequestRejected: "Request rejected",
  AccessRequestCancelled: "Request cancelled",
};

const ROTATION_REASON = { Revocation: "after revoke", KeyCompromise: "key compromised" };

const TONE = {
  AccessGranted: "badge-ok",
  AccessRevoked: "badge-off",
  UserRegistered: "badge-admin",
  ManagementDelegated: "badge-warn",
  DelegationRevoked: "badge-off",
  KeyRotated: "badge-warn",
  VersionAdded: "badge-admin",
  UserAttributeSet: "badge-admin",
  AccessRequestSubmitted: "badge-warn",
  AccessRequestApproved: "badge-ok",
  AccessRequestRejected: "badge-off",
};

function rulesText(rules) {
  if (!rules?.length) return "rules cleared";
  const groups = [];
  for (const r of rules) (groups[r.group] ||= []).push(conditionText(r));
  return groups.map((g) => (g.length > 1 ? `(${g.join(" OR ")})` : g[0])).join(" AND ");
}

function describe({ event, args }) {
  const who = (a) => <span className="mono" title={a}>{shortAddress(a)}</span>;
  const policy = [args.role, args.department, args.organization].filter(Boolean).join(" / ") || "any registered user";
  switch (event) {
    case "UserRegistered":
      return <>{who(args.user)} as {[args.role, args.department, args.organization].filter(Boolean).join(" / ")}</>;
    case "FileUploaded":
      return <>#{args.fileId} “{args.name}” by {who(args.owner)}</>;
    case "PolicyUpdated":
      return <>#{args.fileId} → {policy}</>;
    case "AccessGranted":
      return (
        <>
          #{args.fileId} for {who(args.user)} by {who(args.by)}
          {args.expiresAt !== null && <span className="muted"> · until {formatDate(args.expiresAt)}</span>}
        </>
      );
    case "AccessRevoked":
      return <>#{args.fileId} for {who(args.user)} by {who(args.by)}</>;
    case "ManagementDelegated":
      return (
        <>
          #{args.fileId} to {who(args.delegate)} by {who(args.owner)}
          <span className="muted"> · until {formatDate(args.expiresAt)}</span>
        </>
      );
    case "DelegationRevoked":
      return <>#{args.fileId} from {who(args.delegate)}</>;
    case "KeyRotated":
      return (
        <>
          #{args.fileId} → v{args.version} by {who(args.by)}
          <span className="muted"> · {ROTATION_REASON[args.reason] || args.reason}, old key destroyed</span>
        </>
      );
    case "VersionAdded":
      return <>#{args.fileId} → v{args.version} by {who(args.by)}</>;
    case "FileStatusChanged":
      return <>#{args.fileId} {args.active ? "activated" : "deactivated"}</>;
    case "AccessRequested":
      return <>#{args.fileId} by {who(args.user)} → <strong>{args.granted ? "granted" : "denied"}</strong></>;
    case "AdminTransferred":
      return <>{who(args.oldAdmin)} → {who(args.newAdmin)}</>;
    case "UserAttributeSet":
      return <>{who(args.user)} {args.key} = {args.value}</>;
    case "PolicyRulesUpdated":
      return <>#{args.fileId} → {rulesText(args.rules)}</>;
    case "AccessRequestSubmitted":
      return (
        <>
          request #{args.requestId} for #{args.fileId} by {who(args.requester)} · {formatDuration(args.duration)}
          {args.message && <span className="muted"> · “{args.message}”</span>}
        </>
      );
    case "AccessRequestApproved":
      return (
        <>
          request #{args.requestId} (#{args.fileId}) for {who(args.requester)} by {who(args.by)}
          <span className="muted"> · {args.expiresAt === null ? "no expiry" : `until ${formatDate(args.expiresAt)}`}</span>
        </>
      );
    case "AccessRequestRejected":
      return (
        <>
          request #{args.requestId} (#{args.fileId}) for {who(args.requester)} by {who(args.by)}
          {args.response && <span className="muted"> · “{args.response}”</span>}
        </>
      );
    case "AccessRequestCancelled":
      return <>request #{args.requestId} (#{args.fileId}) by {who(args.requester)}</>;
    default:
      return JSON.stringify(args);
  }
}

const EVENT_FILTERS = [
  ["", "All events"],
  ["access", "Access attempts & grants"],
  ["requests", "Approval workflow"],
  ["policy", "Policies & users"],
  ["keys", "Keys & versions"],
];
const GROUP = {
  access: ["AccessRequested", "AccessGranted", "AccessRevoked", "FileStatusChanged"],
  requests: ["AccessRequestSubmitted", "AccessRequestApproved", "AccessRequestRejected", "AccessRequestCancelled"],
  policy: ["PolicyUpdated", "PolicyRulesUpdated", "UserRegistered", "UserAttributeSet", "AdminTransferred", "ManagementDelegated", "DelegationRevoked", "FileUploaded"],
  keys: ["KeyRotated", "VersionAdded", "FileUploaded"],
};

export default function AuditLog() {
  const [entries, setEntries] = useState(null);
  const [fileId, setFileId] = useState("");
  const [applied, setApplied] = useState({});
  const [kind, setKind] = useState("");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [tx, setTx] = useState(null);
  const [exporting, setExporting] = useState(null);

  const load = useCallback((id) => {
    setEntries(null);
    setError(null);
    setApplied({ fileId: id || undefined });
    api.audit({ fileId: id }).then(setEntries).catch((err) => {
      setError(err.message);
      setEntries([]);
    });
  }, []);

  useEffect(() => load(), [load]);

  async function exportAs(format) {
    setExporting(format);
    try {
      const { blob, name } = await api.exportAudit(applied, format);
      saveBlob(blob, name);
      setNotice({ type: "success", text: `Exported ${name}${applied.fileId ? ` (file #${applied.fileId} only)` : ""}` });
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    } finally {
      setExporting(null);
    }
  }

  const shown = entries?.filter((e) => !kind || GROUP[kind].includes(e.event));

  return (
    <div className="page">
      <div className="page-head">
        <h2>Audit log</h2>
        <div className="btn-row">
          <button className="btn btn-sm" disabled={!!exporting || !entries?.length} onClick={() => exportAs("csv")}>
            {exporting === "csv" ? "Exporting…" : "⬇ Export CSV"}
          </button>
          <button className="btn btn-ghost btn-sm" disabled={!!exporting || !entries?.length} onClick={() => exportAs("json")}>
            {exporting === "json" ? "Exporting…" : "⬇ JSON"}
          </button>
        </div>
      </div>
      <p className="lead">
        Read directly from smart-contract events. These records cannot be edited or deleted. Click a row for its
        transaction details (block, gas used, fee, decoded call).
      </p>
      <div className="filter-row">
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            load(fileId);
          }}
        >
          <input value={fileId} onChange={(e) => setFileId(e.target.value)} placeholder="Filter by file ID" inputMode="numeric" />
          <button className="btn btn-sm">Filter</button>
          {fileId && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setFileId(""); load(); }}>
              Clear
            </button>
          )}
        </form>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Event type" className="select-sm">
          {EVENT_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {entries && <span className="muted">{shown.length} event{shown.length === 1 ? "" : "s"}</span>}
      </div>
      <Notice notice={error && { type: "error", text: error }} />
      <Notice notice={notice} onClose={() => setNotice(null)} />

      {entries === null ? (
        <p className="muted">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="empty">No events yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="table table-click">
            <thead>
              <tr>
                <th>Time</th>
                <th>Event</th>
                <th>Details</th>
                <th>Block</th>
                <th>Transaction</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e, i) => (
                <tr key={`${e.txHash}-${e.logIndex ?? i}`} onClick={() => setTx(e.txHash)} title="Click for transaction details">
                  <td className="muted">{new Date(e.timestamp).toLocaleString()}</td>
                  <td>
                    <span className={`badge ${TONE[e.event] || (e.event === "AccessRequested" ? (e.args.granted ? "badge-ok" : "badge-off") : "")}`}>
                      {LABELS[e.event] || e.event}
                    </span>
                  </td>
                  <td>{describe(e)}</td>
                  <td className="mono">{e.blockNumber}</td>
                  <td className="mono" title={e.txHash}>
                    {txUrl(e.txHash) ? (
                      <a href={txUrl(e.txHash)} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()}>
                        {e.txHash.slice(0, 10)}… ↗
                      </a>
                    ) : (
                      <>{e.txHash.slice(0, 10)}…</>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {tx && <TxDetails hash={tx} onClose={() => setTx(null)} />}
    </div>
  );
}
