// Alerts page (US-35): suspicious patterns found in the on-chain audit log and API refusals,
// plus uploads the malware scan blocked.
import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";
import { formatDate } from "../utils/time";
import Notice from "../components/Notice";
import TxDetails from "../components/TxDetails";

const SEVERITY = { high: { label: "High", tone: "badge-off" }, medium: { label: "Medium", tone: "badge-warn" }, info: { label: "Info", tone: "badge-admin" } };

export default function Alerts({ onCountsChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);
  const [tx, setTx] = useState(null);

  const load = useCallback(() => {
    setError(null);
    api
      .alerts()
      .then(setData)
      .catch((err) => setError(err.message));
    onCountsChanged?.();
  }, [onCountsChanged]);
  useEffect(load, [load]);

  const t = data?.thresholds;
  return (
    <div className="page">
      <div className="page-head">
        <h2>Security alerts</h2>
        <button className="btn btn-sm" onClick={load}>Refresh</button>
      </div>
      <p className="lead">
        The backend scans the on-chain audit log (and downloads the API refused) for suspicious patterns. Alerts don't
        block anyone; they point you to events worth a look. Uploads refused by the malware scan are listed here too.{" "}
        {data && (data.scope === "all" ? "As admin you see every alert." : "You see alerts about you or your files.")}
      </p>
      <Notice notice={error && { type: "error", text: error }} />

      {data === null && !error && <p className="muted">Analysing audit log…</p>}
      {data && data.alerts.length === 0 && <p className="empty">✓ No suspicious activity detected.</p>}

      {data?.alerts.map((a) => (
        <div key={a.id} className={`card alert-card alert-${a.severity}`}>
          <div className="page-head">
            <div className="alert-title">
              <span className={`badge ${SEVERITY[a.severity].tone}`}>{SEVERITY[a.severity].label}</span>
              <h3>{a.title}</h3>
            </div>
            <span className="muted">{formatDate(a.lastSeen)}</span>
          </div>
          <p>{a.detail}</p>
          <dl className="kv">
            <dt>Wallet</dt>
            <dd className="mono">{a.subject}</dd>
            {a.fileIds.length > 0 && (
              <>
                <dt>Files</dt>
                <dd>{a.fileIds.map((id) => `#${id}`).join(", ")}</dd>
              </>
            )}
            <dt>Window</dt>
            <dd>
              {formatDate(a.firstSeen)} → {formatDate(a.lastSeen)} · {a.count} event{a.count === 1 ? "" : "s"}
            </dd>
          </dl>
          <button className="btn btn-ghost btn-sm" onClick={() => setOpen(open === a.id ? null : a.id)}>
            {open === a.id ? "Hide evidence" : "Show evidence"}
          </button>
          {open === a.id && (
            <ul className="evidence">
              {a.evidence.map((e, i) => (
                <li key={i}>
                  <span className="muted">{formatDate(e.timestamp)}</span>
                  {e.fileId !== undefined && <span>file #{e.fileId}</span>}
                  {e.name && <span>{e.name}</span>}
                  <span className="badge">{e.source || "on-chain"}</span>
                  {e.txHash && (
                    <button className="cid" onClick={() => setTx(e.txHash)} title="Transaction details">
                      {e.txHash.slice(0, 12)}…
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}

      {t && (
        <p className="hint">
          Rules: ≥{t.deniedCount} denied attempts each within {t.deniedWindow / 60000} min · denied on ≥{t.probeFiles} files within{" "}
          {t.probeWindow / 60000} min · access attempts after a revoke · ≥{t.massCount} grants or revocations in quick succession ·
          ≥{t.rejectCount} rejected requests in 24 h · key compromise reports · uploads blocked by the malware scan
          {data.scanner?.enabled ? ` (engines: ${data.scanner.engines.join(", ")})` : " (scan is switched off)"}.
        </p>
      )}
      {tx && <TxDetails hash={tx} onClose={() => setTx(null)} />}
    </div>
  );
}
