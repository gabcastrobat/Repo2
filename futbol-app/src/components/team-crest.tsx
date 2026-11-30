import { cx } from "./ui";

const PALETTE = ["#4cc9f0", "#f7b32b", "#c8f53c", "#ff7eb6", "#a78bfa", "#2fd36f", "#ff8a4c", "#60a5fa"];

function initials(name: string) {
  const words = name.replace(/[^\p{L}\s]/gu, "").split(/\s+/).filter((w) => w.length > 2 || /^[A-Z]{2,}$/.test(w));
  const w = words.length ? words : name.split(/\s+/);
  return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase();
}

export function TeamCrest({ name, logo, size = 28, className }: { name: string; logo?: string | null; size?: number; className?: string }) {
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} alt="" width={size} height={size} loading="lazy" className={cx("shrink-0 object-contain", className)} style={{ width: size, height: size }} />;
  }
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const color = PALETTE[h % PALETTE.length];
  return (
    <span
      aria-hidden
      className={cx("inline-flex shrink-0 items-center justify-center rounded-full font-display font-bold", className)}
      style={{ width: size, height: size, fontSize: size * 0.4, background: `color-mix(in srgb, ${color} 18%, #11171f)`, color, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${color} 45%, transparent)` }}
    >
      {initials(name)}
    </span>
  );
}
