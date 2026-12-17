// Admin page: register wallets and their attributes
import { useState } from "react";
import { ethers } from "ethers";
import { api } from "../services/api";
import { chain } from "../services/blockchain";
import { DEPARTMENTS, ROLES } from "../components/AccessPolicy";
import Notice from "../components/Notice";

export default function Admin({ session, onProfileChanged }) {
  const [form, setForm] = useState({ address: "", role: "Student", department: "CSE", organization: "SIT", year: "", extraKey: "", extraValue: "" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [lookup, setLookup] = useState("");
  const [found, setFound] = useState(null);
  const [newAdmin, setNewAdmin] = useState("");
  const [sure, setSure] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [transferNotice, setTransferNotice] = useState(null);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function register(e) {
    e.preventDefault();
    const address = form.address.trim();
    if (!ethers.isAddress(address)) return setNotice({ type: "error", text: "Enter a valid wallet address (0x…)" });
    setBusy(true);
    setNotice(null);
    try {
      const extra = {};
      if (form.year) extra.year = form.year;
      if (form.extraKey.trim() && form.extraValue.trim()) extra[form.extraKey.trim().toLowerCase()] = form.extraValue.trim();
      if (["role", "department", "organization"].includes(form.extraKey.trim().toLowerCase())) {
        throw new Error("Role, department and organization have their own fields");
      }
      await chain.registerUserWithAttributes(address, form.role, form.department, form.organization, extra);
      const extraText = Object.entries(extra).map(([k, v]) => ` / ${k} ${v}`).join("");
      setNotice({ type: "success", text: `Registered ${address} as ${form.role} / ${form.department} / ${form.organization}${extraText}` });
      if (address.toLowerCase() === session.address.toLowerCase()) onProfileChanged();
      setForm({ ...form, address: "", extraKey: "", extraValue: "" });
    } catch (err) {
      setNotice({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  }

  // The contract has exactly one admin: this gives the role away, it does not add a second admin.
  async function transfer(e) {
    e.preventDefault();
    const address = newAdmin.trim();
    if (!ethers.isAddress(address)) return setTransferNotice({ type: "error", text: "Enter a valid wallet address (0x…)" });
    if (address.toLowerCase() === session.address.toLowerCase()) return setTransferNotice({ type: "error", text: "This wallet is already the admin" });
    if (!sure) return setTransferNotice({ type: "error", text: "Tick the box to confirm you understand" });
    setTransferring(true);
    setTransferNotice(null);
    try {
      await chain.transferAdmin(address);
      setTransferNotice({ type: "success", text: `Admin role transferred to ${address}. This wallet is now an ordinary user.` });
      setNewAdmin("");
      setSure(false);
      onProfileChanged(); // this wallet is no longer admin: the app leaves this page
    } catch (err) {
      setTransferNotice({ type: "error", text: err.message });
    } finally {
      setTransferring(false);
    }
  }

  async function find(e) {
    e.preventDefault();
    setFound(null);
    if (!ethers.isAddress(lookup.trim())) return setFound({ error: "Enter a valid wallet address" });
    try {
      setFound(await api.user(lookup.trim()));
    } catch (err) {
      setFound({ error: err.message });
    }
  }

  return (
    <div className="page">
      <h2>Admin · user registry</h2>
      <p className="lead">Attributes stored here are what the smart contract checks against each file's access policy.</p>

      <div className="grid-2">
        <form className="card" onSubmit={register}>
          <h3>Register or update a user</h3>
          <label className="field">
            <span>Wallet address</span>
            <div className="input-with-btn">
              <input value={form.address} onChange={set("address")} placeholder="0x…" spellCheck={false} />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm({ ...form, address: session.address })}>
                Me
              </button>
            </div>
          </label>
          <div className="grid-3">
            <label className="field">
              <span>Role</span>
              <select value={form.role} onChange={set("role")}>
                {ROLES.filter(Boolean).map((r) => <option key={r}>{r}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Department</span>
              <select value={form.department} onChange={set("department")}>
                {DEPARTMENTS.filter(Boolean).map((d) => <option key={d}>{d}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Organization</span>
              <input value={form.organization} onChange={set("organization")} />
            </label>
          </div>
          <div className="grid-3">
            <label className="field">
              <span>Year (optional)</span>
              <select value={form.year} onChange={set("year")}>
                <option value="">—</option>
                {["1", "2", "3", "4"].map((y) => <option key={y}>{y}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Other attribute</span>
              <input value={form.extraKey} onChange={set("extraKey")} placeholder="e.g. clearance" />
            </label>
            <label className="field">
              <span>Value</span>
              <input value={form.extraValue} onChange={set("extraValue")} placeholder="e.g. high" />
            </label>
          </div>
          <p className="hint">Extra attributes (like Year) can be used in AND/OR policies, e.g. Dept = CSE AND (Role = Faculty OR Year = 4).</p>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Confirm in MetaMask…" : "Register user"}</button>
          <Notice notice={notice} onClose={() => setNotice(null)} />
        </form>

        <form className="card" onSubmit={find}>
          <h3>Look up a user</h3>
          <label className="field">
            <span>Wallet address</span>
            <input value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="0x…" spellCheck={false} />
          </label>
          <button className="btn">Look up</button>
          {found?.error && <Notice notice={{ type: "error", text: found.error }} />}
          {found && !found.error && (
            <dl className="kv">
              <dt>Status</dt>
              <dd>
                <span className={`badge ${found.registered ? "badge-ok" : "badge-off"}`}>
                  {found.registered ? "Registered" : "Not registered"}
                </span>
              </dd>
              <dt>Role</dt>
              <dd>{found.role || "—"}</dd>
              <dt>Department</dt>
              <dd>{found.department || "—"}</dd>
              <dt>Organization</dt>
              <dd>{found.organization || "—"}</dd>
              {Object.entries(found.extra || {}).map(([k, v]) => (
                <div key={k} className="kv-row">
                  <dt>{k.charAt(0).toUpperCase() + k.slice(1)}</dt>
                  <dd>{v || "—"}</dd>
                </div>
              ))}
            </dl>
          )}
        </form>
      </div>

      <form className="card" onSubmit={transfer}>
        <h3>Transfer the admin role</h3>
        <p className="lead">
          There is one admin at a time. Transferring makes the wallet below the admin and turns this wallet into an ordinary
          user. Only the new admin can give it back.
        </p>
        <label className="field">
          <span>New admin wallet address</span>
          <input value={newAdmin} onChange={(e) => setNewAdmin(e.target.value)} placeholder="0x…" spellCheck={false} />
        </label>
        <label className="field">
          <span>
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /> I checked the address and
            understand this wallet will stop being admin
          </span>
        </label>
        <button className="btn" disabled={transferring}>{transferring ? "Confirm in MetaMask…" : "Transfer admin role"}</button>
        <Notice notice={transferNotice} onClose={() => setTransferNotice(null)} />
      </form>
    </div>
  );
}
