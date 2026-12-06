// Premium landing details: intro curtain, custom cursor, magnetic buttons,
// a live on-chain proof bar and count-up numbers.
import { useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import { contractInfo } from "../services/blockchain";
import { shortAddress } from "../utils/wallet";
import Icon from "./Icon";

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Wordmark reveal that lifts away like a curtain (once per browser session). */
export function IntroCurtain() {
  const [phase, setPhase] = useState(() => {
    try {
      return sessionStorage.getItem("intro-seen") || reduceMotion() ? "done" : "in";
    } catch {
      return "done";
    }
  });
  useEffect(() => {
    if (phase !== "in") return;
    const a = setTimeout(() => setPhase("out"), 1300);
    const b = setTimeout(() => {
      setPhase("done");
      try {
        sessionStorage.setItem("intro-seen", "1");
      } catch {
        /* ignore */
      }
    }, 2200);
    return () => (clearTimeout(a), clearTimeout(b));
  }, [phase]);
  if (phase === "done") return null;
  return (
    <div className={`intro ${phase === "out" ? "intro-out" : ""}`} aria-hidden="true">
      <div className="intro-word">
        {"SecureIPFS.".split("").map((c, i) => (
          <span key={i} style={{ animationDelay: `${i * 45}ms` }}>{c}</span>
        ))}
      </div>
      <div className="intro-line" />
    </div>
  );
}

/** Dot + ring cursor that grows over links and buttons (fine pointers only). */
export function CustomCursor() {
  const dot = useRef(null);
  const ring = useRef(null);
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches || reduceMotion()) return;
    document.documentElement.classList.add("has-cursor");
    let x = innerWidth / 2;
    let y = innerHeight / 2;
    let rx = x;
    let ry = y;
    let raf;
    const move = (e) => {
      x = e.clientX;
      y = e.clientY;
      const hot = e.target.closest?.("a, button, [data-magnetic], input, select, label, .pin-note, .service");
      ring.current?.classList.toggle("hot", !!hot);
    };
    const cool = () => ring.current?.classList.remove("hot");
    const down = () => ring.current?.classList.add("press");
    const up = () => ring.current?.classList.remove("press");
    const loop = () => {
      rx += (x - rx) * 0.18;
      ry += (y - ry) * 0.18;
      if (dot.current) dot.current.style.transform = `translate(${x}px, ${y}px)`;
      if (ring.current) ring.current.style.transform = `translate(${rx}px, ${ry}px)`;
      raf = requestAnimationFrame(loop);
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", down);
    window.addEventListener("scroll", cool, { passive: true });
    window.addEventListener("pointerup", up);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("scroll", cool);
      window.removeEventListener("pointerup", up);
      document.documentElement.classList.remove("has-cursor");
    };
  }, []);
  return (
    <>
      <div className="cursor-dot" ref={dot} aria-hidden="true" />
      <div className="cursor-ring" ref={ring} aria-hidden="true" />
    </>
  );
}

/** Elements with data-magnetic drift towards the cursor when it is near. */
export function useMagnetic() {
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches || reduceMotion()) return;
    const move = (e) => {
      document.querySelectorAll("[data-magnetic]").forEach((el) => {
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        const dist = Math.hypot(dx, dy);
        const reach = Math.max(r.width, r.height) * 0.9;
        el.style.transform = dist < reach ? `translate(${dx * 0.25}px, ${dy * 0.35}px)` : "";
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
}

/** Count up when scrolled into view. */
export function CountIn({ to, suffix = "", prefix = "" }) {
  const ref = useRef(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const el = ref.current;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - start) / 1400);
        setN(Math.round(to * (1 - Math.pow(1 - k, 4))));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [to]);
  return <span ref={ref}>{prefix}{n.toLocaleString()}{suffix}</span>;
}

/** Live proof that the contract is real: network, contract link and a ticking block number. */
export function LiveProof() {
  const [h, setH] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => api.health().then((x) => alive && setH(x)).catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => ((alive = false), clearInterval(t));
  }, []);
  const chain = h?.blockchain;
  const network = chain?.chainId === 11155111 ? "Sepolia testnet" : chain?.chainId === 31337 ? "Hardhat local chain" : "Connecting…";
  const explorer = contractInfo?.explorer ? `${contractInfo.explorer}/address/${contractInfo.address}` : null;
  return (
    <div className="proof">
      <span className="proof-live"><i /> Live on {network}</span>
      <span className="proof-sep" />
      <span>
        Contract{" "}
        {explorer ? (
          <a href={explorer} target="_blank" rel="noreferrer" className="mono">{shortAddress(contractInfo.address)} <Icon name="external" size={12} /></a>
        ) : (
          <b className="mono">{contractInfo ? shortAddress(contractInfo.address) : "—"}</b>
        )}
      </span>
      <span className="proof-sep" />
      <span>Block <b className="mono">{chain?.blockNumber ? `#${chain.blockNumber.toLocaleString()}` : "…"}</b></span>
      <span className="proof-sep" />
      <span>Storage <b>{h?.ipfs?.using === "pinata" ? "IPFS · Pinata" : h?.ipfs?.using === "kubo" ? "IPFS node" : h ? "Local store" : "…"}</b></span>
    </div>
  );
}
