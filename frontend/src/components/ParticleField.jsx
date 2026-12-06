// Antigravity-style particle field: a canvas of tiny drifting dashes that swirl
// away from the cursor ("anti-gravity") and slowly return to their place.
// Pauses when off screen, respects reduced motion, and stays cheap (~1 draw call per dash).
import { useEffect, useRef } from "react";

const PALETTES = {
  light: ["#0d0d0d", "#3a3a3a", "#6b6b6b", "#9a9a9a", "#4c6ef5", "#f76707"],
  dark: ["#ffffff", "#d0d0d0", "#9a9a9a", "#6b6b6b", "#91a7ff", "#ffa94d"],
};

export default function ParticleField({ density = 0.00012, tone = "light", radius = 130, className = "" }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const colors = PALETTES[tone];
    let w = 0;
    let h = 0;
    let dpr = 1;
    let particles = [];
    let raf = 0;
    let visible = true;
    const mouse = { x: -9999, y: -9999, active: false };

    function seed() {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(40, Math.min(420, Math.round(w * h * density)));
      particles = Array.from({ length: count }, () => {
        const x = Math.random() * w;
        const y = Math.random() * h;
        // accent colours are rare, like the reference
        const c = Math.random() < 0.12 ? colors[4 + Math.floor(Math.random() * 2)] : colors[Math.floor(Math.random() * 4)];
        return {
          hx: x, hy: y, x, y, vx: 0, vy: 0,
          len: 2 + Math.random() * 4,
          angle: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.01,
          drift: 0.15 + Math.random() * 0.35,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.35 + Math.random() * 0.55,
          color: c,
        };
      });
    }

    function frame(t) {
      raf = requestAnimationFrame(frame);
      if (!visible) return;
      ctx.clearRect(0, 0, w, h);
      const time = t * 0.001;
      for (const p of particles) {
        // home position drifts slowly in a small orbit
        const tx = p.hx + Math.cos(time * p.drift + p.phase) * 10;
        const ty = p.hy + Math.sin(time * p.drift * 1.3 + p.phase) * 10;
        // spring back towards home
        p.vx += (tx - p.x) * 0.012;
        p.vy += (ty - p.y) * 0.012;
        // repel from the cursor, with a little swirl
        if (mouse.active) {
          const dx = p.x - mouse.x;
          const dy = p.y - mouse.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < radius * radius) {
            const d = Math.sqrt(d2) || 1;
            const force = (1 - d / radius) * 2.2;
            p.vx += (dx / d) * force - (dy / d) * force * 0.6;
            p.vy += (dy / d) * force + (dx / d) * force * 0.6;
          }
        }
        p.vx *= 0.9;
        p.vy *= 0.9;
        p.x += p.vx;
        p.y += p.vy;
        // dashes point along their motion when moving, otherwise slowly spin
        const speed = Math.hypot(p.vx, p.vy);
        p.angle = speed > 0.3 ? Math.atan2(p.vy, p.vx) : p.angle + p.spin;
        const l = p.len + Math.min(speed * 2, 8);
        const cx = Math.cos(p.angle) * l * 0.5;
        const cy = Math.sin(p.angle) * l * 0.5;
        ctx.globalAlpha = p.alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p.x - cx, p.y - cy);
        ctx.lineTo(p.x + cx, p.y + cy);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    function onMove(e) {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      mouse.active = mouse.x > -radius && mouse.y > -radius && mouse.x < w + radius && mouse.y < h + radius;
    }
    function onLeave() {
      mouse.active = false;
    }

    seed();
    const ro = new ResizeObserver(seed);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    if (reduce) {
      visible = true;
      frame(0);
      cancelAnimationFrame(raf);
    } else {
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, [density, tone, radius]);

  return <canvas ref={ref} className={`particle-field ${className}`} aria-hidden="true" />;
}
