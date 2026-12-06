// App component
import { useCallback, useEffect, useState } from "react";
import AppShell from "./components/AppShell";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import UploadFile from "./pages/UploadFile";
import MyFiles from "./pages/MyFiles";
import SharedFiles from "./pages/SharedFiles";
import DelegatedFiles from "./pages/DelegatedFiles";
import AuditLog from "./pages/AuditLog";
import Admin from "./pages/Admin";
import Requests from "./pages/Requests";
import Alerts from "./pages/Alerts";
import { api, setToken } from "./services/api";
import { contractInfo, setSigner } from "./services/blockchain";
import { connectWallet, connectedAccount, onWalletChange } from "./utils/wallet";
import { setChainOffset } from "./utils/time";
import { BackgroundMotion, useScrollFx } from "./components/Motion";
import { useTheme } from "./components/ThemeToggle";

async function syncChainClock() {
  try {
    const h = await api.health();
    if (h.blockchain?.blockTimestamp) setChainOffset(h.blockchain.blockTimestamp * 1000 - Date.now());
  } catch {
    /* keep the old offset */
  }
}

const STORAGE_KEY = "ipfs-share-session";

function loadSaved() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function persist(session) {
  try {
    if (session) sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ address: session.address, token: session.token }));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}

export default function App() {
  useScrollFx();
  const [theme, toggleTheme] = useTheme();
  const [session, setSession] = useState(null);
  const [page, setPage] = useState("dashboard");
  const [restoring, setRestoring] = useState(true);
  const [counts, setCounts] = useState({});

  // Badge counts: pending requests on my files and security alerts (refreshed every 15 s)
  const refreshCounts = useCallback(async () => {
    syncChainClock();
    try {
      const [pending, alerts] = await Promise.all([api.incomingRequests("Pending"), api.alerts()]);
      setCounts({ requests: pending.length, alerts: alerts.alerts.filter((a) => a.severity !== "info").length });
    } catch {
      /* backend unreachable: keep old counts */
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    refreshCounts();
    const t = setInterval(refreshCounts, 15000);
    return () => clearInterval(t);
  }, [session?.address, refreshCounts]); // eslint-disable-line react-hooks/exhaustive-deps

  const logout = useCallback(() => {
    setSession(null);
    setToken(null);
    setSigner(null);
    persist(null);
    setPage("dashboard");
  }, []);

  function login({ signer, token, address, isAdmin, attributes }) {
    setSigner(signer);
    setToken(token);
    const next = { address, token, isAdmin, attributes };
    setSession(next);
    persist(next);
    setPage("dashboard");
  }

  const refreshProfile = useCallback(async () => {
    const me = await api.me();
    setSession((s) => (s ? { ...s, isAdmin: me.isAdmin, attributes: me.attributes } : s));
  }, []);

  // Restore a login after a page reload if MetaMask is still on the same account.
  useEffect(() => {
    (async () => {
      const saved = loadSaved();
      try {
        const account = await connectedAccount();
        if (saved && account && account.toLowerCase() === saved.address.toLowerCase()) {
          const { signer } = await connectWallet(contractInfo?.chainId);
          setSigner(signer);
          setToken(saved.token);
          const me = await api.me();
          setSession({ ...saved, isAdmin: me.isAdmin, attributes: me.attributes });
        }
      } catch {
        persist(null);
      } finally {
        setRestoring(false);
      }
    })();
  }, []);

  // Switching account or network in MetaMask ends the session.
  useEffect(() => onWalletChange(() => logout()), [logout]);

  if (restoring)
    return (
      <div className="splash">
        <span className="splash-logo">SecureIPFS<span className="dot">.</span></span>
        <span className="splash-bar" />
      </div>
    );
  if (!session)
    return (
      <>
        <BackgroundMotion />
        <Login onLogin={login} theme={theme} onToggleTheme={toggleTheme} />
      </>
    );

  const props = { session, counts, onNavigate: setPage, onProfileChanged: refreshProfile, onCountsChanged: refreshCounts };
  const pages = {
    dashboard: <Dashboard {...props} />,
    upload: <UploadFile {...props} />,
    mine: <MyFiles {...props} />,
    shared: <SharedFiles {...props} />,
    delegated: <DelegatedFiles {...props} />,
    requests: <Requests {...props} />,
    audit: <AuditLog {...props} />,
    alerts: <Alerts {...props} />,
    admin: session.isAdmin ? <Admin {...props} /> : <Dashboard {...props} />,
  };

  return (
    <>
      <BackgroundMotion />
      <AppShell session={session} page={page} onNavigate={setPage} onLogout={logout} counts={counts} theme={theme} onToggleTheme={toggleTheme}>
        {pages[page]}
      </AppShell>
    </>
  );
}
