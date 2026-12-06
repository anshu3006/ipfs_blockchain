// Premium app shell: a left sidebar grouped like an enterprise console, a top bar
// with breadcrumb, network status and the ⌘K command palette, and animated page changes.
import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import ThemeToggle from "./ThemeToggle";
import { shortAddress } from "../utils/wallet";
import { contractInfo } from "../services/blockchain";

export const NAV = [
  { group: "Overview", items: [{ id: "dashboard", label: "Dashboard", icon: "dashboard", hint: "Live overview" }] },
  {
    group: "Files",
    items: [
      { id: "upload", label: "Upload", icon: "upload", hint: "Encrypt and register a file" },
      { id: "mine", label: "My files", icon: "files", hint: "Files you own" },
      { id: "shared", label: "Shared with me", icon: "shared", hint: "Files you can open" },
      { id: "delegated", label: "Delegated to me", icon: "delegated", hint: "Files you manage" },
    ],
  },
  {
    group: "Governance",
    items: [
      { id: "requests", label: "Requests", icon: "requests", count: "requests", hint: "Approve or reject access" },
      { id: "audit", label: "Audit log", icon: "audit", hint: "Every on-chain event" },
      { id: "alerts", label: "Alerts", icon: "alerts", count: "alerts", danger: true, hint: "Suspicious activity" },
    ],
  },
  { group: "Administration", adminOnly: true, items: [{ id: "admin", label: "User registry", icon: "admin", hint: "Register wallets" }] },
];

const NETWORK = contractInfo?.chainId === 11155111 ? "Sepolia" : contractInfo?.chainId === 31337 ? "Hardhat Local" : "Unknown network";

function CommandPalette({ open, onClose, items, onPick }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef(null);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter((x) => !s || `${x.label} ${x.hint} ${x.group}`.toLowerCase().includes(s));
  }, [q, items]);

  useEffect(() => {
    if (open) {
      setQ("");
      setI(0);
      setTimeout(() => input.current?.focus(), 10);
    }
  }, [open]);
  useEffect(() => setI(0), [q]);

  if (!open) return null;
  const key = (e) => {
    if (e.key === "ArrowDown") (e.preventDefault(), setI((x) => Math.min(list.length - 1, x + 1)));
    if (e.key === "ArrowUp") (e.preventDefault(), setI((x) => Math.max(0, x - 1)));
    if (e.key === "Enter" && list[i]) onPick(list[i]);
    if (e.key === "Escape") onClose();
  };
  return (
    <div className="cmdk-backdrop" onClick={onClose}>
      <div className="cmdk" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Command palette">
        <div className="cmdk-input">
          <Icon name="search" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={key} placeholder="Jump to a page or action…" />
          <kbd>esc</kbd>
        </div>
        <ul className="cmdk-list">
          {list.length === 0 && <li className="cmdk-empty">No results for “{q}”</li>}
          {list.map((x, n) => (
            <li key={x.id + x.label} className={n === i ? "active" : ""} onMouseEnter={() => setI(n)} onClick={() => onPick(x)}>
              <span className="cmdk-ico"><Icon name={x.icon} /></span>
              <span className="cmdk-text">
                <strong>{x.label}</strong>
                <small>{x.hint}</small>
              </span>
              <span className="cmdk-group">{x.group}</span>
            </li>
          ))}
        </ul>
        <div className="cmdk-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
          <span><kbd>↵</kbd> open</span>
          <span><kbd>Ctrl</kbd><kbd>K</kbd> toggle</span>
        </div>
      </div>
    </div>
  );
}

export default function AppShell({ session, page, onNavigate, onLogout, counts = {}, theme, onToggleTheme, children }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);
  const groups = NAV.filter((g) => !g.adminOnly || session.isAdmin);
  const flat = groups.flatMap((g) => g.items.map((it) => ({ ...it, group: g.group })));
  const current = flat.find((x) => x.id === page) || flat[0];

  const paletteItems = [
    ...flat,
    { id: "__copy", label: "Copy wallet address", icon: "copy", hint: shortAddress(session.address), group: "Actions" },
    ...(contractInfo?.explorer
      ? [{ id: "__etherscan", label: "Open contract on Etherscan", icon: "external", hint: shortAddress(contractInfo.address), group: "Actions" }]
      : []),
    { id: "__logout", label: "Log out", icon: "logout", hint: "End this session", group: "Actions" },
  ];

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pick = (x) => {
    setPaletteOpen(false);
    if (x.id === "__copy") {
      navigator.clipboard?.writeText(session.address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } else if (x.id === "__etherscan") window.open(`${contractInfo.explorer}/address/${contractInfo.address}`, "_blank", "noreferrer");
    else if (x.id === "__logout") onLogout();
    else onNavigate(x.id);
  };

  const role = [session.attributes?.role, session.attributes?.department].filter(Boolean).join(" · ") || "Unregistered";

  return (
    <div className={`shell ${collapsed ? "shell-collapsed" : ""}`}>
      <aside className="sidebar">
        <div className="side-brand">
          <span className="side-logo">S</span>
          <span className="side-word">SecureIPFS<span className="dot">.</span></span>
        </div>
        <button className="side-search" onClick={() => setPaletteOpen(true)}>
          <Icon name="search" size={16} />
          <span>Search</span>
          <kbd>Ctrl K</kbd>
        </button>
        <nav className="side-nav">
          {groups.map((g) => (
            <div key={g.group} className="side-group">
              <div className="side-label">{g.group}</div>
              {g.items.map((it) => (
                <button key={it.id} className={`side-item ${page === it.id ? "active" : ""}`} onClick={() => onNavigate(it.id)} title={it.label}>
                  <Icon name={it.icon} />
                  <span className="side-text">{it.label}</span>
                  {it.count && counts[it.count] > 0 && <span className={`side-count ${it.danger ? "danger" : ""}`}>{counts[it.count]}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <div className="side-user">
            <span className="side-avatar">{session.address.slice(2, 4).toUpperCase()}</span>
            <div className="side-user-text">
              <strong>{shortAddress(session.address)}</strong>
              <small>{role}{session.isAdmin ? " · Admin" : ""}</small>
            </div>
          </div>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} label />
          <button className="side-item" onClick={onLogout} title="Log out">
            <Icon name="logout" />
            <span className="side-text">Log out</span>
          </button>
          <button className="side-collapse" onClick={() => setCollapsed((c) => !c)} aria-label="Collapse sidebar">
            <Icon name="chevron" size={16} />
          </button>
        </div>
      </aside>

      <div className="shell-main">
        <header className="topbar">
          <div className="crumbs">
            <span className="muted">{current.group}</span>
            <Icon name="chevron" size={14} />
            <strong>{current.label}</strong>
          </div>
          <div className="topbar-right">
            {copied && <span className="toast-mini">Address copied</span>}
            <span className="net-pill"><i /> {NETWORK}</span>
            <button className="btn btn-sm" onClick={() => setPaletteOpen(true)}>
              <Icon name="command" size={14} /> Quick actions
            </button>
          </div>
        </header>
        <main className="container page-anim" key={page}>
          {children}
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} items={paletteItems} onPick={pick} />
    </div>
  );
}
