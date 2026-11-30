import type { Metadata } from "next";
import { IconCalendar } from "@/components/icons";
import { LeagueBlock, groupByLeague } from "@/components/match-row";
import { Chip, ChipRow, EmptyState, ErrorNote, PageHeader, withParams } from "@/components/ui";
import { dayLabel } from "@/lib/dates";
import { LEAGUE_ORDER, type SP, dateOptions, dateParam, filterRegion, readParams, regionParam } from "@/lib/data";
import { football } from "@/lib/football";
import { leagueById } from "@/lib/football/leagues";
import type { Match } from "@/lib/football/types";

export const metadata: Metadata = { title: "Partidos" };

export default async function MatchesPage({ searchParams }: { searchParams: SP }) {
  const params = await readParams(searchParams);
  const region = regionParam(params.region);
  const date = dateParam(params.fecha);
  const cur = { region, fecha: params.fecha };

  let matches: Match[] = [];
  let error: unknown = null;
  try {
    matches = filterRegion(await football().matchesByDate(date), region);
  } catch (e) {
    error = e;
  }
  const groups = groupByLeague(matches, LEAGUE_ORDER);
  const live = matches.filter((m) => m.status.phase === "live").length;

  return (
    <>
      <PageHeader title="Partidos" subtitle={`${dayLabel(date)} · ${matches.length} partidos${live ? ` · ${live} en vivo` : ""}`} />
      <ChipRow className="mb-2">
        {dateOptions(1, 4).map((d) => (
          <Chip key={d} href={withParams("/partidos", cur, { fecha: d })} active={d === date}>
            {dayLabel(d)}
          </Chip>
        ))}
      </ChipRow>
      <ChipRow className="mb-4">
        <Chip href={withParams("/partidos", cur, { region: undefined })} active={!region}>Todas las ligas</Chip>
        <Chip href={withParams("/partidos", cur, { region: "europa" })} active={region === "europa"}>Europa</Chip>
        <Chip href={withParams("/partidos", cur, { region: "america" })} active={region === "america"}>América</Chip>
      </ChipRow>

      {error ? <ErrorNote error={error} /> : null}
      {!error && !matches.length && (
        <EmptyState title="Sin partidos para esta fecha" icon={<IconCalendar className="size-8" />}>
          Prueba otro día o cambia el filtro de región.
        </EmptyState>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {groups.map(([leagueId, list]) => {
          const l = leagueById(leagueId);
          return <LeagueBlock key={leagueId} name={l?.name ?? list[0].league.name} country={l?.country ?? list[0].league.country} logo={list[0].league.logo} matches={list} />;
        })}
      </div>
    </>
  );
}
