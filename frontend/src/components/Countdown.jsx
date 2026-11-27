// Countdown component (US-25): a live, ticking "time left" for grants and delegations.
import { useEffect, useRef, useState } from "react";
import { chainNow, formatDate } from "../utils/time";

// One shared 1-second clock for every countdown on the page.
const listeners = new Set();
let timer = null;
function subscribe(fn) {
  listeners.add(fn);
  if (!timer) timer = setInterval(() => listeners.forEach((l) => l(chainNow())), 1000);
  return () => {
    listeners.delete(fn);
    if (!listeners.size) {
      clearInterval(timer);
      timer = null;
    }
  };
}

export function useNow() {
  const [now, setNow] = useState(chainNow());
  useEffect(() => subscribe(setNow), []);
  return now;
}

function toMs(value) {
  return typeof value === "number" ? value * 1000 : Date.parse(value);
}

/** "2d 4h", "3h 12m", "4m 09s", "42s" */
export function formatLeft(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m) return `${m}m ${String(sec).padStart(2, "0")}s`;
  return `${sec}s`;
}

/**
 * @param until    ISO date or unix seconds; null = no expiry
 * @param onExpire called once when the countdown reaches zero (e.g. to reload the list)
 * @param label    text before the time, default "ends in"
 */
export default function Countdown({ until, onExpire, label = "ends in", foreverText = "no expiry" }) {
  const now = useNow();
  const end = until === null || until === undefined ? null : toMs(until);
  const left = end === null ? Infinity : end - now;

  const expired = end !== null && left <= 0;
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (!expired) return;
    // Give the chain a moment to mine a block past the expiry, then reload (and once more to be safe)
    const t1 = setTimeout(() => onExpireRef.current?.(), 2500);
    const t2 = setTimeout(() => onExpireRef.current?.(), 8000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [expired]);

  if (end === null) return <span className="countdown countdown-forever">∞ {foreverText}</span>;
  if (left <= 0) {
    return (
      <span className="countdown countdown-expired" title={formatDate(new Date(end).toISOString())}>
        ⏱ expired
      </span>
    );
  }
  const tone = left < 60e3 ? "countdown-danger" : left < 5 * 60e3 ? "countdown-warn" : "";
  return (
    <span className={`countdown ${tone}`} title={`Ends ${formatDate(new Date(end).toISOString())}`} role="timer">
      ⏱ {label} <strong>{formatLeft(left)}</strong>
    </span>
  );
}
