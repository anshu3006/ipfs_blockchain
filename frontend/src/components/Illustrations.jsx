// Monochrome illustrations and hand-drawn doodles for the Creatiwise-style UI.
// Pure SVG (no external images), so they scale crisply and stay on-brand.

export function DoodleStar({ className = "doodle-star" }) {
  return (
    <svg className={className} viewBox="0 0 100 100" fill="none" stroke="#0d0d0d" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true">
      <path d="M50 6 L58 38 L92 30 L64 52 L84 84 L52 64 L28 94 L36 58 L6 46 L40 40 Z" />
    </svg>
  );
}

export function DoodleBurst({ className = "doodle-burst" }) {
  return (
    <svg className={className} viewBox="0 0 60 40" fill="none" stroke="#0d0d0d" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M6 30 L18 24" />
      <path d="M10 14 L20 18" />
      <path d="M24 4 L26 15" />
      <path d="M32 36 C40 30 48 32 56 26" />
    </svg>
  );
}

export function DoodleSquiggle({ className = "", style }) {
  return (
    <svg className={className} style={style} viewBox="0 0 80 30" fill="none" stroke="#0d0d0d" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M4 18 C14 4 22 28 32 14 S50 4 58 16 L72 12 M66 6 L72 12 L66 18" />
    </svg>
  );
}

/** Hero visual: a glossy monochrome vault with a shield and floating encrypted blocks. */
export function HeroVault() {
  return (
    <svg viewBox="0 0 400 420" aria-hidden="true">
      <defs>
        <linearGradient id="hvBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.55" stopColor="#cfcfcf" />
          <stop offset="1" stopColor="#7d7d7d" />
        </linearGradient>
        <linearGradient id="hvSide" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#9a9a9a" />
          <stop offset="1" stopColor="#4a4a4a" />
        </linearGradient>
        <linearGradient id="hvShield" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b2b2b" />
          <stop offset="1" stopColor="#000" />
        </linearGradient>
        <radialGradient id="hvShadow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000" stopOpacity="0.35" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="200" cy="370" rx="150" ry="22" fill="url(#hvShadow)" />
      {/* vault box */}
      <path d="M90 140 L200 95 L320 140 L320 320 L200 365 L90 320 Z" fill="url(#hvBody)" />
      <path d="M200 185 L320 140 L320 320 L200 365 Z" fill="url(#hvSide)" opacity="0.55" />
      <path d="M90 140 L200 185 L320 140" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="2" />
      <path d="M200 185 L200 365" stroke="#fff" strokeOpacity="0.5" strokeWidth="2" />
      {/* vault door dial */}
      <circle cx="145" cy="262" r="38" fill="#efefef" stroke="#6d6d6d" strokeWidth="3" />
      <circle cx="145" cy="262" r="24" fill="none" stroke="#9a9a9a" strokeWidth="2" strokeDasharray="4 5" />
      <path d="M145 238 L145 286 M121 262 L169 262" stroke="#4d4d4d" strokeWidth="4" strokeLinecap="round" />
      <circle cx="145" cy="262" r="7" fill="#2b2b2b" />
      {/* shield */}
      <path d="M262 175 C285 185 300 183 312 178 L312 238 C312 268 288 288 262 300 C236 288 212 268 212 238 L212 178 C224 183 239 185 262 175 Z" fill="url(#hvShield)" />
      <path d="M244 237 L258 251 L284 222" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      {/* floating encrypted blocks */}
      <g opacity="0.95">
        <path d="M60 60 L88 48 L116 60 L116 92 L88 104 L60 92 Z" fill="#e9e9e9" stroke="#8a8a8a" />
        <path d="M60 60 L88 72 L116 60 M88 72 L88 104" fill="none" stroke="#8a8a8a" />
        <path d="M300 40 L322 31 L344 40 L344 65 L322 74 L300 65 Z" fill="#2b2b2b" />
        <path d="M300 40 L322 49 L344 40 M322 49 L322 74" fill="none" stroke="#6d6d6d" />
        <path d="M340 230 L356 223 L372 230 L372 248 L356 255 L340 248 Z" fill="#d5d5d5" stroke="#8a8a8a" />
      </g>
      <path d="M88 104 C120 120 140 110 160 104" fill="none" stroke="#0d0d0d" strokeWidth="1.5" strokeDasharray="3 5" />
      <path d="M322 74 C320 100 300 110 290 118" fill="none" stroke="#0d0d0d" strokeWidth="1.5" strokeDasharray="3 5" />
    </svg>
  );
}

/** "Team" visual for the about block: a network of connected wallets. */
export function NetworkNodes() {
  const nodes = [
    [70, 60], [190, 40], [300, 80], [120, 150], [240, 160], [60, 230], [180, 250], [310, 220],
  ];
  const links = [[0, 1], [1, 2], [0, 3], [1, 4], [2, 4], [3, 4], [3, 5], [4, 6], [4, 7], [5, 6], [6, 7]];
  return (
    <svg viewBox="0 0 370 290" aria-hidden="true">
      {links.map(([a, b], i) => (
        <line key={i} x1={nodes[a][0]} y1={nodes[a][1]} x2={nodes[b][0]} y2={nodes[b][1]} stroke="#5a5a5a" strokeWidth="1.5" />
      ))}
      {nodes.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={i === 4 ? 26 : 17} fill={i === 4 ? "#0d0d0d" : "#fff"} stroke="#3a3a3a" strokeWidth="2" />
          {i === 4 ? (
            <path d={`M${x - 8} ${y - 2} h16 v12 h-16 Z M${x - 5} ${y - 2} v-5 a5 5 0 0 1 10 0 v5`} fill="none" stroke="#fff" strokeWidth="2.4" />
          ) : (
            <circle cx={x} cy={y} r="5" fill="#3a3a3a" />
          )}
        </g>
      ))}
    </svg>
  );
}

/** The flowing line pattern on the black "40%" card. */
export function Waves({ className = "waves" }) {
  const lines = Array.from({ length: 16 }, (_, i) => i);
  return (
    <svg className={className} viewBox="0 0 500 260" preserveAspectRatio="none" fill="none" aria-hidden="true">
      {lines.map((i) => (
        <path
          key={i}
          d={`M${40 + i * 14} 260 C ${140 + i * 10} ${150 - i * 4}, ${260 + i * 6} ${120 - i * 5}, 500 ${40 + i * 9}`}
          stroke="#fff"
          strokeOpacity={0.12 + (i % 4) * 0.06}
          strokeWidth="1.3"
        />
      ))}
    </svg>
  );
}

/** Dashed connector between the pinned notes. */
export function DashPath() {
  return (
    <svg className="dash-path" viewBox="0 0 1000 640" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <path d="M590 70 C 470 70, 360 120, 300 170 M 300 330 C 380 380, 470 380, 560 380 M 560 520 C 470 560, 380 520, 330 470" stroke="#7a7a7a" strokeWidth="2" strokeDasharray="6 8" />
    </svg>
  );
}
