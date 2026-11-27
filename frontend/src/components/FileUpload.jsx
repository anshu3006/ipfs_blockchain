// FileUpload component
// 1) backend encrypts + adds to IPFS  2) user registers CID + policy on-chain from MetaMask.
import { useRef, useState } from "react";
import { chain } from "../services/blockchain";
import { uploadToIpfs, isMockCid } from "../services/ipfs";
import PolicyBuilder, { validateGroups } from "./PolicyBuilder";
import Notice from "./Notice";
import { describeGroups, groupsToRules } from "../utils/policy";
import { txUrl } from "../utils/explorer";

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function FileUpload({ defaultPolicy, onUploaded }) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  // Default: the uploader's own department
  const [groups, setGroups] = useState(
    defaultPolicy?.department ? [[{ attr: "department", op: "Equals", value: defaultPolicy.department }]] : []
  );
  const [stage, setStage] = useState(null); // "ipfs" | "chain"
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [dragging, setDragging] = useState(false);

  function pick(f) {
    if (!f) return;
    setFile(f);
    setResult(null);
    setError(null);
  }

  async function submit(e) {
    e.preventDefault();
    if (!file) return;
    setError(null);
    setResult(null);
    const invalid = validateGroups(groups);
    if (invalid) return setError(invalid);
    try {
      setStage("ipfs");
      const stored = await uploadToIpfs(file);
      setStage("chain");
      const { fileId, txHash } = await chain.uploadFileWithRules(stored.cid, stored.name, stored.contentHash, groupsToRules(groups));
      setResult({ ...stored, fileId, txHash, policyText: describeGroups(groups) });
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      onUploaded?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setStage(null);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <label
        className={`dropzone ${dragging ? "dropzone-active" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pick(e.dataTransfer.files[0]);
        }}
      >
        <input ref={inputRef} type="file" hidden onChange={(e) => pick(e.target.files[0])} />
        {file ? (
          <>
            <strong>{file.name}</strong>
            <span className="muted">{formatSize(file.size)} · click to change</span>
          </>
        ) : (
          <>
            <strong>Drop a file here or click to choose</strong>
            <span className="muted">Up to 50 MB. It is encrypted (AES-256) before it reaches IPFS.</span>
          </>
        )}
      </label>

      <h4>Who can access it?</h4>
      <PolicyBuilder groups={groups} onChange={setGroups} />

      <ol className="steps steps-inline">
        <li className={stage === "ipfs" ? "step-current" : stage === "chain" || result ? "step-done" : ""}>Encrypt &amp; store on IPFS</li>
        <li className={stage === "chain" ? "step-current" : result ? "step-done" : ""}>Record on blockchain (MetaMask)</li>
      </ol>

      <button className="btn btn-primary" disabled={!file || !!stage}>
        {stage === "ipfs" ? "Encrypting & uploading…" : stage === "chain" ? "Confirm in MetaMask…" : "Upload file"}
      </button>

      <Notice notice={error && { type: "error", text: error }} onClose={() => setError(null)} />

      {result && (
        <div className="result">
          <div className="result-title">✓ File #{result.fileId} uploaded and registered on-chain</div>
          <dl>
            <dt>CID</dt>
            <dd className="mono">{result.cid}{isMockCid(result.cid) && <span className="badge">local store</span>}</dd>
            <dt>SHA-256</dt>
            <dd className="mono">{result.contentHash}</dd>
            <dt>Access rule</dt>
            <dd>{result.policyText}</dd>
            <dt>Transaction</dt>
            <dd className="mono">
              {txUrl(result.txHash) ? <a href={txUrl(result.txHash)} target="_blank" rel="noreferrer">{result.txHash}</a> : result.txHash}
            </dd>
          </dl>
        </div>
      )}
    </form>
  );
}
