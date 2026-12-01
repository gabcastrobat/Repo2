import type { Metadata } from "next";
import Link from "next/link";
import { FormPills } from "@/components/charts";
import { TeamCrest } from "@/components/team-crest";
import { Card, CardHeader, Chip, ChipRow, EmptyState, ErrorNote, Metric, PageHeader, SeasonNote, cx, num, pct } from "@/components/ui";
import { type SP, readParams } from "@/lib/data";
import { availableLeagues, football, seasonNotice } from "@/lib/football";
import type { StandingRow } from "@/lib/football/types";
import { leagueContext } from "@/lib/team-analytics";

export const metadata: Metadata = { title: "Estadísticas" };

function leader(rows: StandingRow[], score: (r: StandingRow) => number, fmt: (r: StandingRow) => string, minPlayed = 1) {
  const r = rows.filter((x) => x.all.played >= minPlayed).sort((a, b) => score(b) - score(a))[0];
  return r ? { r, text: fmt(r) } : null;
}

export default async function StatsPage({ searchParams }: { searchParams: SP }) {
  const params = await readParams(searchParams);
  const leagues = availableLeagues();
  const league = leagues.find((l) => String(l.id) === params.liga) ?? leagues[0];

  let rows: StandingRow[] = [];
  let error: unknown = null;
  try {
    rows = await football().standings(league.id);
  } catch (e) {
    error = e;
  }
  const notice = await seasonNotice(league.id);
  const ctx = leagueContext(rows);
  const groups = [...new Set(rows.map((r) => r.group ?? ""))];
  const pp = (r: StandingRow, s: "home" | "away") => (r[s].played ? (r[s].win * 3 + r[s].draw) / r[s].played : 0);

  const leaders = rows.length
    ? [
        leader(rows, (r) => r.all.gf / r.all.played, (r) => `${num(r.all.gf / r.all.played, 2)} goles/partido`),
        leader(rows, (r) => -r.all.ga / r.all.played, (r) => `${num(r.all.ga / r.all.played, 2)} recibidos/partido`),
        leader(rows, (r) => pp(r, "home"), (r) => `${num(pp(r, "home"), 2)} pts/partido en casa`),
        leader(rows, (r) => pp(r, "away"), (r) => `${num(pp(r, "away"), 2)} pts/partido fuera`),
        leader(rows, (r) => (r.all.gf + r.all.ga) / r.all.played, (r) => `${num((r.all.gf + r.all.ga) / r.all.played, 2)} goles por partido`),
        leader(rows, (r) => (r.form ?? "").split("").filter((c) => c === "W").length * 3 + (r.form ?? "").split("").filter((c) => c === "D").length, (r) => `Forma ${r.form ?? ""}`),
      ]
    : [];
  const leaderTitles = ["Mejor ataque", "Mejor defensa", "Mejor local", "Mejor visitante", "Partidos con más goles", "Mejor momento"];

  return (
    <>
      <PageHeader title="Estadísticas" subtitle={`${league.name} · ${league.country}`} />
      <ChipRow className="mb-4">
        {leagues.map((l) => (
          <Chip key={l.id} href={`/estadisticas?liga=${l.id}`} active={l.id === league.id}>{l.short}</Chip>
        ))}
      </ChipRow>

      <SeasonNote text={notice} />
      {error ? <ErrorNote error={error} /> : null}
      {!error && !rows.length && <EmptyState title="Sin tabla disponible">Esta competición aún no tiene clasificación para la temporada actual.</EmptyState>}

      {rows.length > 0 && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
            <Metric label="Goles por partido" value={num(ctx.avgGoalsPerMatch, 2)} />
            <Metric label="Gana el local" value={pct(ctx.homeWinPct)} tone="accent" />
            <Metric label="Empates" value={pct(ctx.drawPct)} />
            <Metric label="Gana el visitante" value={pct(ctx.awayWinPct)} />
          </div>

          <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-3">
            {leaders.map((l, i) =>
              l ? (
                <Link key={i} href={`/reportes/${l.r.team.id}?liga=${league.id}`} className="flex items-center gap-3 rounded-2xl border border-line/70 bg-surface p-3 hover:bg-surface-2">
                  <TeamCrest name={l.r.team.name} logo={l.r.team.logo} size={34} />
                  <span className="min-w-0">
                    <span className="block text-[11px] font-medium text-muted uppercase">{leaderTitles[i]}</span>
                    <span className="block truncate text-sm font-semibold">{l.r.team.name}</span>
                    <span className="block truncate text-xs text-faint">{l.text}</span>
                  </span>
                </Link>
              ) : null,
            )}
          </div>

          {groups.map((g) => (
            <Card key={g || "all"} className="mb-4 overflow-hidden">
              <CardHeader title={g && groups.length > 1 ? g : "Clasificación"} hint="Toca un equipo para ver su reporte" />
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-[11px] text-faint uppercase">
                    <tr>
                      <th className="w-8 py-2 pl-3 text-left font-medium">#</th>
                      <th className="py-2 text-left font-medium">Equipo</th>
                      <th className="px-1.5 py-2 font-medium">PJ</th>
                      <th className="hidden px-1.5 py-2 font-medium sm:table-cell">G</th>
                      <th className="hidden px-1.5 py-2 font-medium sm:table-cell">E</th>
                      <th className="hidden px-1.5 py-2 font-medium sm:table-cell">P</th>
                      <th className="hidden px-1.5 py-2 font-medium md:table-cell">Goles</th>
                      <th className="px-1.5 py-2 font-medium">DG</th>
                      <th className="px-1.5 py-2 font-medium">Pts</th>
                      <th className="hidden py-2 pr-3 pl-2 text-left font-medium lg:table-cell">Forma</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/40">
                    {rows
                      .filter((r) => (r.group ?? "") === g)
                      .map((r) => (
                        <tr key={r.team.id} className="hover:bg-surface-2">
                          <td className="py-2.5 pl-3">
                            <span className={cx("inline-flex size-6 items-center justify-center rounded-md text-xs font-bold", r.description ? (/desc|releg/i.test(r.description) ? "bg-loss/15 text-loss" : "bg-accent/15 text-accent") : "text-muted")}>
                              {r.rank}
                            </span>
                          </td>
                          <td className="max-w-[150px] py-2.5 sm:max-w-none">
                            <Link href={`/reportes/${r.team.id}?liga=${league.id}`} className="flex items-center gap-2">
                              <TeamCrest name={r.team.name} logo={r.team.logo} size={20} />
                              <span className="truncate font-medium">{r.team.name}</span>
                            </Link>
                          </td>
                          <td className="px-1.5 text-center text-muted">{r.all.played}</td>
                          <td className="hidden px-1.5 text-center text-muted sm:table-cell">{r.all.win}</td>
                          <td className="hidden px-1.5 text-center text-muted sm:table-cell">{r.all.draw}</td>
                          <td className="hidden px-1.5 text-center text-muted sm:table-cell">{r.all.lose}</td>
                          <td className="hidden px-1.5 text-center text-muted md:table-cell">{r.all.gf}:{r.all.ga}</td>
                          <td className="px-1.5 text-center text-muted">{r.goalsDiff > 0 ? `+${r.goalsDiff}` : r.goalsDiff}</td>
                          <td className="px-1.5 text-center font-display text-base font-bold">{r.points}</td>
                          <td className="hidden py-2 pr-3 pl-2 lg:table-cell"><FormPills results={(r.form ?? "").split("")} size="sm" /></td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </>
      )}
    </>
  );
}
