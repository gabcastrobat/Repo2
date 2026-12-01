import Link from "next/link";
import type { ReactNode } from "react";
import { isPlanError, planMessage } from "@/lib/football/provider";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export const pct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;
export const num = (x: number, digits = 1) => x.toFixed(digits).replace(".", ",");

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] leading-none font-bold tracking-tight uppercase lg:text-[34px]">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

export function Card({ children, className, as: As = "section" }: { children: ReactNode; className?: string; as?: "section" | "div" | "article" }) {
  return <As className={cx("min-w-0 rounded-2xl border border-line/70 bg-surface", className)}>{children}</As>;
}

export function CardHeader({ title, right, hint }: { title: ReactNode; right?: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/60 px-4 py-3">
      <div className="min-w-0">
        <h2 className="truncate text-[13px] font-semibold tracking-wide text-text uppercase">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
      {right}
    </div>
  );
}

export function Chip({ href, active, children, scroll = false }: { href: string; active?: boolean; children: ReactNode; scroll?: boolean }) {
  return (
    <Link
      href={href}
      scroll={scroll}
      aria-current={active ? "page" : undefined}
      className={cx(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors",
        active ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-muted hover:border-faint hover:text-text",
      )}
    >
      {children}
    </Link>
  );
}

export function ChipRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0", className)}>{children}</div>;
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "accent" | "live" | "win" | "loss" | "warn"; className?: string }) {
  const tones = {
    neutral: "bg-surface-3 text-muted",
    accent: "bg-accent/15 text-accent",
    live: "bg-live/15 text-live",
    win: "bg-win/15 text-win",
    loss: "bg-loss/15 text-loss",
    warn: "bg-away/15 text-away",
  };
  return <span className={cx("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase", tones[tone], className)}>{children}</span>;
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line px-6 py-12 text-center">
      {icon && <div className="mb-3 text-faint">{icon}</div>}
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1.5 max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (isPlanError(error)) {
    return (
      <div role="alert" className="rounded-2xl border border-away/40 bg-away/10 px-4 py-3 text-sm">
        <p className="font-medium text-away">Tu plan de datos no incluye esto</p>
        <p className="mt-1 text-muted">{planMessage(error)}</p>
      </div>
    );
  }
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div role="alert" className="rounded-2xl border border-loss/40 bg-loss/10 px-4 py-3 text-sm">
      <p className="font-medium text-loss">No pudimos cargar los datos</p>
      <p className="mt-1 text-muted">{msg}</p>
    </div>
  );
}

export function SeasonNote({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className="mb-4 rounded-xl border border-home/30 bg-home/10 px-3 py-2 text-xs text-home">{text}</p>;
}

export function Metric({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "accent" | "win" | "loss" }) {
  const color = tone === "accent" ? "text-accent" : tone === "win" ? "text-win" : tone === "loss" ? "text-loss" : "text-text";
  return (
    <div className="rounded-xl bg-surface-2 px-3 py-2.5">
      <p className="text-[11px] font-medium tracking-wide text-muted uppercase">{label}</p>
      <p className={cx("font-display text-2xl leading-tight font-bold", color)}>{value}</p>
      {sub && <p className="text-[11px] text-faint">{sub}</p>}
    </div>
  );
}

export function Meter({ value, tone = "accent", label }: { value: number; tone?: "accent" | "home" | "away" | "win" | "loss"; label?: string }) {
  const bg = { accent: "bg-accent", home: "bg-home", away: "bg-away", win: "bg-win", loss: "bg-loss" }[tone];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-label={label}>
      <div className={cx("h-full rounded-full", bg)} style={{ width: `${Math.max(2, Math.min(100, value * 100))}%` }} />
    </div>
  );
}

/** Construye un href conservando parámetros de búsqueda. */
export function withParams(path: string, current: Record<string, string | undefined>, patch: Record<string, string | undefined | null>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...current, ...patch })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}
