// Policy helpers (mirror of backend/services/policyService.js, for display and the builder).
// A policy = simple fields (role/department/organization) AND rules; rules with the same group
// are OR-ed and the groups are AND-ed.

export const ATTRIBUTES = [
  { key: "role", label: "Role", options: ["Student", "Faculty", "Staff", "Admin"] },
  { key: "department", label: "Department", short: "Dept", options: ["CSE", "ECE", "ISE", "MECH", "CIVIL", "EEE"] },
  { key: "organization", label: "Organization", short: "Org" },
  { key: "year", label: "Year", options: ["1", "2", "3", "4"] },
];

export const OP = { Equals: 0, NotEquals: 1 };

export function attrLabel(key, short = true) {
  const a = ATTRIBUTES.find((x) => x.key === key);
  if (!a) return key.charAt(0).toUpperCase() + key.slice(1);
  return short ? a.short || a.label : a.label;
}

export function conditionText(c) {
  return `${attrLabel(c.attr)} ${c.op === "NotEquals" ? "≠" : "="} ${c.value || "(empty)"}`;
}

/** File policy -> [[{attr, op, value}, …], …] (simple fields become one-condition groups). */
export function policyToGroups(policy) {
  const groups = ["role", "department", "organization"]
    .filter((k) => policy?.[k])
    .map((k) => [{ attr: k, op: "Equals", value: policy[k] }]);
  const byGroup = [];
  for (const r of policy?.rules || []) (byGroup[r.group] ||= []).push({ attr: r.attr, op: r.op, value: r.value });
  return [...groups, ...byGroup.filter(Boolean)];
}

/** Builder groups -> contract Condition[] ({ group, attr, op (number), value }). Empty groups are dropped. */
export function groupsToRules(groups) {
  const rules = [];
  groups
    .map((g) => g.filter((c) => c.attr))
    .filter((g) => g.length)
    .forEach((g, gi) => g.forEach((c) => rules.push({ group: gi, attr: c.attr.trim().toLowerCase(), op: OP[c.op] ?? 0, value: c.value.trim() })));
  return rules;
}

export function describeGroups(groups) {
  const parts = groups
    .filter((g) => g.length)
    .map((g) => {
      const text = g.map(conditionText).join(" OR ");
      return g.length > 1 ? `(${text})` : text;
    });
  return parts.length ? parts.join(" AND ") : "Any registered user";
}

/** "Dept = CSE AND (Role = Faculty OR Year = 4)" */
export function describePolicy(policy) {
  return describeGroups(policyToGroups(policy));
}
