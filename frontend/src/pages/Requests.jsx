// Requests page (US-19): approve or reject access requests on your files (or files delegated to you).
import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";
import { chain } from "../services/blockchain";
import { DURATIONS, expiryFromNow, formatDate, formatDuration } from "../utils/time";
import { shortAddress } from "../utils/wallet";
import { STATUS_TONE } from "../components/MyRequests";
import Countdown from "../components/Countdown";
import Notice from "../components/Notice";

function attrsText(a) {
  if (!a?.registered) return "not registered";
  return [a.role, a.department, a.organization, ...Object.entries(a.extra || {}).map(([k, v]) => `${k} ${v}`)].filter(Boolean).join(" · ");
}

function PendingCard({ r, onDone }) {
  const [duration, setDuration] = useState("asked"); // "asked" | seconds | 0 (no expiry)
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);

  async function act(kind) {
    setBusy(kind);
    setNotice(null);
    try {
      if (kind === "approve") {
        // 0 = use what they asked for. "No expiry" for an explicit choice is a far-future expiry from the owner's side
        const expiresAt = duration === "asked" ? 0 : Number(duration) === 0 ? 2n ** 64n - 1n : expiryFromNow(Number(duration));
        await chain.approveRequest(r.id, expiresAt);
      } else {
        await chain.rejectRequest(r.id, reason.trim());
      }
      onDone(kind === "approve" ? `Request #${r.id} approved — access granted on-chain` : `Request #${r.id} rejected`);
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card request-card">
      <div className="page-head">
        <h3>
          #{r.id} · file #{r.fileId} {r.fileName}
        </h3>
        <span className="badge badge-warn">Pending{r.as === "delegate" ? " · you are a delegate" : ""}</span>
      </div>
      <dl className="kv">
        <dt>From</dt>
        <dd>
          <span className="mono" title={r.requester}>{shortAddress(r.requester)}</span> <span className="muted">({attrsText(r.requesterAttributes)})</span>
        </dd>
        <dt>Asks for</dt>
        <dd>{formatDuration(r.duration)}</dd>
        <dt>Message</dt>
        <dd>{r.message ? `“${r.message}”` : <span className="muted">—</span>}</dd>
        <dt>Sent</dt>
        <dd className="muted">{formatDate(r.createdAt)}</dd>
      </dl>
      <div className="grid-delegate">
        <label className="field">
          <span>Approve for</span>
          <select value={duration} onChange={(e) => setDuration(e.target.value)}>
            <option value="asked">What they asked ({formatDuration(r.duration)})</option>
            {DURATIONS.map((d) => <option key={d.seconds} value={d.seconds}>{d.label}</option>)}
            {r.as === "owner" && <option value={0}>No expiry</option>}
          </select>
        </label>
        <label className="field">
          <span>Reason if rejecting</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={280} placeholder="optional" />
        </label>
      </div>
      <div className="btn-row">
        <button className="btn btn-primary" disabled={!!busy} onClick={() => act("approve")}>
          {busy === "approve" ? "Confirm in MetaMask…" : "Approve"}
        </button>
        <button className="btn btn-danger" disabled={!!busy} onClick={() => act("reject")}>
          {busy === "reject" ? "Confirm…" : "Reject"}
        </button>
      </div>
      {r.as === "delegate" && <p className="hint">As a delegate, the grant you approve ends when your delegation does.</p>}
      <Notice notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}

export default function Requests({ onCountsChanged }) {
  const [list, setList] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(() => {
    api.incomingRequests().then(setList).catch((err) => setNotice({ type: "error", text: err.message }));
    onCountsChanged?.();
  }, [onCountsChanged]);
  useEffect(load, [load]);

  const pending = list?.filter((r) => r.status === "Pending") || [];
  const decided = list?.filter((r) => r.status !== "Pending") || [];

  return (
    <div className="page">
      <h2>Access requests</h2>
      <p className="lead">
        People who were denied can ask for access. Approving creates an on-chain grant (timed if you choose); rejecting
        records your reason. Every decision is a transaction in the audit log.
      </p>
      <Notice notice={notice} onClose={() => setNotice(null)} />
      {list === null ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <h3>Waiting for you ({pending.length})</h3>
          {pending.length === 0 ? (
            <p className="empty">No pending requests on your files.</p>
          ) : (
            pending.map((r) => (
              <PendingCard
                key={r.id}
                r={r}
                onDone={(text) => {
                  setNotice({ type: "success", text });
                  load();
                }}
              />
            ))
          )}

          <h3>Decided</h3>
          {decided.length === 0 ? (
            <p className="muted">Nothing decided yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>File</th>
                    <th>Requester</th>
                    <th>Status</th>
                    <th>By</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {decided.map((r) => (
                    <tr key={r.id}>
                      <td className="mono">#{r.id}</td>
                      <td className="file-name">#{r.fileId} {r.fileName}</td>
                      <td className="mono" title={r.requester}>{shortAddress(r.requester)}</td>
                      <td><span className={`badge ${STATUS_TONE[r.status]}`}>{r.status}</span></td>
                      <td className="mono" title={r.decidedBy || ""}>{shortAddress(r.decidedBy)}</td>
                      <td>
                        {r.status === "Approved" && <Countdown until={r.grantForever ? null : r.grantExpiresAt} label="grant ends in" />}
                        {r.status === "Rejected" && <span className="muted">“{r.response || "no reason"}”</span>}
                        {r.status === "Cancelled" && <span className="muted">withdrawn by requester</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
