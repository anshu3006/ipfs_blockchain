// PolicyBuilder (US-20): build an AND/OR access policy.
// Each box is a group; a user must satisfy EVERY group (AND), and inside a group ANY one
// condition (OR). Example: [Dept = CSE] AND [Role = Faculty OR Year = 4].
import { ATTRIBUTES, describeGroups } from "../utils/policy";

const newCondition = (attr = "department", value = "") => ({ attr, op: "Equals", value });

export const TEMPLATES = [
  { label: "Any registered user", groups: [] },
  { label: "Dept = CSE", groups: [[newCondition("department", "CSE")]] },
  { label: "Faculty only", groups: [[newCondition("role", "Faculty")]] },
  {
    label: "CSE AND (Faculty OR Year 4)",
    groups: [[newCondition("department", "CSE")], [newCondition("role", "Faculty"), newCondition("year", "4")]],
  },
];

function ValueInput({ condition, onChange }) {
  const attr = ATTRIBUTES.find((a) => a.key === condition.attr);
  if (attr?.options) {
    return (
      <select value={condition.value} onChange={(e) => onChange(e.target.value)} aria-label="Value">
        <option value="">Choose…</option>
        {attr.options.map((o) => <option key={o}>{o}</option>)}
        {condition.value && !attr.options.includes(condition.value) && <option>{condition.value}</option>}
      </select>
    );
  }
  return <input value={condition.value} onChange={(e) => onChange(e.target.value)} placeholder="Value, e.g. SIT" aria-label="Value" />;
}

export default function PolicyBuilder({ groups, onChange }) {
  const update = (gi, ci, patch) =>
    onChange(groups.map((g, i) => (i !== gi ? g : g.map((c, j) => (j !== ci ? c : { ...c, ...patch })))));
  const removeCondition = (gi, ci) =>
    onChange(groups.map((g, i) => (i !== gi ? g : g.filter((_, j) => j !== ci))).filter((g) => g.length));
  const addOr = (gi) => onChange(groups.map((g, i) => (i !== gi ? g : [...g, newCondition("role")])));
  const addAnd = () => onChange([...groups, [newCondition()]]);
  const known = ATTRIBUTES.map((a) => a.key);

  return (
    <div className="policy-builder">
      <div className="template-row">
        <span className="muted">Quick start:</span>
        {TEMPLATES.map((t) => (
          <button type="button" key={t.label} className="btn btn-ghost btn-sm" onClick={() => onChange(structuredClone(t.groups))}>
            {t.label}
          </button>
        ))}
      </div>

      {groups.length === 0 && <p className="hint">No conditions: every registered user can access the file.</p>}

      {groups.map((group, gi) => (
        <div key={gi} className="pb-group-wrap">
          {gi > 0 && <div className="pb-and">AND</div>}
          <div className="pb-group">
            <div className="pb-group-head">
              <span>{group.length > 1 ? "Any one of:" : "Must match:"}</span>
            </div>
            {group.map((c, ci) => (
              <div key={ci} className="pb-row">
                {ci > 0 && <span className="pb-or">OR</span>}
                <select
                  value={known.includes(c.attr) ? c.attr : "__custom"}
                  onChange={(e) => update(gi, ci, { attr: e.target.value === "__custom" ? "" : e.target.value, value: "" })}
                  aria-label="Attribute"
                >
                  {ATTRIBUTES.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
                  <option value="__custom">Other attribute…</option>
                </select>
                {!known.includes(c.attr) && (
                  <input value={c.attr} onChange={(e) => update(gi, ci, { attr: e.target.value })} placeholder="attribute key" aria-label="Attribute key" />
                )}
                <select value={c.op} onChange={(e) => update(gi, ci, { op: e.target.value })} aria-label="Operator" className="pb-op">
                  <option value="Equals">=</option>
                  <option value="NotEquals">≠</option>
                </select>
                <ValueInput condition={c} onChange={(value) => update(gi, ci, { value })} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeCondition(gi, ci)} aria-label="Remove condition">
                  ✕
                </button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost btn-sm pb-add" onClick={() => addOr(gi)}>
              + OR condition
            </button>
          </div>
        </div>
      ))}

      <button type="button" className="btn btn-sm" onClick={addAnd}>
        + AND group
      </button>
      <div className="pb-preview">
        <span className="muted">Rule:</span> <strong>{describeGroups(groups)}</strong>
      </div>
    </div>
  );
}

/** Returns an error message if a condition is incomplete, else null. */
export function validateGroups(groups) {
  for (const g of groups) {
    for (const c of g) {
      if (!c.attr.trim()) return "Every condition needs an attribute";
      if (!c.value.trim()) return `Choose a value for ${c.attr}`;
    }
  }
  if (groups.flat().length > 16) return "At most 16 conditions";
  return null;
}
