import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormPills, GoalsSpark, RatingRow } from "@/components/charts";
import { FollowButton } from "@/components/client";
import { IconBack } from "@/components/icons";
import { MatchRow } from "@/components/match-row";
import { TeamCrest } from "@/components/team-crest";
import { Card, CardHeader, EmptyState, Meter, Metric, SeasonNote, num, pct } from "@/components/ui";
import { predictFromStandings } from "@/lib/analysis";
import { type SP, readParams } from "@/lib/data";
import { getFavorites } from "@/lib/favorites";
import { football, seasonNotice } from "@/lib/football";
import { leagueById } from "@/lib/football/leagues";
import type { Split } from "@/lib/football/types";
import { leagueContext, ratings, resultFor, teamAggregates, teamInsights } from "@/lib/team-analytics";
import { requireUser } from "@/lib/session";

type Params = Promise<{ teamId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const t = await football().team(Number((await params).teamId)).catch(() => null);
  return { title: t ? `Reporte de ${t.name}` : "Reporte" };
}

export default async function TeamReportPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  const teamId = Number((await params).teamId);
  if (!Number.isInteger(teamId) || teamId <= 0) notFound();
  const sp = await readParams(searchParams);
  const user = await requireUser();

  const team = await football().team(teamId);
  if (!team) notFound();
  const leagueId = Number(sp.liga) || (await football().teamLeague(teamId).catch(() => null));
  const league = leagueId ? leagueById(leagueId) : undefined;
  if (!leagueId || !league) {
    return <EmptyState title={`No seguimos la liga de ${team.name}`}>Por ahora los reportes cubren las ligas principales de Europa y América.</EmptyState>;
  }

  const [matches, rows, favs] = await Promise.all([
    football().teamSeasonMatches(teamId, leagueId),
    football().standings(leagueId).catch(() => []),
    getFavorites(user.id).catch(() => []),
  ]);
  const notice = await seasonNotice(leagueId);
  const agg = teamAggregates(teamId, matches);
  const ctx = leagueContext(rows);
  const rt = ratings(agg, ctx);
  const ins = teamInsights(team.name, agg, ctx);
  const row = rows.find((r) => r.team.id === teamId);
  const next = agg.upcoming[0];
  const nextPred = next && next.league.id === leagueId ? predictFromStandings(next, rows).prediction : null;
  const last10 = agg.recent.slice(0, 10).reverse();

  return (
    <>
      <Link href={`/reportes?liga=${leagueId}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <IconBack className="size-4" /> Reportes
      </Link>

      <SeasonNote text={notice} />
      <Card className="pitch-bg mb-4 p-4">
        <div className="flex items-center gap-4">
          <TeamCrest name={team.name} logo={team.logo} size={64} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-3xl leading-none font-bold uppercase">{team.name}</h1>
            <p className="mt-1 text-sm text-muted">
              {league.name}
              {row ? ` · ${row.rank}º con ${row.points} pts` : ""}
            </p>
            <div className="mt-2"><FormPills results={[...agg.form].reverse()} /></div>
          </div>
          <FollowButton team={team} leagueId={leagueId} initial={favs.some((f) => f.teamId === teamId)} />
        </div>
      </Card>

      {agg.played === 0 ? (
        <EmptyState title="Sin partidos jugados esta temporada">Cuando el equipo juegue, aquí verás su reporte.</EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className="min-w-0 space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Metric label="Partidos" value={agg.played} sub={`${agg.win}G · ${agg.draw}E · ${agg.lose}P`} />
              <Metric label="Pts/partido" value={num(agg.ppg, 2)} tone="accent" />
              <Metric label="Goles a favor" value={num(agg.gfAvg, 2)} sub={`${agg.gf} en total`} tone="win" />
              <Metric label="Goles en contra" value={num(agg.gaAvg, 2)} sub={`${agg.ga} en total`} tone="loss" />
            </div>

            <Card>
              <CardHeader title="Últimos partidos" hint="Goles a favor (verde) y en contra (rojo)" />
              <div className="p-4"><GoalsSpark items={last10.map((m) => {
                const home = m.home.id === teamId;
                return { gf: (home ? m.goals.home : m.goals.away) ?? 0, ga: (home ? m.goals.away : m.goals.home) ?? 0, label: home ? `vs ${m.away.name}` : `en ${m.home.name}` };
              })} /></div>
            </Card>

            <Card>
              <CardHeader title="Tendencias para apuestas" hint={`Sobre ${agg.played} partidos de la temporada`} />
              <div className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-2">
                {[
                  ["Más de 1.5 goles", agg.over15Pct],
                  ["Más de 2.5 goles", agg.over25Pct],
                  ["Más de 3.5 goles", agg.over35Pct],
                  ["Ambos marcan", agg.bttsPct],
                  ["Valla invicta", agg.cleanSheetPct],
                  ["Sin marcar", agg.failedToScorePct],
                ].map(([label, v]) => (
                  <div key={label as string}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="text-muted">{label}</span>
                      <span className="font-semibold tabular-nums">{pct(v as number)}</span>
                    </div>
                    <Meter value={v as number} label={label as string} />
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <CardHeader title="Local vs. visitante" />
              <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-[11px] text-faint uppercase">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium" />
                    <th className="px-1.5 py-2 font-medium">PJ</th>
                    <th className="px-1.5 py-2 font-medium">G-E-P</th>
                    <th className="px-1.5 py-2 font-medium">GF/p</th>
                    <th className="px-1.5 py-2 font-medium">GC/p</th>
                    <th className="px-3 py-2 text-right font-medium">Pts/p</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/40">
                  {([["Local", agg.home], ["Visitante", agg.away]] as [string, Split][]).map(([l, s]) => (
                    <tr key={l}>
                      <td className="px-3 py-2.5 font-medium">{l}</td>
                      <td className="px-1.5 text-center">{s.played}</td>
                      <td className="px-1.5 text-center text-muted">{s.win}-{s.draw}-{s.lose}</td>
                      <td className="px-1.5 text-center">{s.played ? num(s.gf / s.played, 2) : "–"}</td>
                      <td className="px-1.5 text-center">{s.played ? num(s.ga / s.played, 2) : "–"}</td>
                      <td className="px-3 text-right font-semibold">{s.played ? num((s.win * 3 + s.draw) / s.played, 2) : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </Card>

            <Card className="overflow-hidden">
              <CardHeader title="Resultados recientes" />
              <div className="divide-y divide-line/50">
                {agg.recent.slice(0, 8).map((m) => {
                  const r = resultFor(m, teamId);
                  return <MatchRow key={m.id} match={m} extra={r && <FormPills results={[r]} size="sm" />} />;
                })}
              </div>
            </Card>
          </div>

          <div className="min-w-0 space-y-4">
            <Card>
              <CardHeader title="Índices" hint="50 = promedio de la liga" />
              <div className="px-4 py-2">
                <RatingRow label="Ataque" value={rt.attack} />
                <RatingRow label="Defensa" value={rt.defence} />
                <RatingRow label="Forma (últimos 5)" value={rt.form} />
                <RatingRow label="Rendimiento local" value={rt.home} hint="% de puntos" />
                <RatingRow label="Rendimiento visitante" value={rt.away} hint="% de puntos" />
              </div>
            </Card>

            <Card>
              <CardHeader title="Lectura del equipo" />
              <div className="space-y-4 p-4 text-sm">
                {ins.strengths.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold text-win uppercase">Fortalezas</p>
                    <ul className="space-y-1.5">{ins.strengths.map((s) => <li key={s} className="flex gap-2"><span className="text-win">+</span>{s}</li>)}</ul>
                  </div>
                )}
                {ins.weaknesses.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold text-loss uppercase">Debilidades</p>
                    <ul className="space-y-1.5">{ins.weaknesses.map((s) => <li key={s} className="flex gap-2"><span className="text-loss">−</span>{s}</li>)}</ul>
                  </div>
                )}
                {ins.trends.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold text-home uppercase">Tendencias</p>
                    <ul className="space-y-1.5">{ins.trends.map((s) => <li key={s} className="flex gap-2"><span className="text-home">›</span>{s}</li>)}</ul>
                  </div>
                )}
              </div>
            </Card>

            {next && (
              <Card className="overflow-hidden">
                <CardHeader title="Próximo partido" />
                <MatchRow match={next} />
                {nextPred && (
                  <p className="border-t border-line/50 px-4 py-3 text-xs text-muted">
                    Modelo: {next.home.name} {pct(nextPred.home)} · Empate {pct(nextPred.draw)} · {next.away.name} {pct(nextPred.away)}
                  </p>
                )}
              </Card>
            )}
          </div>
        </div>
      )}
    </>
  );
}
