import type { Metadata } from "next";
import Link from "next/link";
import { IconOdds } from "@/components/icons";
import { MatchStatus } from "@/components/match-row";
import { TeamCrest } from "@/components/team-crest";
import { Card, Chip, ChipRow, EmptyState, ErrorNote, PageHeader, cx, num, withParams } from "@/components/ui";
import { dayLabel } from "@/lib/dates";
import { LEAGUE_ORDER, type SP, dateOptions, dateParam, filterRegion, predictionsFor, readParams, regionParam } from "@/lib/data";
import { football } from "@/lib/football";
import { leagueById } from "@/lib/football/leagues";
import type { Match, MatchOdds } from "@/lib/football/types";
import { type SelectionKey, bestOdds, isPriceValue, isValue, margin1x2, rankPicks } from "@/lib/markets";

export const metadata: Metadata = { title: "Cuotas" };

const MARKETS: { id: string; label: string; cols: { key: SelectionKey; short: string }[] }[] = [
  { id: "1x2", label: "1X2", cols: [{ key: "home", short: "1" }, { key: "draw", short: "X" }, { key: "away", short: "2" }] },
  { id: "goles", label: "Goles 2.5", cols: [{ key: "over25", short: "Más" }, { key: "under25", short: "Menos" }] },
  { id: "btts", label: "Ambos marcan", cols: [{ key: "bttsYes", short: "Sí" }, { key: "bttsNo", short: "No" }] },
  { id: "dc", label: "Doble oportunidad", cols: [{ key: "1X", short: "1X" }, { key: "12", short: "12" }, { key: "X2", short: "X2" }] },
];

export default async function OddsPage({ searchParams }: { searchParams: SP }) {
  const params = await readParams(searchParams);
  const region = regionParam(params.region);
  const date = dateParam(params.fecha);
  const market = MARKETS.find((m) => m.id === params.mercado) ?? MARKETS[0];
  const cur = { region, fecha: params.fecha, mercado: params.mercado };

  let matches: Match[] = [];
  let odds: MatchOdds[] = [];
  let error: unknown = null;
  try {
    [matches, odds] = await Promise.all([football().matchesByDate(date), football().oddsByDate(date)]);
    matches = filterRegion(matches, region).filter((m) => m.status.phase !== "finished");
  } catch (e) {
    error = e;
  }
  const oddsById = new Map(odds.map((o) => [o.fixtureId, o]));
  const withOdds = matches.filter((m) => oddsById.has(m.id));
  const { predictions } = await predictionsFor(withOdds, odds, { track: true });

  const byLeague = new Map<number, Match[]>();
  for (const m of withOdds) byLeague.set(m.league.id, [...(byLeague.get(m.league.id) ?? []), m]);
  const groups = [...byLeague.entries()].sort(([a], [b]) => LEAGUE_ORDER.indexOf(a) - LEAGUE_ORDER.indexOf(b));

  return (
    <>
      <PageHeader title="Cuotas" subtitle="Mejor cuota del mercado por selección y su comparación con el modelo." />
      <ChipRow className="mb-2">
        {dateOptions(0, 3).map((d) => (
          <Chip key={d} href={withParams("/cuotas", cur, { fecha: d })} active={d === date}>{dayLabel(d)}</Chip>
        ))}
      </ChipRow>
      <ChipRow className="mb-2">
        {MARKETS.map((m) => (
          <Chip key={m.id} href={withParams("/cuotas", cur, { mercado: m.id })} active={m.id === market.id}>{m.label}</Chip>
        ))}
      </ChipRow>
      <ChipRow className="mb-4">
        <Chip href={withParams("/cuotas", cur, { region: undefined })} active={!region}>Todas</Chip>
        <Chip href={withParams("/cuotas", cur, { region: "europa" })} active={region === "europa"}>Europa</Chip>
        <Chip href={withParams("/cuotas", cur, { region: "america" })} active={region === "america"}>América</Chip>
      </ChipRow>

      {error ? <ErrorNote error={error} /> : null}
      {!error && !withOdds.length && (
        <EmptyState title="No hay cuotas para esta selección" icon={<IconOdds className="size-8" />}>
          {matches.length ? `${matches.length} partidos aún sin cuotas publicadas.` : "No hay partidos pendientes en esta fecha."}
        </EmptyState>
      )}

      <div className="space-y-4">
        {groups.map(([leagueId, list]) => (
          <Card key={leagueId} className="overflow-hidden">
            <div className="flex items-center border-b border-line/60 bg-surface-2/50 px-4 py-2.5">
              <span className="flex-1 text-[13px] font-semibold">{leagueById(leagueId)?.name ?? list[0].league.name}</span>
              <span className={cx("grid gap-1.5 text-center text-[11px] font-semibold text-faint uppercase", market.cols.length === 3 ? "grid-cols-3 w-[168px]" : "grid-cols-2 w-[114px]")}>
                {market.cols.map((c) => <span key={c.key}>{c.short}</span>)}
              </span>
            </div>
            <div className="divide-y divide-line/50">
              {list.map((m) => {
                const best = bestOdds(oddsById.get(m.id));
                const mp = predictions.get(m.id);
                const picks = mp ? new Map(rankPicks(mp.prediction, oddsById.get(m.id), mp.model).map((pk) => [pk.key, pk])) : null;
                const mg = margin1x2(best);
                const books = oddsById.get(m.id)?.bookmakers.length ?? 0;
                return (
                  <Link key={m.id} href={`/partido/${m.id}?tab=cuotas`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                    <div className="w-11 shrink-0 text-center"><MatchStatus match={m} /></div>
                    <div className="min-w-0 flex-1 space-y-1">
                      {[m.home, m.away].map((t) => (
                        <div key={t.id} className="flex items-center gap-2">
                          <TeamCrest name={t.name} logo={t.logo} size={18} />
                          <span className="truncate text-sm">{t.name}</span>
                        </div>
                      ))}
                      {market.id === "1x2" && mg !== null && (
                        <p className="truncate text-[10px] text-faint">
                          Margen {num(mg * 100, 1)}% · {books} {books === 1 ? "casa" : "casas"}
                        </p>
                      )}
                    </div>
                    <div className={cx("grid shrink-0 gap-1.5", market.cols.length === 3 ? "grid-cols-3 w-[168px]" : "grid-cols-2 w-[114px]")}>
                      {market.cols.map((c) => {
                        const b = best[c.key];
                        const pk = picks?.get(c.key);
                        const prob = pk ? pk.prob : null;
                        const value = !!pk && (isValue(pk) || isPriceValue(pk));
                        return (
                          <div key={c.key} className={cx("rounded-lg border py-1.5 text-center", value ? "border-value/60 bg-value/10" : "border-line bg-surface-2")}>
                            <p className={cx("font-display text-[17px] leading-tight font-bold", value && "text-value")}>{b ? num(b.odd, 2) : "–"}</p>
                            <p className="text-[10px] text-faint">{prob !== null ? `${Math.round(prob * 100)}%` : ""}</p>
                          </div>
                        );
                      })}
                    </div>
                  </Link>
                );
              })}
            </div>
          </Card>
        ))}
      </div>
      {withOdds.length > 0 && (
        <p className="mt-4 text-xs text-faint">
          Número grande = mejor cuota disponible. Pequeño = probabilidad del pronóstico. Recuadro lima = posible valor (ventaja ≥ 5%) o una casa que paga ≥ 2% sobre el consenso.
          Ambos marcan y doble oportunidad solo aparecen si alguna casa los publica (con ESPN: Bet365 en partidos por jugar).
        </p>
      )}
    </>
  );
}
