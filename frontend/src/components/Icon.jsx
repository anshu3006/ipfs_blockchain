// Line icon set (24x24, 1.6 stroke) used across the app shell.
const PATHS = {
  dashboard: "M4 4h7v7H4z M13 4h7v4h-7z M13 10h7v10h-7z M4 13h7v7H4z",
  upload: "M12 16V4 M7 9l5-5 5 5 M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
  files: "M7 3h7l5 5v13H7z M14 3v5h5 M10 13h6 M10 17h6",
  shared: "M8 12a3 3 0 1 1 0-.01 M18 6a3 3 0 1 1 0-.01 M18 18a3 3 0 1 1 0-.01 M10.7 10.6l4.6-2.7 M10.7 13.4l4.6 2.7",
  delegated: "M16 3l4 4-4 4 M20 7H9 M8 21l-4-4 4-4 M4 17h11",
  requests: "M4 6h16v12H4z M4 7l8 6 8-6",
  audit: "M5 4h14v16H5z M9 8h6 M9 12h6 M9 16h4",
  alerts: "M12 3l9 16H3z M12 10v4 M12 17v.01",
  admin: "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z M9 12l2 2 4-4",
  search: "M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14z M20 20l-4-4",
  logout: "M15 4h4v16h-4 M10 8l-4 4 4 4 M6 12h10",
  chevron: "M9 6l6 6-6 6",
  external: "M14 4h6v6 M20 4l-9 9 M18 14v5H5V6h5",
  copy: "M8 8h12v12H8z M4 16V4h12",
  command: "M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z",
  dot: "M12 11a1 1 0 1 1 0 2 1 1 0 0 1 0-2",
};

export default function Icon({ name, size = 18, className = "" }) {
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] || PATHS.dot} />
    </svg>
  );
}
