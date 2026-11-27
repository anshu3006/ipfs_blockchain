// TxDetails (US-34): a modal with everything about one transaction.
import { useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import { formatDate } from "../utils/time";

function Value({ k, v }) {
  if (v === null) return <span className="muted">∞ / none</span>;
  // unix timestamps (expiresAt, createdAt …): show the date next to the raw value
  if (typeof v === "number" && /At$/.test(k) && v > 1e9) {
    return <span><span className="mono">{v}</span> <span className="muted">({formatDate(v)})</span></span>;
  }
  if (typeof v === "boolean") return <span>{v ? "true" : "false"}</span>;
  if (Array.isArray(v) || typeof v === "object") return <code className="mono">{JSON.stringify(v)}</code>;
  return <span className="mono">{String(v)}</span>;
}

function Args({ args }) {
  const entries = Object.entries(args || {});
  if (!entries.length) return <span className="muted">no arguments</span>;
  return (
    <dl className="kv kv-tight">
      {entries.map(([k, v]) => (
        <div key={k} className="kv-row">
          <dt>{k}</dt>
          <dd><Value k={k} v={v} /></dd>
        </div>
      ))}
    </dl>
  );
}

export default function TxDetails({ hash, onClose }) {
  const [tx, setTx] = useState(null);
  const [error, setError] = useState(null);

  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    setTx(null);
    setError(null);
    api.transaction(hash).then(setTx).catch((err) => setError(err.message));
    const esc = (e) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [hash]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-label="Transaction details" onClick={(e) => e.stopPropagation()}>
        <div className="page-head">
          <h3>Transaction details</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {error && <p className="notice notice-error">{error}</p>}
        {!tx && !error && <p className="muted">Loading from the blockchain…</p>}
        {tx && (
          <>
            <dl className="kv">
              <dt>Hash</dt>
              <dd className="mono">{tx.hash}</dd>
              <dt>Status</dt>
              <dd><span className={`badge ${tx.status === "success" ? "badge-ok" : "badge-off"}`}>{tx.status}</span> · {tx.confirmations} confirmation{tx.confirmations === 1 ? "" : "s"}</dd>
              <dt>Block</dt>
              <dd><span className="mono">{tx.blockNumber}</span> <span className="muted">· {formatDate(tx.timestamp)}</span></dd>
              <dt>Block hash</dt>
              <dd className="mono">{tx.blockHash}</dd>
              <dt>From</dt>
              <dd className="mono">{tx.from}</dd>
              <dt>To (contract)</dt>
              <dd className="mono">{tx.to || "— (contract creation)"}</dd>
              <dt>Gas used</dt>
              <dd>
                <span className="mono">{Number(tx.gasUsed).toLocaleString()}</span>{" "}
                <span className="muted">of {Number(tx.gasLimit).toLocaleString()} limit ({tx.gasUsedPercent}%)</span>
              </dd>
              <dt>Gas price</dt>
              <dd className="mono">{Number(tx.gasPriceGwei).toFixed(4)} gwei</dd>
              <dt>Fee</dt>
              <dd className="mono">{tx.feeEth} ETH</dd>
              <dt>Nonce</dt>
              <dd className="mono">{tx.nonce}</dd>
            </dl>
            <h4>Function called</h4>
            {tx.call ? (
              <div className="tx-block">
                <code className="mono">{tx.call.signature}</code>
                <Args args={tx.call.args} />
              </div>
            ) : (
              <p className="muted">Not a FileStorage call.</p>
            )}
            <h4>Events emitted ({tx.events.length})</h4>
            {tx.events.map((e) => (
              <div key={e.logIndex} className="tx-block">
                <strong>{e.event}</strong> <span className="muted">log #{e.logIndex}</span>
                <Args args={e.args} />
              </div>
            ))}
            {tx.explorerUrl && (
              <a className="btn btn-primary" href={tx.explorerUrl} target="_blank" rel="noreferrer">
                View on Etherscan ↗
              </a>
            )}
          </>
        )}
      </div>
    </div>
  );
}
