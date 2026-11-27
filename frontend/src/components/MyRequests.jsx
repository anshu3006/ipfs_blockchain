// MyRequests: access requests the signed-in wallet made, with their on-chain status (US-19).
import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";
import { chain } from "../services/blockchain";
import { formatDate, formatDuration } from "../utils/time";
import Countdown from "./Countdown";
import Notice from "./Notice";

export const STATUS_TONE = { Pending: "badge-warn", Approved: "badge-ok", Rejected: "badge-off", Cancelled: "" };

export default function MyRequests({ refresh = 0, onChanged }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(() => {
    api.myRequests().then(setList).catch((err) => setNotice({ type: "error", text: err.message }));
  }, []);
  useEffect(load, [load, refresh]);

  async function cancel(id) {
    setBusy(id);
    try {
      await chain.cancelRequest(id);
      setNotice({ type: "success", text: `Request #${id} cancelled` });
      load();
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    } finally {
      setBusy(null);
    }
  }

  if (list === null) return <p className="muted">Loading…</p>;
  return (
    <>
      <Notice notice={notice} onClose={() => setNotice(null)} />
      {list.length === 0 ? (
        <p className="empty">You haven't asked for access to any file. Request a file by ID above; if it's denied you can ask the owner.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>File</th>
                <th>Asked for</th>
                <th>Message</th>
                <th>Status</th>
                <th>Result</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td className="mono">#{r.id}</td>
                  <td className="file-name">#{r.fileId} {r.fileName}</td>
                  <td>{formatDuration(r.duration)}</td>
                  <td className="muted">{r.message || "—"}</td>
                  <td><span className={`badge ${STATUS_TONE[r.status]}`}>{r.status}</span></td>
                  <td>
                    {r.status === "Approved" && (
                      <Countdown until={r.grantForever ? null : r.grantExpiresAt} label="access ends in" onExpire={onChanged} />
                    )}
                    {r.status === "Rejected" && <span className="muted">“{r.response || "no reason given"}”</span>}
                    {r.status === "Pending" && <span className="muted">sent {formatDate(r.createdAt)}</span>}
                  </td>
                  <td className="row-actions">
                    {r.status === "Pending" && (
                      <button className="btn btn-ghost btn-sm" disabled={busy === r.id} onClick={() => cancel(r.id)}>
                        {busy === r.id ? "Confirm…" : "Cancel"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
