import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/client";
import { IconLive } from "@/components/icons";
import { LeagueBlock, groupByLeague } from "@/components/match-row";
import { Chip, ChipRow, EmptyState, ErrorNote, PageHeader, cx, pct } from "@/components/ui";
import { LEAGUE_ORDER, type SP, detailsFor, filterRegion, predictionsFor, readParams, regionParam } from "@/lib/data";
import { football } from "@/lib/football";
import { leagueById } from "@/lib/football/leagues";
import type { Match } from "@/lib/football/types";

export const metadata: Metadata = { title: "En vivo" };

// mismo valor por defecto que la caché de ESPN: refrescar más seguido que la caché no trae nada nuevo
const REFRESH = Number(process.env.LIVE_CACHE_SECONDS ?? 60);

export default async function LivePage({ searchParams }: { searchParams: SP }) {
  const params = await readParams(searchParams);
  const region = regionParam(params.region);

  let matches: Match[] = [];
  let error: unknown = null;
  try {
    matches = filterRegion(await football().liveMatches(), region);
  } catch (e) {
    error = e;
  }
  // con las estadísticas de cada partido (tiros a puerta, rojas) la probabilidad en vivo es más fiel
  const details = await detailsFor(matches);
  const { predictions } = await predictionsFor(matches, [], { details });
  const groups = groupByLeague(matches, LEAGUE_ORDER);

  return (
    <>
      <PageHeader
        title="En vivo"
        subtitle={`${matches.length} ${matches.length === 1 ? "partido" : "partidos"} jugándose ahora`}
        right={<AutoRefresh seconds={Math.max(30, REFRESH)} />}
      />
      <ChipRow className="mb-4">
        <Chip href="/en-vivo" active={!region}>Todos</Chip>
        <Chip href="/en-vivo?region=europa" active={region === "europa"}>Europa</Chip>
        <Chip href="/en-vivo?region=america" active={region === "america"}>América</Chip>
      </ChipRow>

      {error ? <ErrorNote error={error} /> : null}

      {!error && !matches.length && (
        <EmptyState title="No hay partidos en vivo ahora" icon={<IconLive className="size-8" />}>
          Revisa la <Link href="/partidos" className="text-accent">programación de hoy</Link> o las{" "}
          <Link href="/predicciones" className="text-accent">predicciones</Link> de los próximos partidos.
        </EmptyState>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {groups.map(([leagueId, list]) => {
          const l = leagueById(leagueId);
          return (
            <LeagueBlock
              key={leagueId}
              name={l?.name ?? list[0].league.name}
              country={l?.country ?? list[0].league.country}
              logo={list[0].league.logo}
              matches={list}
              live
              extra={(m) => {
                const p = predictions.get(m.id)?.prediction;
                if (!p) return null;
                const best = [
                  { k: "1", v: p.home, c: "text-home" },
                  { k: "X", v: p.draw, c: "text-muted" },
                  { k: "2", v: p.away, c: "text-away" },
                ].sort((a, b) => b.v - a.v)[0];
                return (
                  <span className="flex w-12 flex-col items-end" title="Probabilidad del modelo con el marcador actual">
                    <span className="text-[10px] text-faint uppercase">Prob.</span>
                    <span className={cx("font-display text-base font-bold", best.c)}>
                      {best.k} {pct(best.v)}
                    </span>
                  </span>
                );
              }}
            />
          );
        })}
      </div>
    </>
  );
}
