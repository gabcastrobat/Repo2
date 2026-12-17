import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatCompare } from "@/components/charts";
import { AutoRefresh, FollowButton } from "@/components/client";
import { IconBack, IconBall, IconCard } from "@/components/icons";
import { MatchStatus } from "@/components/match-row";
import { PredictionPanel } from "@/components/prediction-panel";
import { TeamCrest } from "@/components/team-crest";
import { Card, CardHeader, EmptyState, cx, num, pct } from "@/components/ui";
import { predictMatch } from "@/lib/analysis";
import { shortDate, timeLabel } from "@/lib/dates";
import { getFavorites } from "@/lib/favorites";
import { football } from "@/lib/football";
import type { MatchDetail, MatchOdds } from "@/lib/football/types";
import { MARKET_LABELS, MARKET_PRIORITY, STAT_LABELS, STAT_ORDER, valueLabel } from "@/lib/labels";
import { bestOdds, expectedValue, modelProbability, rankPicks, selectionOf } from "@/lib/markets";
import { requireUser } from "@/lib/session";
import { type SP, readParams, trackLater } from "@/lib/data";

type Params = Promise<{ id: string }>;
const TABS = [
  { id: "resumen", label: "Resumen" },
  { id: "estadisticas", label: "Estadísticas" },
  { id: "cuotas", label: "Cuotas" },
  { id: "prediccion", label: "Predicción" },
] as const;

async function load(id: string) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  return football().matchDetail(n);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const d = await load((await params).id).catch(() => null);
  return { title: d ? `${d.match.home.name} vs ${d.match.away.name}` : "Partido" };
}

export default async function MatchPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  const { id } = await params;
  const sp = await readParams(searchParams);
  const tab = TABS.find((t) => t.id === sp.tab)?.id ?? "resumen";
  const user = await requireUser();

  const detail = await load(id);
  if (!detail) notFound();
  const { match } = detail;

  const [odds, favs] = await Promise.all([
    match.status.phase === "finished" ? Promise.resolve(null) : football().matchOdds(match).catch(() => null),
    getFavorites(user.id).catch(() => []),
  ]);
  const analysis = await predictMatch(match, detail, odds, { rest: true });
  const picks = rankPicks(analysis.prediction, odds, analysis.model, { home: match.home.name, away: match.away.name });
  trackLater([{ match, analysis, odds }]);
  const favIds = new Set(favs.map((f) => f.teamId));
  const live = match.status.phase === "live";
  const started = match.status.phase === "live" || match.status.phase === "finished";

  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <Link href="/partidos" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
          <IconBack className="size-4" /> Partidos
        </Link>
        {live && <AutoRefresh seconds={60} />}
      </div>

      {/* Marcador */}
      <Card className="pitch-bg overflow-hidden">
        <div className="px-4 pt-3 text-center text-xs text-muted">
          {match.league.name}
          {match.league.round ? ` · ${match.league.round}` : ""}
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 px-3 pt-4 pb-5">
          {(["home", "away"] as const).map((side, i) => {
            const t = match[side];
            return (
              <div key={side} className={cx("flex flex-col items-center gap-2 text-center", i === 1 && "order-3")}>
                <Link href={`/reportes/${t.id}?liga=${match.league.id}`}>
                  <TeamCrest name={t.name} logo={t.logo} size={56} />
                </Link>
                <Link href={`/reportes/${t.id}?liga=${match.league.id}`} className="line-clamp-2 text-sm leading-tight font-semibold">
                  {t.name}
                </Link>
                <FollowButton team={t} leagueId={match.league.id} initial={favIds.has(t.id)} compact />
              </div>
            );
          })}
          <div className="order-2 flex min-w-24 flex-col items-center pt-2">
            {started ? (
              <p className="font-display text-5xl leading-none font-bold tabular-nums">
                {match.goals.home}
                <span className="mx-1.5 text-faint">-</span>
                {match.goals.away}
              </p>
            ) : (
              <p className="font-display text-4xl leading-none font-bold">{timeLabel(match.date)}</p>
            )}
            <div className="mt-2">{started ? <MatchStatus match={match} large /> : <span className="text-sm text-muted">{shortDate(match.date)}</span>}</div>
            {match.halftime && match.halftime.home !== null && match.status.phase !== "upcoming" && (match.status.elapsed ?? 0) > 45 && (
              <p className="mt-1 text-xs text-faint">
                Descanso {match.halftime.home}-{match.halftime.away}
              </p>
            )}
          </div>
        </div>
        <nav className="no-scrollbar flex overflow-x-auto border-t border-line/60 px-2" aria-label="Secciones del partido">
          {TABS.map((t) => (
            <Link
              key={t.id}
              href={`/partido/${match.id}?tab=${t.id}`}
              scroll={false}
              aria-current={tab === t.id ? "page" : undefined}
              className={cx("relative flex-1 px-3 py-3 text-center text-sm font-medium whitespace-nowrap", tab === t.id ? "text-text" : "text-muted")}
            >
              {t.label}
              {tab === t.id && <span className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-accent" />}
            </Link>
          ))}
        </nav>
      </Card>

      <div className="mt-4">
        {tab === "resumen" && <Summary detail={detail} analysis={analysis} />}
        {tab === "estadisticas" && <Stats detail={detail} />}
        {tab === "cuotas" && (
          <Odds odds={odds ?? (match.status.phase === "finished" ? detail.closingOdds : null) ?? null} closing={!odds && match.status.phase === "finished"} home={match.home.name} away={match.away.name} p={analysis.prediction} />
        )}
        {tab === "prediccion" && (
          <PredictionPanel p={analysis.prediction} homeName={match.home.name} awayName={match.away.name} picks={picks} notes={analysis.notes} keys={analysis.keys} />
        )}
      </div>
    </>
  );
}

function Summary({ detail, analysis }: { detail: MatchDetail; analysis: Awaited<ReturnType<typeof predictMatch>> }) {
  const { match, events } = detail;
  const p = analysis.prediction;
  const rows = [analysis.homeRow, analysis.awayRow];
  return (
    <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
      <Card>
        <CardHeader title="Incidencias" />
        {events.length ? (
          <ol className="divide-y divide-line/40">
            {events
              .filter((e) => e.type === "Goal" || e.type === "Card" || e.type === "Var")
              .map((e, i) => (
                <li key={i} className={cx("flex items-center gap-3 px-4 py-2.5 text-sm", e.side === "away" && "flex-row-reverse text-right")}>
                  <span className="w-9 shrink-0 font-display font-bold text-muted tabular-nums">
                    {e.minute}
                    {e.extra ? `+${e.extra}` : ""}'
                  </span>
                  {e.type === "Goal" ? (
                    <IconBall className="size-4 text-accent" />
                  ) : e.type === "Card" ? (
                    <IconCard color={e.detail.includes("Red") ? "var(--color-loss)" : "#facc15"} />
                  ) : (
                    <span className="text-[10px] font-bold text-home">VAR</span>
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    {e.player ?? (e.type === "Goal" ? `Gol de ${match[e.side].name}` : match[e.side].name)}
                    {e.assist && <span className="text-faint"> · {e.assist}</span>}
                    {e.type === "Goal" && e.detail && e.detail !== "Normal Goal" && <span className="text-faint"> ({e.detail === "Penalty" ? "penal" : e.detail === "Own Goal" ? "autogol" : e.detail})</span>}
                  </span>
                </li>
              ))}
          </ol>
        ) : (
          <p className="px-4 py-6 text-center text-sm text-muted">{match.status.phase === "upcoming" ? "El partido aún no comienza." : "Sin incidencias registradas."}</p>
        )}
      </Card>

      <div className="min-w-0 space-y-4">
        <Card>
          <CardHeader title="Pronóstico rápido" right={<Link href={`/partido/${match.id}?tab=prediccion`} className="text-xs font-medium text-accent">Ver más</Link>} />
          <div className="grid grid-cols-3 gap-2 p-4 text-center">
            {[
              { l: match.home.name, v: p.home, c: "text-home" },
              { l: "Empate", v: p.draw, c: "text-muted" },
              { l: match.away.name, v: p.away, c: "text-away" },
            ].map((x) => (
              <div key={x.l} className="rounded-xl bg-surface-2 py-2.5">
                <p className={cx("font-display text-2xl font-bold", x.c)}>{pct(x.v)}</p>
                <p className="truncate px-1 text-[11px] text-muted">{x.l}</p>
              </div>
            ))}
          </div>
          <p className="px-4 pb-4 text-xs text-muted">
            Over 2.5: <b className="text-text">{pct(p.over["2.5"])}</b> · Ambos marcan: <b className="text-text">{pct(p.btts)}</b> · xG {num(p.lambdaHome, 1)}–{num(p.lambdaAway, 1)}
          </p>
        </Card>

        {rows[0] || rows[1] ? (
          <Card>
            <CardHeader title="En la tabla" />
            <table className="w-full text-sm">
              <thead className="text-[11px] text-faint uppercase">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Equipo</th>
                  <th className="px-2 py-2 font-medium">Pos</th>
                  <th className="px-2 py-2 font-medium">PJ</th>
                  <th className="px-2 py-2 font-medium">DG</th>
                  <th className="px-4 py-2 text-right font-medium">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/50">
                {[match.home, match.away].map((t, i) => {
                  const r = rows[i];
                  return (
                    <tr key={t.id}>
                      <td className="max-w-0 truncate px-4 py-2 font-medium">{t.name}</td>
                      <td className="px-2 py-2 text-center">{r?.rank ?? "–"}</td>
                      <td className="px-2 py-2 text-center">{r?.all.played ?? "–"}</td>
                      <td className="px-2 py-2 text-center">{r ? (r.goalsDiff > 0 ? `+${r.goalsDiff}` : r.goalsDiff) : "–"}</td>
                      <td className="px-4 py-2 text-right font-semibold">{r?.points ?? "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        ) : null}

        <Card>
          <CardHeader title="Información" />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 p-4 text-sm">
            <dt className="text-muted">Fecha</dt>
            <dd>{shortDate(match.date)} · {timeLabel(match.date)}</dd>
            {match.venue && (<><dt className="text-muted">Estadio</dt><dd>{match.venue}</dd></>)}
            {match.referee && (<><dt className="text-muted">Árbitro</dt><dd>{match.referee}</dd></>)}
            <dt className="text-muted">Competición</dt>
            <dd>{match.league.name}</dd>
          </dl>
        </Card>
      </div>
    </div>
  );
}

function Stats({ detail }: { detail: MatchDetail }) {
  const stats = [...detail.stats].sort((a, b) => {
    const ia = STAT_ORDER.indexOf(a.type), ib = STAT_ORDER.indexOf(b.type);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  if (!stats.length) {
    return <EmptyState title="Aún no hay estadísticas">Aparecen cuando el partido empieza.</EmptyState>;
  }
  return (
    <Card>
      <CardHeader
        title="Estadísticas del partido"
        right={
          <span className="flex gap-3 text-xs">
            <span className="text-home">● {detail.match.home.name}</span>
            <span className="text-away">● {detail.match.away.name}</span>
          </span>
        }
      />
      <div className="px-4 py-2">
        {stats.map((s) => (
          <StatCompare key={s.type} label={STAT_LABELS[s.type] ?? s.type} home={s.home} away={s.away} percent={s.percent} digits={s.type === "expected_goals" ? 2 : 0} />
        ))}
      </div>
    </Card>
  );
}

function Odds({ odds, closing, home, away, p }: { odds: MatchOdds | null; closing?: boolean; home: string; away: string; p: Awaited<ReturnType<typeof predictMatch>>["prediction"] }) {
  if (!odds || !odds.bookmakers.length) {
    return (
      <EmptyState title="Sin cuotas publicadas">
        Las casas suelen publicar cuotas entre 1 y 14 días antes del partido. En vivo solo se muestran si el mercado sigue abierto.
      </EmptyState>
    );
  }
  // nombres de mercado presentes, ordenados por prioridad
  const names = [...new Set(odds.bookmakers.flatMap((b) => b.markets.map((m) => m.name)))].sort((a, b) => {
    const ia = MARKET_PRIORITY.indexOf(a), ib = MARKET_PRIORITY.indexOf(b);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
  const best = bestOdds(odds);
  const books = odds.bookmakers.slice(0, 8);

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        {closing ? "Cuotas de cierre (las últimas antes del inicio)" : odds.live ? "Cuotas en vivo" : "Cuotas pre-partido"} de {odds.bookmakers.length}{" "}
        {odds.bookmakers.length === 1 ? "fuente" : "casas"}. Se resalta la mejor cuota por selección; debajo, en gris, la de apertura si cambió. La cuota de Betplay puede variar.
      </p>
      {names.map((name, idx) => {
        const values = [...new Set(books.flatMap((b) => b.markets.find((m) => m.name === name)?.values.map((v) => v.label) ?? []))];
        if (!values.length) return null;
        const rows = values.map((label) => {
          const vals = books.map((b) => b.markets.find((m) => m.name === name)?.values.find((v) => v.label === label));
          const prices = vals.map((v) => v?.odd);
          const opens = vals.map((v) => v?.open ?? null);
          const top = Math.max(...prices.filter((x): x is number => !!x));
          const key = selectionOf(name, label);
          return { label, key, prices, opens, top, model: key ? modelProbability(p, key) : null, best: key ? best[key] : undefined };
        });
        return (
          <details key={name} open={idx < 4} className="group overflow-hidden rounded-2xl border border-line/70 bg-surface">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[13px] font-semibold uppercase">
              {MARKET_LABELS[name] ?? name}
              <span className="text-faint transition-transform group-open:rotate-90">›</span>
            </summary>
            <div className="overflow-x-auto border-t border-line/60">
              <table className="w-full text-sm">
                <thead className="text-[11px] text-faint uppercase">
                  <tr>
                    <th className="sticky left-0 bg-surface px-4 py-2 text-left font-medium">Selección</th>
                    <th className="px-2 py-2 text-right font-medium">Pronóst.</th>
                    {books.map((b) => (
                      <th key={b.id} className="px-2 py-2 text-right font-medium whitespace-nowrap">{b.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/40">
                  {rows.map((r) => (
                    <tr key={r.label}>
                      <td className="sticky left-0 bg-surface px-4 py-2 font-medium whitespace-nowrap">{valueLabel(r.label, home, away)}</td>
                      <td className="px-2 py-2 text-right text-muted tabular-nums">{r.model !== null ? pct(r.model) : "–"}</td>
                      {r.prices.map((x, i) => (
                        <td key={i} className="px-2 py-1.5 text-right tabular-nums">
                          {x ? (
                            <>
                              <span
                                className={cx(
                                  "inline-block min-w-12 rounded-md px-1.5 py-1 font-semibold",
                                  x === r.top ? "bg-accent/15 text-accent" : "",
                                  !closing && r.key && expectedValue(p, r.key, x) >= 0.05 && "ring-1 ring-value/60",
                                )}
                              >
                                {num(x, 2)}
                              </span>
                              {r.opens[i] && Math.abs(r.opens[i]! - x) >= 0.01 && (
                                <span className="block text-[10px] text-faint" title="Cuota de apertura">
                                  abrió {num(r.opens[i]!, 2)} {r.opens[i]! > x ? "↓" : "↑"}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-faint">–</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        );
      })}
      <p className="text-xs text-faint">Borde lima = la cuota supera en ≥5% el valor justo según el pronóstico (en hándicaps y líneas enteras se descuenta la devolución).</p>
    </div>
  );
}
