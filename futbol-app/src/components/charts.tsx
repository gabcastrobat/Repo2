import type { Result } from "@/lib/team-analytics";
import { cx, num, pct } from "./ui";

/** Barra 1X2: local / empate / visitante. */
export function ProbBar({ home, draw, away, homeName, awayName, compact }: { home: number; draw: number; away: number; homeName?: string; awayName?: string; compact?: boolean }) {
  const seg = [
    { v: home, c: "bg-home", t: "text-home", l: compact ? "1" : (homeName ?? "Local") },
    { v: draw, c: "bg-draw", t: "text-muted", l: compact ? "X" : "Empate" },
    { v: away, c: "bg-away", t: "text-away", l: compact ? "2" : (awayName ?? "Visitante") },
  ];
  return (
    <div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`Local ${pct(home)}, empate ${pct(draw)}, visitante ${pct(away)}`}>
        {seg.map((s, i) => (
          <div key={i} className={cx(s.c, "h-full first:rounded-l-full last:rounded-r-full")} style={{ width: `${s.v * 100}%` }} />
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-3 text-xs">
        {seg.map((s, i) => (
          <div key={i} className={cx("min-w-0", i === 1 ? "text-center" : i === 2 ? "text-right" : "")}>
            <span className={cx("font-display text-base font-bold", s.t)}>{pct(s.v)}</span>
            {!compact && <span className="block truncate text-[11px] text-faint">{s.l}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Comparación de una estadística entre local y visitante. */
export function StatCompare({ label, home, away, percent, digits = 0 }: { label: string; home: number | null; away: number | null; percent?: boolean; digits?: number }) {
  const h = home ?? 0, a = away ?? 0;
  const total = h + a || 1;
  const fmt = (v: number | null) => (v === null ? "–" : `${digits ? num(v, digits) : Math.round(v)}${percent ? "%" : ""}`);
  const hWins = h > a, aWins = a > h;
  return (
    <div className="py-2">
      <div className="mb-1.5 flex items-center justify-between text-sm">
        <span className={cx("w-12 font-semibold tabular-nums", hWins ? "text-home" : "text-muted")}>{fmt(home)}</span>
        <span className="text-center text-xs text-muted">{label}</span>
        <span className={cx("w-12 text-right font-semibold tabular-nums", aWins ? "text-away" : "text-muted")}>{fmt(away)}</span>
      </div>
      <div className="flex gap-1">
        <div className="flex h-1.5 flex-1 justify-end overflow-hidden rounded-full bg-surface-3">
          <div className={cx("h-full rounded-full", hWins ? "bg-home" : "bg-home/40")} style={{ width: `${(h / total) * 100}%` }} />
        </div>
        <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
          <div className={cx("h-full rounded-full", aWins ? "bg-away" : "bg-away/40")} style={{ width: `${(a / total) * 100}%` }} />
        </div>
      </div>
    </div>
  );
}

const RES = { W: { t: "G", c: "bg-win text-[#04210f]" }, D: { t: "E", c: "bg-draw text-[#0a0e13]" }, L: { t: "P", c: "bg-loss text-[#2a0507]" } } as const;

/** Píldoras de forma. Recibe los resultados de más antiguo → más reciente. */
export function FormPills({ results, size = "md" }: { results: (Result | string)[]; size?: "sm" | "md" }) {
  const list = results.filter((r): r is Result => r === "W" || r === "D" || r === "L");
  if (!list.length) return <span className="text-xs text-faint">Sin datos</span>;
  return (
    <span className="inline-flex gap-1" aria-label={`Forma: ${list.map((r) => RES[r].t).join(" ")} (la última a la derecha)`}>
      {list.map((r, i) => (
        <span
          key={i}
          className={cx(
            "inline-flex items-center justify-center rounded font-display font-bold",
            size === "sm" ? "size-[18px] text-[11px]" : "size-6 text-[13px]",
            RES[r].c,
            i === list.length - 1 && "ring-2 ring-text/30 ring-offset-1 ring-offset-surface",
          )}
        >
          {RES[r].t}
        </span>
      ))}
    </span>
  );
}

/** Índice 0-100 con etiqueta. */
export function RatingRow({ label, value, hint }: { label: string; value: number; hint?: string }) {
  const tone = value >= 60 ? "bg-win" : value >= 42 ? "bg-accent" : "bg-loss";
  return (
    <div className="py-1.5">
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="text-muted">{label}</span>
        <span className="font-display text-base font-bold tabular-nums">
          {value}
          {hint && <span className="ml-1 text-[11px] font-normal text-faint">{hint}</span>}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div className={cx("h-full rounded-full", tone)} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

/** Mini gráfico de barras de goles a favor/en contra por partido (últimos N). */
export function GoalsSpark({ items }: { items: { gf: number; ga: number; label: string }[] }) {
  const max = Math.max(3, ...items.map((i) => Math.max(i.gf, i.ga)));
  return (
    <div className="flex h-24 items-end gap-1.5" role="img" aria-label="Goles a favor y en contra por partido">
      {items.map((it, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1" title={`${it.label}: ${it.gf}-${it.ga}`}>
          <div className="flex h-16 w-full items-end justify-center gap-0.5">
            <div className="w-1/2 max-w-2.5 rounded-t-sm bg-win" style={{ height: `${(it.gf / max) * 100}%`, minHeight: it.gf ? 3 : 0 }} />
            <div className="w-1/2 max-w-2.5 rounded-t-sm bg-loss/80" style={{ height: `${(it.ga / max) * 100}%`, minHeight: it.ga ? 3 : 0 }} />
          </div>
          <span className="text-[10px] text-faint tabular-nums">{it.gf}-{it.ga}</span>
        </div>
      ))}
    </div>
  );
}
