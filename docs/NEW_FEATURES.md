# New features (Phase 3): how they work

| Story | Feature | Where it lives |
|---|---|---|
| US-20 | AND/OR attribute policies + extra attributes (Year …) | contract `Condition`, `uploadFileWithRules`, `setPolicyRules`, `registerUserWithAttributes`; UI `PolicyBuilder` |
| US-19 | Approval workflow (request → approve / reject on-chain) | contract `submitAccessRequest`, `approveRequest`, `rejectRequest`, `cancelRequest`; UI *Requests* page, "Ask the owner" form |
| US-25 | Live countdown for time-limited access | contract `getGrantees`; UI `Countdown` everywhere an expiry is shown |
| US-33 | Audit log export (CSV / JSON) | `GET /api/access/audit/export`; *Audit Log → Export* |
| US-34 | Transaction details | `GET /api/access/tx/:hash`; click any audit row |
| US-35 | Anomaly alerts | `backend/services/anomalyService.js`; *Alerts* page + badge |
| — | Deployment: Sepolia, Pinata, Upstash, Render, Vercel | see [DEPLOYMENT.md](DEPLOYMENT.md) |

---

## US-20 · AND/OR policies

**Model.** A policy is a list of conditions `{group, attr, op, value}`. Conditions in the **same group are OR-ed**, and **groups are AND-ed** (conjunctive normal form, which can express any boolean rule without NOT-of-groups):

```
Dept = CSE AND (Role = Faculty OR Year = 4)
→ [ {0, "department", Equals, "CSE"},
    {1, "role",       Equals, "Faculty"},
    {1, "year",       Equals, "4"} ]
```

- `op` is `Equals` or `NotEquals` (e.g. *Role ≠ Student*).
- `attr` is `role`, `department`, `organization` or **any extra attribute** the admin assigned (`year`, `clearance`, …). Extra attributes are stored per user in `extraAttributes[user][keccak(key)]` and set with `registerUserWithAttributes` / `setUserAttribute` (admin only).
- Groups must be numbered 0, 1, 2… in order; max 16 conditions (bounds gas for `canAccess`).
- The old three-field policy still works: the decision is *simple fields AND rules*. Each setter replaces the whole policy (`updatePolicy` clears rules, `setPolicyRules` clears the simple fields), so there is never a confusing mix.

**Evaluation (on-chain, `_matchesRules`).** Walk the conditions once; keep "has the current group matched?"; when the group number changes and the previous group had no match → deny. Owner, revocation and explicit grants keep their priority:
`owner > inactive > revoked > active grant > simple fields AND rules`.

**Explanation.** The backend mirrors the logic in `policyService.js` only to *explain* a denial
("needs one of (Role = Faculty OR Year = 4), has Role = "Student", Year = "2""). The decision itself always comes from `canAccess`.

**UI.** `PolicyBuilder`: boxes are AND-groups, rows inside a box are OR-conditions, quick-start templates, live preview of the rule. Used on Upload and in *My Files → Manage*.

## US-19 · Approval workflow

```
requester ──submitAccessRequest(file, duration, message)──▶ Pending
owner/delegate ──approveRequest(id, expiresAt)──▶ Approved → creates a normal grant
owner/delegate ──rejectRequest(id, reason)─────▶ Rejected (reason stored on-chain)
requester ──cancelRequest(id)──────────────────▶ Cancelled
```

- Guards: registered requester, not the owner, file active, doesn't already have access, one pending request per file per user, message ≤ 280 chars.
- `expiresAt = 0` approves for the duration the requester asked (0 = no expiry). The approver can pick another duration.
- Approval goes through the same `_grant` as manual grants, so **delegate limits apply**: a delegate's approval never outlives its delegation and can't override the owner's revocation.
- Events `AccessRequestSubmitted / Approved / Rejected / Cancelled` make the whole workflow auditable.
- UI: denied users get an **Ask the owner** form under the decision; owners get a **Requests** tab with a badge, the requester's on-chain attributes, Approve (with duration) / Reject (with reason); requesters see status and the rejection reason under *Shared With Me*.

## US-25 · Live countdown

- `Countdown` component: one shared 1-second clock for the whole page; shows `⏱ ends in 4m 09s`, turns amber under 5 min and red + pulsing under 1 min, then `expired`, and reloads the list so the file disappears.
- **Chain clock alignment:** expiry is checked against `block.timestamp`, which can drift from the computer's clock (the local Hardhat chain runs ahead when many transactions arrive in the same second). `/api/health` returns the latest block timestamp and the app shifts all countdowns and new expiries by that offset.
- Shown in: Shared With Me ("Your access"), access-check results, owner's **Active grants** list (new `getGrantees` view), delegates list, Delegated to Me, request results.

## US-33 · Audit export

`GET /api/access/audit/export?format=csv|json&fileId=&address=&since=` → file download.
CSV columns: `timestamp, block, tx_hash, log_index, event, file_id, actor, subject, details_json`.
Cells are quoted and cells starting with `= + - @` are prefixed (protects against CSV/formula injection in Excel). JSON adds chain id, contract and filters.

The backend now reads events **incrementally** (from the deploy block, in chunks, cached), which matters on Sepolia where RPCs limit `eth_getLogs` ranges.

## US-34 · Transaction details

`GET /api/access/tx/:hash` returns status, block + hash, confirmations, from/to, nonce, gas limit / used (%), gas price, fee in ETH, the **decoded function call** (`approveRequest(uint256,uint64)` with named arguments) and every **decoded event** in that transaction, plus an Etherscan link on Sepolia. Click any audit row to open it.

## US-35 · Anomaly alerts

`anomalyService.detect()` scans the on-chain audit log plus the backend's log of **downloads it refused** (those never reach the chain). Rules (thresholds in `backend/.env`):

| Rule | Severity | Trigger (default) |
|---|---|---|
| Repeated denied attempts | high | ≥ 3 denials by one wallet, each within 10 min of the previous |
| Possible file enumeration | high | denied on ≥ 3 different files within 30 min |
| Revoked user still trying | high | denial after the owner revoked that wallet (and no re-grant) |
| Burst of grants / revocations | medium | ≥ 5 by one wallet in quick succession |
| Repeated rejected requests | medium | ≥ 3 rejections for one wallet in 24 h |
| Key compromise reported | info | `KeyRotated` with reason `KeyCompromise` |

The admin sees all alerts; other users see alerts about themselves or their files. Alerts never block anyone; they point to evidence (each with its transaction). Because it is computed from immutable events, anyone can re-run the analysis and get the same result.

## Tests

- `cd blockchain && npm test` — 61 contract tests (44 existing + 17 new for rules, approvals, grantees).
- `cd backend && npm test` — 8 unit tests for policy explanation and every anomaly rule.
- The full UI flow was run end-to-end against a real local chain (see the demo video/screenshots).
