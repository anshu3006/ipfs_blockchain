// Policy helpers: a JavaScript mirror of the contract's policy check, used only to EXPLAIN
// decisions. The decision itself always comes from the contract (canAccess).
//
// A policy is the simple fields (role/department/organization; empty = any) AND the AND/OR
// rules: conditions with the same group are OR-ed, groups are AND-ed.

const LABELS = { role: "Role", department: "Dept", organization: "Org" };

function label(attr) {
  return LABELS[attr] || attr.charAt(0).toUpperCase() + attr.slice(1);
}

function attrValue(user, attr) {
  if (attr in LABELS) return user[attr] || "";
  return user.extra?.[attr] || "";
}

function conditionText(c) {
  return `${label(c.attr)} ${c.op === "NotEquals" ? "≠" : "="} ${c.value || "(empty)"}`;
}

/** [[cond, cond], [cond]] — conditions grouped by group number. */
function groups(rules = []) {
  const out = [];
  for (const c of rules) (out[c.group] ||= []).push(c);
  return out.filter(Boolean);
}

/** "Dept = CSE AND (Role = Faculty OR Year = 4)" */
function describe(policy) {
  const parts = ["role", "department", "organization"]
    .filter((k) => policy[k])
    .map((k) => `${label(k)} = ${policy[k]}`);
  for (const g of groups(policy.rules)) {
    const text = g.map(conditionText).join(" OR ");
    parts.push(g.length > 1 ? `(${text})` : text);
  }
  return parts.length ? parts.join(" AND ") : "Any registered user";
}

function matches(c, user) {
  const eq = attrValue(user, c.attr) === c.value;
  return c.op === "NotEquals" ? !eq : eq;
}

/** { ok, failures: ["Dept requires CSE (has ECE)", "none of (Role = Faculty OR Year = 4)"] } */
function evaluate(policy, user) {
  const failures = [];
  for (const k of ["role", "department", "organization"]) {
    if (policy[k] && policy[k] !== user[k]) failures.push(`${label(k)} requires "${policy[k]}" (has "${user[k] || "none"}")`);
  }
  for (const g of groups(policy.rules)) {
    if (!g.some((c) => matches(c, user))) {
      const has = [...new Set(g.map((c) => c.attr))].map((a) => `${label(a)} = "${attrValue(user, a) || "none"}"`).join(", ");
      failures.push(
        g.length > 1 ? `needs one of (${g.map(conditionText).join(" OR ")}), has ${has}` : `needs ${conditionText(g[0])}, has ${has}`
      );
    }
  }
  return { ok: failures.length === 0, failures };
}

module.exports = { describe, evaluate, groups, conditionText };
