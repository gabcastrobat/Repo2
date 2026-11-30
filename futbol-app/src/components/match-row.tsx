import Link from "next/link";
import { timeLabel } from "@/lib/dates";
import type { Match } from "@/lib/football/types";
import { TeamCrest } from "./team-crest";
import { Card, cx } from "./ui";

export function MatchStatus({ match, large }: { match: Match; large?: boolean }) {
  const { status } = match;
  if (status.phase === "live") {
    return (
      <span className={cx("inline-flex items-center gap-1.5 font-semibold text-live", large ? "text-sm" : "text-xs")}>
        <span className="live-dot" />
        {status.short === "HT" ? "Desc." : `${status.elapsed ?? ""}'`}
      </span>
    );
  }
  if (status.phase === "finished") return <span className={cx("font-medium text-faint", large ? "text-sm" : "text-xs")}>Final</span>;
  if (status.phase === "other") return <span className="text-xs font-medium text-away">{status.short}</span>;
  return <span className={cx("font-medium text-muted tabular-nums", large ? "text-sm" : "text-xs")}>{timeLabel(match.date)}</span>;
}

function TeamLine({ name, logo, goals, bold, dim }: { name: string; logo?: string | null; goals: number | null; bold: boolean; dim: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <TeamCrest name={name} logo={logo} size={22} />
      <span className={cx("min-w-0 flex-1 truncate text-[15px]", bold ? "font-semibold" : "", dim ? "text-muted" : "")}>{name}</span>
      <span className={cx("w-6 text-right font-display text-lg leading-none font-bold tabular-nums", dim ? "text-muted" : "")}>{goals ?? ""}</span>
    </div>
  );
}

export function MatchRow({ match, extra }: { match: Match; extra?: React.ReactNode }) {
  const { goals } = match;
  const done = match.status.phase === "finished";
  const hw = goals.home !== null && goals.away !== null && goals.home > goals.away;
  const aw = goals.home !== null && goals.away !== null && goals.away > goals.home;
  return (
    <Link href={`/partido/${match.id}`} className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2 active:bg-surface-2">
      <div className="w-12 shrink-0 text-center">
        <MatchStatus match={match} />
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <TeamLine name={match.home.name} logo={match.home.logo} goals={goals.home} bold={hw} dim={done && aw} />
        <TeamLine name={match.away.name} logo={match.away.logo} goals={goals.away} bold={aw} dim={done && hw} />
      </div>
      {extra && <div className="shrink-0">{extra}</div>}
    </Link>
  );
}

/** Agrupa partidos por liga, conservando el orden de las ligas configuradas. */
export function groupByLeague(matches: Match[], order: number[]) {
  const map = new Map<number, Match[]>();
  for (const m of matches) {
    if (!map.has(m.league.id)) map.set(m.league.id, []);
    map.get(m.league.id)!.push(m);
  }
  return [...map.entries()].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
}

export function LeagueBlock({ name, country, logo, matches, live, extra }: { name: string; country: string; logo?: string | null; matches: Match[]; live?: boolean; extra?: (m: Match) => React.ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 border-b border-line/60 bg-surface-2/50 px-4 py-2.5">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" className="size-4 object-contain" />
        ) : null}
        <span className="text-[13px] font-semibold">{name}</span>
        <span className="text-xs text-faint">· {country}</span>
        {live && <span className="ml-auto text-[11px] font-semibold text-live uppercase">{matches.length} en vivo</span>}
      </div>
      <div className="divide-y divide-line/50">
        {matches.map((m) => (
          <MatchRow key={m.id} match={m} extra={extra?.(m)} />
        ))}
      </div>
    </Card>
  );
}
