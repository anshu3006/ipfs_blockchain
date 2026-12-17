# Security testing

What we check, with which tool, what it found and what we did about it.
The checks run automatically on every push (`.github/workflows/security.yml`); the results
below are from the run on 17 December 2026.

## Summary

| Tool | What it checks | Result | Blocks a push? |
|---|---|---|---|
| **Slither** 0.11.6 | Smart contract (`FileStorage.sol`), 102 detectors | 0 High · 6 Medium · 12 Low | Yes, on any High |
| **Gitleaks** 8.21.2 | Keys and tokens in every commit of every branch | 15 commits scanned, no leaks | Yes, on any finding |
| **npm audit** | Known vulnerabilities in our packages | 2 High, 1 Moderate, all in indirect packages | Only on a Critical finding |
| **Malware scan** (in the app) | Every uploaded file, before encryption | EICAR test file blocked | Blocks the upload |
| **Tests** | Contract suite and backend unit tests | Backend: 12 of 12 passing. The contract suite runs in the workflow. | Yes |

## Slither: smart contract

Slither reads the Solidity source and looks for known bug patterns. Full output:
[slither-report.md](slither-report.md).

| Finding | Count | Severity | Where | Decision |
|---|---|---|---|---|
| Local variable never initialised | 6 | Medium | `count` and `j` in `getDelegates`, `getManagedFiles`, `getAccessibleFiles` | Accepted. These are counters in read-only functions. Solidity sets them to 0, which is the value we want. |
| Comparison uses `block.timestamp` | 12 | Low | Expiry checks for grants and delegations | Accepted by design. Time-limited access has to compare against the block time. A block producer can shift it by a few seconds, which does not matter for rights that last minutes to days. |

No High findings: nothing was found for re-entrancy, unprotected functions, unchecked
external calls or self-destruct. The contract holds no Ether and makes no external calls.

## Gitleaks: leaked secrets

Gitleaks scans the content of every commit for private keys, API tokens and passwords.

- 15 commits across `main` and `starter`: **no leaks found**.
- `.env` files are in `.gitignore`; only the `.env.example` files with empty values are committed.
- The Hardhat test keys used in local development are public test values and are never used on a real network.

The same check runs on a developer's machine before each commit (see below), so a secret is
stopped before it ever reaches GitHub.

## npm audit: dependencies

| Package | Severity | Comes from | Decision |
|---|---|---|---|
| `ws` (denial of service through WebSocket pong replies) | High | `ethers` 6 | Not reachable. The app talks to the blockchain over HTTPS (JSON-RPC) and never opens a WebSocket. The only automatic fix is a downgrade to `ethers` 5, which would break the code. Will be picked up with the next `ethers` release. |
| `ethers` | High | Reported only because it includes `ws` | Same as above. |
| `semver` (slow regular expression) | Moderate | Indirect, backend | Fixable with `npm audit fix`. |

## Malware scan: uploaded files

Files are checked before they are encrypted, because nothing can inspect them afterwards.

| Engine | Status | What it catches |
|---|---|---|
| Built-in | Always on | The EICAR anti-virus test file |
| VirusTotal hash lookup | On when `VIRUSTOTAL_API_KEY` is set | Files already known to be malicious. Only the SHA-256 is sent, never the file. |
| ClamAV | On when `CLAMAV_HOST` is set | Scans the file content |

A blocked upload is not stored on IPFS, no key is saved and no transaction is sent. The
attempt appears on the Alerts page as "Malware upload blocked".

Limit: the hash lookup only recognises files that were reported before. It is a first line of
defence, not a guarantee.

## Run the checks yourself

```bash
# Slither (needs Python): pip install slither-analyzer
cd blockchain
npx hardhat compile
slither . --ignore-compile --filter-paths node_modules

# Gitleaks: winget install gitleaks   (macOS: brew install gitleaks)
gitleaks git -v .

# Dependencies
npm audit --omit=dev --prefix backend
npm audit --omit=dev --prefix frontend

# Tests
npm test
```

## Stop secrets before they are committed

Run once after cloning:

```bash
npm run hooks
```

From then on every `git commit` is checked. With Gitleaks installed the hook uses it; without
it, a small built-in check covers private keys, GitHub and AWS tokens, JWTs and secrets assigned
in code.

### Demo

```bash
node scripts/hooks/secret-check.js --demo > demo-secret.txt   # a made-up token, tied to no account
git add demo-secret.txt
git commit -m "demo"          # refused: "COMMIT BLOCKED"
git reset demo-secret.txt     # take it out again
del demo-secret.txt           # macOS/Linux: rm demo-secret.txt
```

## What this is not

These are automated checks. They catch known patterns; they are not a manual security audit
of the contract or the application.
