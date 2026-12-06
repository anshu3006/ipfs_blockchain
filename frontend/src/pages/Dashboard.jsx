// Dashboard: a live overview. A black hero card with an interactive particle field,
// a ticking block number, count-up stats, a 14-day activity chart, a live activity
// feed that polls the chain, and quick actions.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../services/api";
import Notice from "../components/Notice";
import ParticleField from "../components/ParticleField";
import { useTilt } from "../components/ScrollBits";
import { shortAddress } from "../utils/wallet";

const LABELS = {
  UserRegistered: "Registered user",
  UserAttributeSet: "Attribute set",
  FileUploaded: "Uploaded a file",
  PolicyUpdated: "Policy set",
  PolicyRulesUpdated: "AND/OR rule set",
  AccessGranted: "Access granted",
  AccessRevoked: "Access revoked",
  AccessRequested: "Access attempt",
  AccessRequestSubmitted: "Asked for access",
  AccessRequestApproved: "Request approved",
  AccessRequestRejected: "Request rejected",
  AccessRequestCancelled: "Request cancelled",
  ManagementDelegated: "Delegated",
  DelegationRevoked: "Delegation removed",
  KeyRotated: "Key rotated",
  VersionAdded: "New version",
  FileStatusChanged: "Status changed",
  AdminTransferred: "Admin transferred",
};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return `${Math.floor(s)}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** Number that counts up from its previous value. */
function CountUp({ value }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (value === null || value === undefined) return;
    const start = performance.now();
    const a = from.current;
    let raf;
    const step = (t) => {
      const k = Math.min(1, (t - start) / 900);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(a + (value - a) * eased));
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{value === null || value === undefined ? "–" : shown.toLocaleString()}</>;
}

/** Identicon-like gradient avatar from the wallet address. */
function Avatar({ address }) {
  const h = parseInt(address.slice(2, 8), 16) % 360;
  return (
    <span className="dash-avatar" style={{ background: `conic-gradient(from ${h}deg, #0d0d0d, #6b6b6b, #e6e6e6, #0d0d0d)` }}>
      {address.slice(2, 4).toUpperCase()}
    </span>
  );
}

function ActivityChart({ events }) {
  const days = useMemo(() => {
    const out = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      out.push({ d, n: 0 });
    }
    for (const e of events) {
      const t = new Date(e.timestamp);
      t.setHours(0, 0, 0, 0);
      const slot = out.find((x) => x.d.getTime() === t.getTime());
      if (slot) slot.n++;
    }
    return out;
  }, [events]);
  const peak = Math.max(0, ...days.map((x) => x.n));
  const max = Math.max(4, Math.ceil(peak / 2) * 2);
  const total = days.reduce((a, x) => a + x.n, 0);
  return (
    <div className={`chart2 ${total ? "" : "is-empty"}`}>
      <div className="chart2-axis"><span>{max}</span><span>{max / 2}</span><span>0</span></div>
      <div className="chart2-plot">
        {days.map((x, i) => (
          <div key={i} className={`c2-col ${i === 13 ? "today" : ""}`} title={`${x.d.toLocaleDateString()}: ${x.n} event${x.n === 1 ? "" : "s"}`}>
            <div className="c2-bar" style={{ "--h": `${(x.n / max) * 100}%`, "--d": `${i * 35}ms` }}>
              {x.n > 0 && <span>{x.n}</span>}
            </div>
            <small>{i === 13 ? "Today" : x.d.toLocaleDateString(undefined, { day: "2-digit" })}</small>
          </div>
        ))}
        {!total && <p className="chart2-empty">A quiet fortnight. Nothing on-chain yet.</p>}
      </div>
    </div>
  );
}

export default function Dashboard({ session, onNavigate, counts }) {
  const [stats, setStats] = useState(null);
  const [health, setHealth] = useState(null);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState(null);
  const [fresh, setFresh] = useState(new Set());
  const seen = useRef(new Set());
  const tiltRef = useTilt(4);
  const { attributes } = session;

  const load = useCallback(async () => {
    try {
      const [mine, shared, audit, h] = await Promise.all([
        api.myFiles(),
        api.sharedFiles(),
        api.audit({ address: session.address }),
        api.health(),
      ]);
      setStats({ mine: mine.length, shared: shared.length, activity: audit.length });
      setHealth(h);
      // highlight events that appeared since the last poll
      const keys = audit.map((e) => `${e.txHash}-${e.logIndex}`);
      const isFirst = seen.current.size === 0;
      const newOnes = new Set(isFirst ? [] : keys.filter((k) => !seen.current.has(k)));
      keys.forEach((k) => seen.current.add(k));
      setFresh(newOnes);
      setEvents(audit);
    } catch (err) {
      setError(err.message);
    }
  }, [session.address]);

  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);

  // the block number keeps ticking between full refreshes
  useEffect(() => {
    const t = setInterval(() => api.health().then(setHealth).catch(() => {}), 4000);
    return () => clearInterval(t);
  }, []);

  const chain = health?.blockchain;
  const network = chain?.chainId === 11155111 ? "Sepolia" : chain?.chainId === 31337 ? "Hardhat Local" : chain ? `Chain ${chain.chainId}` : "…";
  const role = [attributes.role, attributes.department, attributes.organization].filter(Boolean).join(" · ");

  const actions = [
    ["Upload a file", "Encrypt it and set who can open it", "upload", "↑"],
    ["Shared with me", "Files you can open, and requests", "shared", "⇣"],
    ["Audit log", "Every on-chain action, exportable", "audit", "≡"],
    session.isAdmin ? ["Register users", "Give wallets their attributes", "admin", "＋"] : ["Requests", "Approve or reject access", "requests", "✉"],
  ];

  return (
    <div className="page dash">
      <Notice notice={error && { type: "error", text: error }} />

      {/* HERO */}
      <section className="dash-hero" ref={tiltRef}>
        <ParticleField tone="dark" density={0.0002} radius={110} />
        <div className="dash-hero-inner">
          <div className="dash-hero-top">
            <span className="live-pill"><i /> Live · {network}</span>
            <span className="live-pill">Block <b><CountUp value={chain?.blockNumber ?? null} /></b></span>
          </div>
          <div className="dash-hero-main">
            <Avatar address={session.address} />
            <div>
              <p className="dash-greet">{greeting()},</p>
              <h1 className="dash-title">{role || "Unregistered wallet"}</h1>
              <p className="dash-wallet">{shortAddress(session.address)} {session.isAdmin && <span className="badge badge-admin">Admin</span>}</p>
            </div>
          </div>
          <div className="dash-hero-tags">
            <span>AES-256</span>
            <span>{health?.ipfs?.using === "pinata" ? "Pinata IPFS" : health?.ipfs?.using === "kubo" ? "IPFS node" : "Local store"}</span>
            <span>{health?.keyStore === "upstash" ? "Upstash keys" : "Local keys"}</span>
            {Object.entries(attributes.extra || {}).map(([k, v]) => <span key={k}>{k} {v}</span>)}
          </div>
        </div>
      </section>

      {!attributes.registered && (
        <Notice
          notice={{
            type: "warn",
            text: session.isAdmin
              ? "Your admin wallet has no attributes yet. Register yourself on the Admin page to upload files."
              : `This wallet is not registered yet. Ask the admin to register ${session.address} with your role and department.`,
          }}
        />
      )}

      {/* LEDGER: key numbers, editorial style */}
      <section className="ledger" aria-label="Key numbers">
        {[
          ["01", "Files", "My files", stats?.mine, "mine", ""],
          ["02", "Access", "Shared with me", stats?.shared, "shared", ""],
          ["03", "Chain", "My on-chain events", stats?.activity, "audit", ""],
          ["04", "Governance", "Requests waiting", counts?.requests ?? 0, "requests", counts?.requests ? "attn" : ""],
          ["05", "Security", "Security alerts", counts?.alerts ?? 0, "alerts", counts?.alerts ? "danger" : ""],
        ].map(([no, kicker, label, value, page, tone]) => (
          <button key={no} className={`ledger-cell ${tone}`} onClick={() => onNavigate(page)}>
            <span className="ledger-top"><span>{no}</span><span>{kicker}</span></span>
            <span className="ledger-num"><CountUp value={value} /></span>
            <span className="ledger-label">{label}<span className="ledger-go">↗</span></span>
          </button>
        ))}
      </section>

      <section className="dash-split">
        {/* ACTIVITY */}
        <div className="split-col">
          <header className="sec-head">
            <span className="sec-no">§ 02</span>
            <h3>Activity</h3>
            <span className="sec-meta">14 days · {events.length} event{events.length === 1 ? "" : "s"}</span>
          </header>
          <ActivityChart events={events} />
        </div>

        {/* LIVE FEED */}
        <div className="split-col">
          <header className="sec-head">
            <span className="sec-no">§ 03</span>
            <h3>Live feed</h3>
            <span className="sec-meta live"><i /> Polling chain</span>
          </header>
          {events.length === 0 ? (
            <div className="timeline-empty">
              <span className="tl-node" />
              <div>
                <strong>Waiting for the first block<span className="caret" /></strong>
                <small>Upload a file and it appears here within seconds.</small>
              </div>
            </div>
          ) : (
            <ol className="timeline">
              {events.slice(0, 6).map((e) => {
                const k = `${e.txHash}-${e.logIndex}`;
                const denied = e.event === "AccessRequested" && !e.args.granted;
                return (
                  <li key={k} className={`${fresh.has(k) ? "fresh" : ""} ${denied ? "bad" : ""}`}>
                    <time>{ago(e.timestamp)}</time>
                    <span className="tl-node" />
                    <div>
                      <strong>{denied ? "Access denied" : LABELS[e.event] || e.event}</strong>
                      <small>{e.args.fileId !== undefined && `File #${e.args.fileId} · `}Block {e.blockNumber} · {e.txHash.slice(0, 10)}…</small>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          <button className="text-link" onClick={() => onNavigate("audit")}>Full audit log <span>→</span></button>
        </div>
      </section>

      {/* SHORTCUTS: numbered index rows */}
      <section className="index-list">
        <header className="sec-head">
          <span className="sec-no">§ 04</span>
          <h3>Shortcuts</h3>
          <span className="sec-meta">Ctrl K for everything else</span>
        </header>
        <div className="index-rows">
          {actions.map(([title, sub, page], i) => (
            <button key={page} className="index-row" onClick={() => onNavigate(page)}>
              <span className="idx">{String(i + 1).padStart(2, "0")}</span>
              <strong>{title}</strong>
              <small>{sub}</small>
              <span className="idx-arrow">→</span>
            </button>
          ))}
        </div>
      </section>

      {/* SYSTEM: status ticker */}
      <section className="sys-strip">
        <span><i className={chain?.connected ? "ok" : "bad"} />Chain <b>{chain?.connected ? network : "Disconnected"}</b></span>
        <span><i className="ok" />Contract <b>
          {chain?.explorerUrl ? <a href={chain.explorerUrl} target="_blank" rel="noreferrer">{shortAddress(chain?.contract || "")} ↗</a> : shortAddress(chain?.contract || "")}
        </b></span>
        <span><i className={health?.ipfs?.using === "mock" ? "warn" : "ok"} />Storage <b>{health?.ipfs?.using || "…"}</b></span>
        <span><i className="ok" />Keys <b>{health?.keyStore || "…"}</b></span>
        <span><i className="ok" />Block <b><CountUp value={chain?.blockNumber ?? null} /></b></span>
      </section>
    </div>
  );
}
