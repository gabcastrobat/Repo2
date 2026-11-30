import type { Metadata } from "next";
import Link from "next/link";
import { IconChevron, IconSearch } from "@/components/icons";
import { TeamCrest } from "@/components/team-crest";
import { Card, Chip, ChipRow, EmptyState, ErrorNote, PageHeader } from "@/components/ui";
import { type SP, readParams } from "@/lib/data";
import { availableLeagues, football } from "@/lib/football";
import type { TeamSearchResult } from "@/lib/football/provider";
import type { StandingRow } from "@/lib/football/types";

export const metadata: Metadata = { title: "Reportes" };

export default async function ReportsPage({ searchParams }: { searchParams: SP }) {
  const params = await readParams(searchParams);
  const leagues = availableLeagues();
  const league = leagues.find((l) => String(l.id) === params.liga) ?? leagues[0];
  const q = (params.q ?? "").trim();

  let results: TeamSearchResult[] = [];
  let rows: StandingRow[] = [];
  let error: unknown = null;
  try {
    if (q) results = await football().searchTeams(q);
    else rows = await football().standings(league.id);
  } catch (e) {
    error = e;
  }

  return (
    <>
      <PageHeader title="Reportes" subtitle="Elige un equipo para ver su reporte completo de la temporada." />
      <form action="/reportes" className="relative mb-3">
        <IconSearch className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-faint" />
        <input
          name="q"
          defaultValue={q}
          placeholder="Buscar equipo (mín. 3 letras)"
          minLength={2}
          className="h-12 w-full rounded-xl border border-line bg-surface pr-4 pl-12 text-[16px] outline-none placeholder:text-faint focus:border-accent"
        />
      </form>
      {!q && (
        <ChipRow className="mb-4">
          {leagues.map((l) => (
            <Chip key={l.id} href={`/reportes?liga=${l.id}`} active={l.id === league.id}>{l.short}</Chip>
          ))}
        </ChipRow>
      )}

      {error ? <ErrorNote error={error} /> : null}

      {q ? (
        results.length ? (
          <Card className="divide-y divide-line/50 overflow-hidden">
            {results.map((t) => (
              <Link key={t.id} href={`/reportes/${t.id}${t.leagueId ? `?liga=${t.leagueId}` : ""}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                <TeamCrest name={t.name} logo={t.logo} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{t.name}</span>
                  <span className="block text-xs text-faint">{t.country}</span>
                </span>
                <IconChevron className="size-4 text-faint" />
              </Link>
            ))}
          </Card>
        ) : (
          !error && <EmptyState title={`Sin resultados para “${q}”`}>Revisa la ortografía o busca por el nombre corto del club.</EmptyState>
        )
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {rows.map((r) => (
            <Link key={r.team.id} href={`/reportes/${r.team.id}?liga=${league.id}`} className="flex items-center gap-3 rounded-2xl border border-line/70 bg-surface p-3 hover:bg-surface-2">
              <TeamCrest name={r.team.name} logo={r.team.logo} size={36} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{r.team.name}</span>
                <span className="block text-xs text-faint">{r.rank}º · {r.points} pts</span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
