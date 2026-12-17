// Unit tests for the backend's pure logic: policy explanation and anomaly detection.
// Run with `npm test` in backend/ (uses Node's built-in test runner, no extra packages).
const test = require("node:test");
const assert = require("node:assert/strict");
const policy = require("../services/policyService");
const { detect } = require("../services/anomalyService");
const scanner = require("../services/malwareScanService");

const CFG = { deniedCount: 3, deniedWindow: 600e3, probeFiles: 3, probeWindow: 1800e3, massCount: 5, massWindow: 300e3, rejectCount: 3 };
const at = (min) => new Date(Date.UTC(2026, 10, 26, 10, 0) + min * 60e3).toISOString();
const A = "0x00000000000000000000000000000000000000aa";
const B = "0x00000000000000000000000000000000000000bb";
const denied = (min, fileId, user = A) => ({ event: "AccessRequested", args: { fileId, user, granted: false }, timestamp: at(min), txHash: "0x" + min, blockNumber: min });

const POLICY = {
  role: "",
  department: "",
  organization: "",
  rules: [
    { group: 0, attr: "department", op: "Equals", value: "CSE" },
    { group: 1, attr: "role", op: "Equals", value: "Faculty" },
    { group: 1, attr: "year", op: "Equals", value: "4" },
  ],
};

test("describes an AND/OR policy", () => {
  assert.equal(policy.describe(POLICY), "Dept = CSE AND (Role = Faculty OR Year = 4)");
  assert.equal(policy.describe({ role: "", department: "ECE", organization: "", rules: [] }), "Dept = ECE");
  assert.equal(policy.describe({ role: "", department: "", organization: "", rules: [] }), "Any registered user");
});

test("evaluates and explains an AND/OR policy", () => {
  const student = (year, department = "CSE") => ({ role: "Student", department, organization: "SIT", extra: { year } });
  assert.equal(policy.evaluate(POLICY, student("4")).ok, true);
  assert.equal(policy.evaluate(POLICY, { role: "Faculty", department: "CSE", extra: {} }).ok, true);
  const r = policy.evaluate(POLICY, student("2"));
  assert.equal(r.ok, false);
  assert.match(r.failures[0], /needs one of \(Role = Faculty OR Year = 4\)/);
  assert.equal(policy.evaluate(POLICY, student("4", "ECE")).ok, false);
});

test("flags repeated denied attempts and probing", () => {
  const alerts = detect([denied(0, 1), denied(2, 2), denied(4, 3)], [], CFG);
  const types = alerts.map((a) => a.type).sort();
  assert.deepEqual(types, ["PROBING", "REPEATED_DENIALS"]);
  assert.equal(alerts.find((a) => a.type === "REPEATED_DENIALS").count, 3);
});

test("does not flag denials spread out in time", () => {
  assert.equal(detect([denied(0, 1), denied(30, 1), denied(60, 1)], [], CFG).length, 0);
});

test("counts API download refusals together with on-chain denials", () => {
  const api = [{ address: A, fileId: 1, timestamp: at(1) }, { address: A, fileId: 1, timestamp: at(2) }];
  const alerts = detect([denied(0, 1)], api, CFG);
  assert.equal(alerts[0].type, "REPEATED_DENIALS");
  assert.deepEqual(alerts[0].evidence.map((e) => e.source), ["on-chain", "api", "api"]);
});

test("flags a revoked user trying again, but not after a new grant", () => {
  const revoke = { event: "AccessRevoked", args: { fileId: 1, user: A, by: B }, timestamp: at(0), txHash: "0xr", blockNumber: 0 };
  assert.equal(detect([revoke, denied(5, 1)], [], CFG)[0].type, "ACCESS_AFTER_REVOKE");
  const regrant = { event: "AccessGranted", args: { fileId: 1, user: A, by: B, expiresAt: null }, timestamp: at(1), txHash: "0xg", blockNumber: 1 };
  assert.equal(detect([revoke, regrant, denied(5, 1)], [], CFG).length, 0);
});

test("flags a burst of grants by one wallet", () => {
  const grants = [0, 1, 2, 3, 4].map((m) => ({ event: "AccessGranted", args: { fileId: 1, user: A, by: B, expiresAt: null }, timestamp: at(m), txHash: "0x" + m, blockNumber: m }));
  const alerts = detect(grants, [], CFG);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].type, "MASS_GRANTS");
  assert.equal(alerts[0].subject, B);
});

test("reports key compromise as info", () => {
  const e = { event: "KeyRotated", args: { fileId: 4, by: B, reason: "KeyCompromise", version: 2, cid: "x" }, timestamp: at(0), txHash: "0xk", blockNumber: 0 };
  const [a] = detect([e], [], CFG);
  assert.equal(a.severity, "info");
  assert.deepEqual(a.fileIds, [4]);
});

test("malware scan blocks the EICAR test file and passes a clean one", async () => {
  const bad = await scanner.scan(scanner.eicar());
  assert.equal(bad.clean, false);
  assert.equal(bad.engine, "builtin");
  assert.equal(bad.signature, "EICAR-Test-File");
  // also when the test string is buried inside other content
  assert.equal((await scanner.scan(Buffer.concat([Buffer.from("report\n"), scanner.eicar(), Buffer.from("\nend")]))).clean, false);
  const good = await scanner.scan(Buffer.from("lecture notes, unit 3"));
  assert.equal(good.clean, true);
  assert.deepEqual(good.engines, [{ name: "builtin", result: "clean" }]);
});

test("reads ClamAV replies", () => {
  assert.deepEqual(scanner.parseClamReply("stream: OK\0"), { name: "clamav", result: "clean" });
  assert.deepEqual(scanner.parseClamReply("stream: Win.Test.EICAR_HDB-1 FOUND\0"), { name: "clamav", result: "infected", signature: "Win.Test.EICAR_HDB-1" });
  assert.equal(scanner.parseClamReply("INSTREAM size limit exceeded. ERROR").result, "error");
});

test("reads VirusTotal reports against the detection threshold", () => {
  const report = (malicious, label) => ({ data: { attributes: { last_analysis_stats: { malicious }, popular_threat_classification: label && { suggested_threat_label: label } } } });
  assert.equal(scanner.verdictFromVirusTotal(report(0), 3).result, "clean");
  assert.equal(scanner.verdictFromVirusTotal(report(2), 3).result, "clean");
  const hit = scanner.verdictFromVirusTotal(report(41, "trojan.agent/xyz"), 3);
  assert.equal(hit.result, "infected");
  assert.equal(hit.signature, "trojan.agent/xyz");
});

test("groups blocked uploads into one alert per wallet", () => {
  const b = (address, min, name) => ({ address, name, size: 68, contentHash: "0xabc", engine: "builtin", signature: "EICAR-Test-File", timestamp: at(min) });
  const alerts = scanner.toAlerts([b(A, 0, "a.txt"), b(A, 3, "b.txt"), b(B, 1, "c.txt")]);
  assert.equal(alerts.length, 2);
  const a = alerts.find((x) => x.subject === A);
  assert.equal(a.type, "MALWARE_UPLOAD");
  assert.equal(a.severity, "high");
  assert.equal(a.count, 2);
  assert.match(a.detail, /"b.txt" detected as EICAR-Test-File/);
});
