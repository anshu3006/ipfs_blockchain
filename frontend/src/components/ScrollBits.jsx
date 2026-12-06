// Scroll-linked pieces inspired by the Antigravity site:
//  - IconArc: a row of round icon bubbles riding on a curve that rotates as you scroll
//  - FillText: a large statement whose words darken one by one as it scrolls into view
//  - useTilt: cards tilt towards the cursor
import { useEffect, useRef, useState } from "react";

const ICONS = [
  // simple monochrome line icons (24x24)
  "M4 7h16v10H4z M16 12h2", // wallet
  "M7 11V8a5 5 0 0 1 10 0v3 M6 11h12v9H6z", // lock
  "M7 3h7l4 4v14H7z M14 3v4h4", // file
  "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z M9 12l2 2 4-4", // shield
  "M8 14a4 4 0 1 1 3-6.7L21 7v3h-2v2h-3 M8 11v.01", // key
  "M12 3l8 4.5v9L12 21l-8-4.5v-9z M12 12l8-4.5 M12 12v9 M12 12L4 7.5", // cube
  "M5 12l4 4 10-10", // check
  "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1", // link
  "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6", // eye
  "M12 7v5l3 3 M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18", // clock
  "M4 20V10 M10 20V4 M16 20v-7 M22 20H2", // chart
  "M12 2v4 M12 18v4 M2 12h4 M18 12h4 M5 5l3 3 M16 16l3 3 M5 19l3-3 M16 8l3-3", // sparkle
];

export function IconArc() {
  const ref = useRef(null);
  const [rot, setRot] = useState(0);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      // -1 when the arc enters at the bottom, +1 when it leaves at the top
      const p = (window.innerHeight - r.top) / (window.innerHeight + r.height) * 2 - 1;
      setRot(p * 28);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const n = ICONS.length;
  return (
    <div className="icon-arc" ref={ref} aria-hidden="true">
      <div className="icon-wheel" style={{ transform: `translateX(-50%) rotate(${rot}deg)` }}>
        {ICONS.map((d, i) => {
          const angle = (i - (n - 1) / 2) * (140 / n); // spread over ~140 degrees
          return (
            <div key={i} className="icon-bubble" style={{ transform: `rotate(${angle}deg) translateY(calc(var(--arc-r) * -1)) rotate(${-angle - rot}deg)` }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d={d} />
              </svg>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function FillText({ text, className = "" }) {
  const ref = useRef(null);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      // 0 when the text's top reaches 85% of the viewport, 1 when it reaches 35%
      const start = window.innerHeight * 0.85;
      const end = window.innerHeight * 0.35;
      setProgress(Math.min(1, Math.max(0, (start - r.top) / (start - end))));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const words = text.split(" ");
  const lit = Math.round(progress * words.length);
  return (
    <p ref={ref} className={`fill-text ${className}`}>
      {words.map((w, i) => (
        <span key={i} className={i < lit ? "lit" : ""}>
          {w}{" "}
        </span>
      ))}
    </p>
  );
}

/** Tilts the element towards the cursor (max `max` degrees). */
export function useTilt(max = 6) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const move = (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(900px) rotateY(${x * max}deg) rotateX(${-y * max}deg) translateY(-2px)`;
      el.style.setProperty("--mx", `${(x + 0.5) * 100}%`);
      el.style.setProperty("--my", `${(y + 0.5) * 100}%`);
    };
    const leave = () => {
      el.style.transform = "";
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, [max]);
  return ref;
}
