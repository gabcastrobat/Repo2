import type { Metadata } from "next";
import Link from "next/link";
import { ProbBar } from "@/components/charts";
import { IconSpark } from "@/components/icons";
import { MatchStatus } from "@/components/match-row";
import { ConfidenceBadge, PickChip, headlinePick } from "@/components/prediction-panel";
import { TeamCrest } from "@/components/team-crest";
import { Card, Chip, ChipRow, EmptyState, ErrorNote, Metric, PageHeader, pct, withParams } from "@/components/ui";
import { dayLabel } from "@/lib/dates";
import { type SP, dateOptions, dateParam, filterRegion, predictionsFor, readParams, regionParam } from "@/lib/data";
import { football } from "@/lib/football";
import type { Match, MatchOdds } from "@/lib/football/types";
import { isPriceValue, isValue, rankPicks } from "@/lib/markets";

export const metadata: Metadata = { title: "Predicciones" };

export default async function PredictionsPage({ searchParams }: { searchParams: SP }) {
  const params = await readParams(searchParams);
  const region = regionParam(params.region);
  const date = dateParam(params.fecha);
  const filter = params.filtro === "valor" || params.filtro === "confianza" ? params.filtro : undefined;
  const cur = { region, fecha: params.fecha, filtro: filter };

  let matches: Match[] = [];
  let odds: MatchOdds[] = [];
  let error: unknown = null;
  try {
    const [day, o] = await Promise.all([football().matchesByDate(date), football().oddsByDate(date).catch(() => [] as MatchOdds[])]);
    matches = filterRegion(day, region).filter((m) => m.status.phase === "upcoming" || m.status.phase === "live");
    odds = o;
  } catch (e) {
    error = e;
  }
  const oddsById = new Map(odds.map((o) => [o.fixtureId, o]));
  const { predictions } = await predictionsFor(matches, odds, { track: true });

  let rows = matches
    .filter((m) => predictions.has(m.id))
    .map((m) => {
      const mp = predictions.get(m.id)!;
      const picks = rankPicks(mp.prediction, oddsById.get(m.id), mp.model, { home: m.home.name, away: m.away.name });
      return { m, p: mp.prediction, picks, head: headlinePick(picks), value: picks.some((pk) => isValue(pk) || isPriceValue(pk)) };
    });
  const total = rows.length;
  const valueCount = rows.filter((r) => r.value).length;
  const highCount = rows.filter((r) => r.p.confidence === "alta").length;
  const avgGoals = total ? rows.reduce((s, r) => s + r.p.lambdaHome + r.p.lambdaAway, 0) / total : 0;

  if (filter === "valor") rows = rows.filter((r) => r.value);
  if (filter === "confianza") rows = rows.filter((r) => r.p.confidence === "alta");
  rows.sort((a, b) => Number(b.value) - Number(a.value) || b.p.confidenceScore - a.p.confidenceScore);

  return (
    <>
      <PageHeader title="Predicciones" subtitle="Lo que sugieren los datos de la temporada actual: fuerza ajustada por rival, localía, nivel de liga y racha." />

      <ChipRow className="mb-2">
        {dateOptions(0, 3).map((d) => (
          <Chip key={d} href={withParams("/predicciones", cur, { fecha: d })} active={d === date}>{dayLabel(d)}</Chip>
        ))}
      </ChipRow>
      <ChipRow className="mb-4">
        <Chip href={withParams("/predicciones", cur, { filtro: undefined })} active={!filter}>Todas</Chip>
        <Chip href={withParams("/predicciones", cur, { filtro: "valor" })} active={filter === "valor"}>Con valor</Chip>
        <Chip href={withParams("/predicciones", cur, { filtro: "confianza" })} active={filter === "confianza"}>Confianza alta</Chip>
        <span className="mx-1 w-px shrink-0 bg-line" />
        <Chip href={withParams("/predicciones", cur, { region: undefined })} active={!region}>Todas las ligas</Chip>
        <Chip href={withParams("/predicciones", cur, { region: "europa" })} active={region === "europa"}>Europa</Chip>
        <Chip href={withParams("/predicciones", cur, { region: "america" })} active={region === "america"}>América</Chip>
      </ChipRow>

      {error ? <ErrorNote error={error} /> : null}

      {total > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Metric label="Analizados" value={total} />
          <Metric label="Con valor" value={valueCount} tone="accent" />
          <Metric label="Confianza alta" value={highCount} tone="win" />
          <Metric label="Goles esperados" value={avgGoals.toFixed(1).replace(".", ",")} sub="promedio por partido" />
        </div>
      )}

      {!error && !rows.length && (
        <EmptyState title="Nada que predecir con estos filtros" icon={<IconSpark className="size-8" />}>
          Cambia la fecha o quita filtros.
        </EmptyState>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {rows.map(({ m, p, head }) => (
          <Card key={m.id} as="article" className="overflow-hidden">
            <Link href={`/partido/${m.id}?tab=prediccion`} className="block p-4 hover:bg-surface-2/40">
              <div className="mb-3 flex items-center justify-between gap-2 text-xs text-muted">
                <span className="truncate">{m.league.name}</span>
                <span className="flex shrink-0 items-center gap-2"><MatchStatus match={m} /><ConfidenceBadge p={p} /></span>
              </div>
              <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <TeamCrest name={m.home.name} logo={m.home.logo} size={26} />
                  <span className="truncate text-sm font-semibold">{m.home.name}</span>
                </div>
                <span className="font-display text-lg font-bold text-muted">
                  {m.status.phase === "live" ? `${m.goals.home}-${m.goals.away}` : "vs"}
                </span>
                <div className="flex min-w-0 flex-row-reverse items-center gap-2 text-right">
                  <TeamCrest name={m.away.name} logo={m.away.logo} size={26} />
                  <span className="truncate text-sm font-semibold">{m.away.name}</span>
                </div>
              </div>
              <ProbBar home={p.home} draw={p.draw} away={p.away} compact />
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                <span>Marcador probable <b className="text-text">{p.topScores[0].home}-{p.topScores[0].away}</b></span>
                <span>+2.5 <b className="text-text">{pct(p.over["2.5"])}</b></span>
                <span>Ambos marcan <b className="text-text">{pct(p.btts)}</b></span>
              </div>
              {head && <div className="mt-3"><PickChip pick={head.pick} kind={head.kind} /></div>}
            </Link>
          </Card>
        ))}
      </div>

      <Card className="mt-6 p-4 text-xs leading-relaxed text-muted">
        <p className="mb-1 font-semibold text-text">¿Cómo se calcula?</p>
        Con los resultados de los últimos 12 meses (más peso a lo reciente) se calcula el ataque y la defensa de cada equipo <b>ajustados por el rival</b>: golear
        al último vale menos que golear al líder. Con pocos partidos el rating se acerca a la media, los recién ascendidos arrancan un poco por debajo y, en copas,
        se compara el nivel de cada liga. Con eso salen los goles esperados y, con Poisson (corrección Dixon-Coles), la probabilidad de cada marcador. En vivo se
        proyecta solo el tiempo restante y se pondera el dominio (tiros a puerta, xG, expulsiones). Hay <b>valor</b> cuando la cuota paga más de lo que el modelo
        considera justo, y <b>mejor precio</b> cuando una casa paga por encima del consenso sin margen de las demás. Cada señal se guarda y se mide en{" "}
        <Link href="/rendimiento" className="text-accent">Rendimiento</Link>. Ningún modelo garantiza resultados.
      </Card>
    </>
  );
}
