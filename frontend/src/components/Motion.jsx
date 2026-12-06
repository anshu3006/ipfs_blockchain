// Scroll-driven motion for the whole app.
//  - useScrollFx(): publishes the scroll position as CSS variables (--scroll, --scroll-p)
//    so the stylesheet can move things in the background, and reveals elements as they
//    come into view (anything with data-reveal, plus cards/tables/stats inside the app).
//  - <BackgroundMotion/>: a fixed decorative layer (contour lines + doodles) that drifts
//    at different speeds while you scroll.
import { useEffect } from "react";

const AUTO_REVEAL = ".card, .table-wrap, .stat, .request-card, .alert-card, .empty";

export function useScrollFx() {
  useEffect(() => {
    const root = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // 1. scroll position -> CSS variables (once per animation frame)
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = window.scrollY;
      const max = Math.max(1, document.body.scrollHeight - window.innerHeight);
      root.style.setProperty("--scroll", String(y));
      root.style.setProperty("--scroll-p", (y / max).toFixed(4));
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    update();
    if (!reduce) {
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onScroll);
    }

    // 2. reveal-on-scroll
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("in-view");
            io.unobserve(e.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    const watch = (scope) => {
      scope.querySelectorAll?.(`[data-reveal], ${AUTO_REVEAL}`).forEach((el, i) => {
        if (el.dataset.revealed) return;
        el.dataset.revealed = "1";
        if (reduce) return el.classList.add("in-view");
        if (!el.hasAttribute("data-reveal")) el.setAttribute("data-reveal", "");
        el.style.setProperty("--reveal-delay", `${Math.min(i % 6, 5) * 60}ms`);
        io.observe(el);
      });
    };
    watch(document);
    // pages render new content as you navigate; watch for it
    const mo = new MutationObserver((muts) => {
      for (const m of muts) m.addedNodes.forEach((n) => n.nodeType === 1 && watch(n.parentElement || n));
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      io.disconnect();
      mo.disconnect();
    };
  }, []);
}

/** Fixed background layer: topographic contour lines and hand-drawn doodles that drift with scroll. */
export function BackgroundMotion() {
  const contours = Array.from({ length: 14 }, (_, i) => i);
  return (
    <div className="bg-motion" aria-hidden="true">
      <svg className="bg-contours" viewBox="0 0 1200 900" preserveAspectRatio="xMidYMid slice" fill="none">
        {contours.map((i) => (
          <path
            key={i}
            d={`M-100 ${120 + i * 48} C 200 ${40 + i * 52}, 420 ${260 + i * 40}, 700 ${150 + i * 46} S 1100 ${60 + i * 50}, 1320 ${180 + i * 44}`}
            stroke="#0d0d0d"
            strokeOpacity={0.05 + (i % 3) * 0.015}
            strokeWidth="1.2"
          />
        ))}
      </svg>
      <svg className="bg-doodle d1" viewBox="0 0 100 100" fill="none" stroke="#0d0d0d" strokeWidth="2.4" strokeLinejoin="round">
        <path d="M50 6 L58 38 L92 30 L64 52 L84 84 L52 64 L28 94 L36 58 L6 46 L40 40 Z" />
      </svg>
      <svg className="bg-doodle d2" viewBox="0 0 60 60" fill="none" stroke="#0d0d0d" strokeWidth="2">
        <path d="M10 20 L30 10 L50 20 L50 42 L30 52 L10 42 Z M10 20 L30 30 L50 20 M30 30 L30 52" />
      </svg>
      <svg className="bg-doodle d3" viewBox="0 0 60 60" fill="none" stroke="#0d0d0d" strokeWidth="2">
        <circle cx="30" cy="30" r="22" strokeDasharray="5 6" />
      </svg>
      <svg className="bg-doodle d4" viewBox="0 0 80 30" fill="none" stroke="#0d0d0d" strokeWidth="2" strokeLinecap="round">
        <path d="M4 18 C14 4 22 28 32 14 S50 4 58 16 L72 12" />
      </svg>
      <svg className="bg-doodle d5" viewBox="0 0 40 40" fill="none" stroke="#0d0d0d" strokeWidth="2.4" strokeLinecap="round">
        <path d="M20 4 V36 M4 20 H36" />
      </svg>
    </div>
  );
}
