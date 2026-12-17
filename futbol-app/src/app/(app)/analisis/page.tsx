import type { Metadata } from "next";
import Link from "next/link";
import { FormPills, ProbBar, RatingRow } from "@/components/charts";
import { FollowButton } from "@/components/client";
import { IconAnalysis, IconChevron } from "@/components/icons";
import { MatchStatus } from "@/components/match-row";
import { TeamCrest } from "@/components/team-crest";
import { Card, CardHeader, Chip, ChipRow, EmptyState, PageHeader, SeasonNote, cx, num, pct, withParams } from "@/components/ui";
import { predictMatch } from "@/lib/analysis";
import { type SP, readParams } from "@/lib/data";
import { shortDate } from "@/lib/dates";
import { getFavorites } from "@/lib/favorites";
import { football, seasonNotice } from "@/lib/football";
import { leagueById } from "@/lib/football/leagues";
import type { StandingRow } from "@/lib/football/types";
import { expectedGoals, leagueBaseline, predict, strengthFromRow } from "@/lib/predict";
import { leagueContext, ratings, sameTeam, teamAggregates, teamInsights } from "@/lib/team-analytics";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Análisis" };

export default async function AnalysisPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await readParams(searchParams);
  const favs = await getFavorites(user.id);

  if (!favs.length) {
    return (
      <>
        <PageHeader title="Análisis" subtitle="El análisis de los equipos que sigues." />
        <EmptyState title="Aún no sigues ningún equipo" icon={<IconAnalysis className="size-8" />}>
          Entra a <Link href="/reportes" className="text-accent">Reportes</Link> o a cualquier partido y toca la estrella para seguir un equipo. Aquí verás su análisis
          y podrás compararlos.
        </EmptyState>
      </>
    );
  }

  const leagueIds = [...new Set(favs.map((f) => f.leagueId))];
  const standings = new Map<number, StandingRow[]>(
    await Promise.all(leagueIds.map(async (id) => [id, await football().standings(id).catch(() => [])] as [number, StandingRow[]])),
  );
  const data = await Promise.all(
    favs.map(async (f) => {
      const rows = standings.get(f.leagueId) ?? [];
      // Favoritos guardados con otra fuente de datos (IDs distintos): se reconectan por nombre.
      const teamId = rows.some((r) => r.team.id === f.teamId) ? f.teamId : (rows.find((r) => sameTeam(r.team.name, f.teamName))?.team.id ?? f.teamId);
      const matches = await football().teamSeasonMatches(teamId, f.leagueId).catch(() => []);
      const agg = teamAggregates(teamId, matches);
      const ctx = leagueContext(rows);
      const row = rows.find((r) => r.team.id === teamId);
      const next = agg.upcoming[0];
      return {
        fav: f,
        teamId,
        agg,
        ctx,
        rows,
        row,
        rt: ratings(agg, ctx),
        ins: teamInsights(f.teamName, agg, ctx, { row, rows }),
        next,
        nextPred: next ? (await predictMatch(next).catch(() => null))?.prediction ?? null : null,
      };
    }),
  );

  const notice = (await Promise.all(leagueIds.map(seasonNotice))).find(Boolean) ?? null;
  const ids = data.map((d) => d.fav.teamId);
  const aId = ids.includes(Number(sp.a)) ? Number(sp.a) : ids[0];
  const bId = ids.includes(Number(sp.b)) && Number(sp.b) !== aId ? Number(sp.b) : ids.find((x) => x !== aId);
  const A = data.find((d) => d.fav.teamId === aId)!;
  const B = bId ? data.find((d) => d.fav.teamId === bId) : undefined;

  return (
    <>
      <PageHeader title="Análisis" subtitle={`${favs.length} ${favs.length === 1 ? "equipo seguido" : "equipos seguidos"}`} />
      <SeasonNote text={notice} />

      <div className="grid gap-4 lg:grid-cols-2">
        {data.map((d) => {
          const top = [...d.ins.strengths.slice(0, 1), ...d.ins.weaknesses.slice(0, 1), ...d.ins.trends.slice(0, 1)];
          return (
            <Card key={d.fav.id} as="article">
              <div className="flex items-center gap-3 border-b border-line/60 p-4">
                <TeamCrest name={d.fav.teamName} logo={d.fav.teamLogo} size={44} />
                <Link href={`/reportes/${d.teamId}?liga=${d.fav.leagueId}`} className="min-w-0 flex-1">
                  <p className="truncate font-display text-xl leading-tight font-bold uppercase">{d.fav.teamName}</p>
                  <p className="truncate text-xs text-muted">
                    {leagueById(d.fav.leagueId)?.name}
                    {d.row ? ` · ${d.row.rank}º · ${d.row.points} pts` : ""}
                  </p>
                </Link>
                <FollowButton team={{ id: d.fav.teamId, name: d.fav.teamName, logo: d.fav.teamLogo }} leagueId={d.fav.leagueId} initial compact />
              </div>
              <div className="grid gap-4 p-4 sm:grid-cols-2">
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs text-muted">Forma</span>
                    <FormPills results={[...d.agg.form].reverse()} size="sm" />
                  </div>
                  <RatingRow label="Ataque" value={d.rt.attack} />
                  <RatingRow label="Defensa" value={d.rt.defence} />
                  <RatingRow label="Forma" value={d.rt.form} />
                </div>
                <div className="space-y-2 text-sm">
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    {[
                      ["GF/p", num(d.agg.gfAvg, 1)],
                      ["GC/p", num(d.agg.gaAvg, 1)],
                      ["+2.5", pct(d.agg.over25Pct)],
                    ].map(([l, v]) => (
                      <div key={l} className="rounded-lg bg-surface-2 py-1.5">
                        <p className="font-display text-lg font-bold">{v}</p>
                        <p className="text-[10px] text-faint uppercase">{l}</p>
                      </div>
                    ))}
                  </div>
                  <ul className="space-y-1 text-[13px] text-muted">
                    {top.map((t) => (
                      <li key={t}>• {t}</li>
                    ))}
                  </ul>
                </div>
              </div>
              {d.next && (
                <Link href={`/partido/${d.next.id}?tab=prediccion`} className="flex items-center gap-3 border-t border-line/60 px-4 py-3 text-sm hover:bg-surface-2">
                  <span className="text-[11px] font-semibold text-faint uppercase">Próximo</span>
                  <span className="min-w-0 flex-1 truncate">
                    {d.next.home.name} vs {d.next.away.name}
                    {d.nextPred && (
                      <span className="text-muted">
                        {" "}· {pct(d.next.home.id === d.teamId ? d.nextPred.home : d.nextPred.away)} de ganar
                      </span>
                    )}
                  </span>
                  {d.next.status.phase === "live" ? <MatchStatus match={d.next} /> : <span className="text-xs text-muted">{shortDate(d.next.date)}</span>}
                  <IconChevron className="size-4 text-faint" />
                </Link>
              )}
            </Card>
          );
        })}
      </div>

      {data.length >= 2 && B && <Compare data={data} A={A} B={B} />}
    </>
  );
}

type Item = {
  fav: { teamId: number; teamName: string; teamLogo: string | null; leagueId: number };
  agg: ReturnType<typeof teamAggregates>;
  rows: StandingRow[];
  row?: StandingRow;
  rt: ReturnType<typeof ratings>;
};

function Compare({ data, A, B }: { data: Item[]; A: Item; B: Item }) {
  const sameLeague = A.fav.leagueId === B.fav.leagueId;
  const baseA = leagueBaseline(A.rows);
  const baseB = leagueBaseline(B.rows);
  const sA = strengthFromRow(A.row, baseA);
  const sB = strengthFromRow(B.row, baseB);
  const base = sameLeague ? baseA : { homeGoals: (baseA.homeGoals + baseB.homeGoals) / 2, awayGoals: (baseA.awayGoals + baseB.awayGoals) / 2 };
  const pAhome = predict(expectedGoals(sA, sB, base));
  const pBhome = predict(expectedGoals(sB, sA, base));
  const pNeutral = predict(expectedGoals(sA, sB, base, true));

  const rowsCmp: [string, string, string, number][] = [
    ["Puntos por partido", num(A.agg.ppg, 2), num(B.agg.ppg, 2), A.agg.ppg - B.agg.ppg],
    ["Goles a favor / partido", num(A.agg.gfAvg, 2), num(B.agg.gfAvg, 2), A.agg.gfAvg - B.agg.gfAvg],
    ["Goles en contra / partido", num(A.agg.gaAvg, 2), num(B.agg.gaAvg, 2), B.agg.gaAvg - A.agg.gaAvg],
    ["Valla invicta", pct(A.agg.cleanSheetPct), pct(B.agg.cleanSheetPct), A.agg.cleanSheetPct - B.agg.cleanSheetPct],
    ["Más de 2.5 goles", pct(A.agg.over25Pct), pct(B.agg.over25Pct), 0],
    ["Ambos marcan", pct(A.agg.bttsPct), pct(B.agg.bttsPct), 0],
    ["Índice de ataque", String(A.rt.attack), String(B.rt.attack), A.rt.attack - B.rt.attack],
    ["Índice de defensa", String(A.rt.defence), String(B.rt.defence), A.rt.defence - B.rt.defence],
    ["Forma reciente", String(A.rt.form), String(B.rt.form), A.rt.form - B.rt.form],
  ];

  return (
    <section className="mt-8">
      <h2 className="mb-3 font-display text-2xl font-bold uppercase">Comparador</h2>
      <div className="mb-3 space-y-2">
        <ChipRow>
          <span className="self-center pr-1 text-xs text-muted">A</span>
          {data.map((d) => (
            <Chip key={d.fav.teamId} href={withParams("/analisis", {}, { a: String(d.fav.teamId), b: String(d.fav.teamId === B.fav.teamId ? A.fav.teamId : B.fav.teamId) })} active={d.fav.teamId === A.fav.teamId}>
              {d.fav.teamName}
            </Chip>
          ))}
        </ChipRow>
        <ChipRow>
          <span className="self-center pr-1 text-xs text-muted">B</span>
          {data.filter((d) => d.fav.teamId !== A.fav.teamId).map((d) => (
            <Chip key={d.fav.teamId} href={withParams("/analisis", {}, { a: String(A.fav.teamId), b: String(d.fav.teamId) })} active={d.fav.teamId === B.fav.teamId}>
              {d.fav.teamName}
            </Chip>
          ))}
        </ChipRow>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-line/60 p-4 text-center">
            <div className="flex flex-col items-center gap-1.5"><TeamCrest name={A.fav.teamName} logo={A.fav.teamLogo} size={40} /><span className="text-sm font-semibold text-home">{A.fav.teamName}</span></div>
            <span className="font-display text-xl font-bold text-faint">VS</span>
            <div className="flex flex-col items-center gap-1.5"><TeamCrest name={B.fav.teamName} logo={B.fav.teamLogo} size={40} /><span className="text-sm font-semibold text-away">{B.fav.teamName}</span></div>
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-line/40">
              {rowsCmp.map(([label, a, b, diff]) => (
                <tr key={label}>
                  <td className={cx("w-20 px-4 py-2.5 text-center font-semibold tabular-nums", diff > 0 && "text-home")}>{a}</td>
                  <td className="px-2 text-center text-xs text-muted">{label}</td>
                  <td className={cx("w-20 px-4 py-2.5 text-center font-semibold tabular-nums", diff < 0 && "text-away")}>{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card>
          <CardHeader title="Si se enfrentaran" hint={sameLeague ? "Según su rendimiento en la misma liga" : "Ligas distintas: comparación aproximada (cada fuerza es relativa a su liga)"} />
          <div className="space-y-5 p-4">
            {[
              { t: `${A.fav.teamName} de local`, p: pAhome, h: A.fav.teamName, a: B.fav.teamName, flip: false },
              { t: `${B.fav.teamName} de local`, p: pBhome, h: B.fav.teamName, a: A.fav.teamName, flip: true },
              { t: "Cancha neutral", p: pNeutral, h: A.fav.teamName, a: B.fav.teamName, flip: false },
            ].map((x) => (
              <div key={x.t}>
                <p className="mb-2 text-xs font-medium text-muted">{x.t}</p>
                <ProbBar home={x.p.home} draw={x.p.draw} away={x.p.away} homeName={x.h} awayName={x.a} />
                <p className="mt-1 text-[11px] text-faint">
                  Marcador más probable {x.p.topScores[0].home}-{x.p.topScores[0].away} · +2.5 {pct(x.p.over["2.5"])} · Ambos marcan {pct(x.p.btts)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </section>
  );
}
