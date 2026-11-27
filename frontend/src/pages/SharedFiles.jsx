// SharedFiles page: files other users' policies allow you to open
import { useCallback, useEffect, useState } from "react";
import { api, saveBlob } from "../services/api";
import FileList from "../components/FileList";
import AccessRequest from "../components/AccessRequest";
import Countdown from "../components/Countdown";
import Notice from "../components/Notice";
import MyRequests from "../components/MyRequests";

export default function SharedFiles({ session }) {
  const [files, setFiles] = useState(null);
  const [notice, setNotice] = useState(null);
  const [requestsTick, setRequestsTick] = useState(0);

  const load = useCallback(() => {
    api.sharedFiles().then(setFiles).catch((err) => setNotice({ type: "error", text: err.message }));
  }, []);
  useEffect(load, [load]);

  async function download(file) {
    try {
      const { blob, name, verified } = await api.download(file.id);
      saveBlob(blob, name);
      setNotice({ type: "success", text: `Downloaded ${name}${verified ? " · integrity verified against on-chain hash" : ""}` });
    } catch (err) {
      setNotice({ type: "error", text: err.message });
      load();
    }
  }

  return (
    <div className="page">
      <h2>Shared with me</h2>
      <p className="lead">Files whose access policy matches your attributes, or that an owner granted to you. Timed grants count down live.</p>
      <Notice notice={notice} onClose={() => setNotice(null)} />

      {files === null ? (
        <p className="muted">Loading…</p>
      ) : (
        <FileList
          files={files}
          showOwner
          empty="No files are shared with you yet."
          access={(f) =>
            f.access?.via === "grant" ? (
              <div className="access-cell">
                <span className="badge badge-admin">Granted</span>
                <Countdown until={f.access.expiresAt} onExpire={load} />
              </div>
            ) : (
              <span className="badge badge-ok">Policy match</span>
            )
          }
          actions={(f) => <button className="btn btn-sm" onClick={() => download(f)}>Download</button>}
        />
      )}

      <h3>Request a file by ID</h3>
      <AccessRequest address={session.address} onRequested={() => setRequestsTick((t) => t + 1)} />

      <h3>My access requests</h3>
      <MyRequests refresh={requestsTick} onChanged={load} />
    </div>
  );
}
