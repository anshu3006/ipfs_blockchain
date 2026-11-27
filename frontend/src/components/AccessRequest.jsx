// AccessRequest component
// Request a file by ID: the attempt is recorded on-chain (audit log), then the
// backend explains the decision and, if granted, returns the decrypted file.
// If denied, the user can ask the owner for access (approval workflow, US-19).
import { useState } from "react";
import { api, saveBlob } from "../services/api";
import { chain } from "../services/blockchain";
import Notice from "./Notice";
import Countdown from "./Countdown";
import { DURATIONS } from "../utils/time";

export function AskOwnerForm({ fileId, onSent }) {
  const [duration, setDuration] = useState(60 * 60);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  async function send(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const { requestId } = await chain.submitAccessRequest(fileId, duration, message.trim());
      setNotice({ type: "success", text: `Request #${requestId} sent on-chain. The owner (or a delegate) will approve or reject it.` });
      setMessage("");
      onSent?.();
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ask-owner">
      <strong>Ask the owner for access to file #{fileId}</strong>
      <div className="grid-delegate">
        <label className="field">
          <span>Why do you need it?</span>
          <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={280} placeholder="e.g. Joint lab project with CSE" />
        </label>
        <label className="field">
          <span>For how long</span>
          <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
            {DURATIONS.map((d) => <option key={d.seconds} value={d.seconds}>{d.label}</option>)}
            <option value={0}>No expiry</option>
          </select>
        </label>
      </div>
      <button type="button" className="btn btn-primary btn-sm" onClick={send} disabled={busy}>
        {busy ? "Confirm in MetaMask…" : "Send request"}
      </button>
      <Notice notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}

export default function AccessRequest({ address, onRequested }) {
  const [fileId, setFileId] = useState("");
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState(null);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    const id = Number(fileId);
    if (!Number.isInteger(id) || id < 1) return setError("Enter a file ID like 1");
    setBusy(true);
    setError(null);
    setDecision(null);
    try {
      await chain.requestAccess(id);
      const check = await api.checkAccess(id, address);
      setDecision(check);
      if (check.granted) {
        const { blob, name } = await api.download(id);
        saveBlob(blob, name);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const canAsk = decision && !decision.granted && decision.userAttributes?.registered && !/deactivated/.test(decision.reason);

  return (
    <form className="card request" onSubmit={submit}>
      <div className="request-row">
        <label className="field">
          <span>File ID</span>
          <input value={fileId} onChange={(e) => setFileId(e.target.value)} placeholder="e.g. 1" inputMode="numeric" />
        </label>
        <button className="btn btn-primary" disabled={busy || !fileId}>
          {busy ? "Checking…" : "Request access"}
        </button>
      </div>
      <p className="hint">Your request is recorded on the blockchain whether it is granted or denied.</p>
      {decision && (
        <div className={`decision ${decision.granted ? "decision-ok" : "decision-no"}`}>
          <strong>{decision.granted ? "ACCESS GRANTED · download started" : "ACCESS DENIED"}</strong>
          <span>{decision.reason}</span>
          <span className="muted">Policy: {decision.policyText}</span>
          {decision.grant && <Countdown until={decision.grant.expiresAt} label="your access ends in" />}
        </div>
      )}
      {canAsk && <AskOwnerForm fileId={decision.fileId} onSent={onRequested} />}
      <Notice notice={error && { type: "error", text: error }} onClose={() => setError(null)} />
    </form>
  );
}
