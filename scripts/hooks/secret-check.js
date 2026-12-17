// Fallback for the pre-commit hook when Gitleaks is not installed.
// Looks at the lines being added in this commit and stops on anything that looks like a secret.
// `node scripts/hooks/secret-check.js --demo` prints a made-up token for demonstrating the hook.
const { execSync } = require("child_process");
const crypto = require("crypto");

if (process.argv.includes("--demo")) {
  // Random on every run and tied to no account. The prefix is assembled here so that this
  // file itself never contains something a scanner would report.
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const body = Array.from(crypto.randomBytes(36), (b) => alphabet[b % alphabet.length]).join("");
  console.log("GITHUB_TOKEN=" + "gh" + "p_" + body);
  process.exit(0);
}

const RULES = [
  ["Private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["Ethereum private key", /(PRIVATE_KEY|privateKey|private_key)\s*[:=]\s*["']?(0x)?[0-9a-fA-F]{64}\b/],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["JSON Web Token", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ["Secret assigned in code", /(API_KEY|APIKEY|SECRET|TOKEN|PASSWORD|MASTER_KEY|PINATA_JWT)\s*=\s*["']?[A-Za-z0-9_\-\/+]{24,}/i],
];

const diff = execSync("git diff --cached --unified=0 --no-color", { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
let file = "";
let line = 0;
const found = [];
for (const text of diff.split("\n")) {
  if (text.startsWith("+++ ")) file = text.slice(6);
  else if (text.startsWith("@@")) line = Number((text.match(/\+(\d+)/) || [])[1]) - 1;
  else if (text.startsWith("+")) {
    line++;
    for (const [name, pattern] of RULES) if (pattern.test(text)) found.push(`  ${name}  ->  ${file}:${line}`);
  }
}
if (found.length) {
  console.log("Possible secret in the staged changes:");
  console.log(found.join("\n"));
  process.exit(1);
}
