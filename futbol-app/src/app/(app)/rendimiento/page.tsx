import type { Metadata } from "next";
import Link from "next/link";
import { IconTarget } from "@/components/icons";
import { Card, CardHeader, EmptyState, ErrorNote, Metric, PageHeader, cx, num, pct } from "@/components/ui";
import { leagueById } from "@/lib/football/leagues";
import { type Report, type SignalStats, buildReport } from "@/lib/performance";
import { settlePending, trackedRows } from "@/lib/tracking";

export const metadata: Metadata = { title: "Rendimiento" };
export const dynamic = "force-dynamic";

const signed = (x: number, d = 1) => `${x > 0 ? "+" : ""}${pct(x, d)}`;
const tone = (x: number | null | undefined) => (x === null || x === undefined ? "text-faint" : x > 0 ? "text-win" : x < 0 ? "text-loss" : "text-muted");

export default async function PerformancePage() {
  let report: Report | null = null;
  let error: unknown = null;
  try {
    // cierra lo que ya se jugó (el cron diario también lo hace; así no hay que esperarlo)
    await settlePending(25).catch((e) => console.error("[rendimiento:settle]", e));
    report = buildReport(await trackedRows());
  } catch (e) {
    error = e;
  }

  return (
    <>
      <PageHeader
        title="Rendimiento"
        subtitle="¿El modelo acierta y sus señales ganan plata? Cada pronóstico se guarda antes del partido y se compara con el resultado y la cuota de cierre."
      />
      {error ? <ErrorNote error={error} /> : null}

      {report && !report.settled && (
        <EmptyState title="Todavía no hay partidos cerrados" icon={<IconTarget className="size-8" />}>
          {report.pending
            ? `${report.pending} pronósticos guardados esperan su resultado. Vuelve cuando se jueguen.`
            : "Abre Predicciones o Cuotas para empezar a guardar pronósticos (el cron diario también lo hace)."}
        </EmptyState>
      )}

      {report && report.settled > 0 && <ReportView r={report} />}

      <Card className="mt-6 p-4 text-xs leading-relaxed text-muted">
        <p className="mb-1 font-semibold text-text">¿Cómo leer esto?</p>
        <b>Brier</b>: error del 1X2 (0 = perfecto, 0,667 = adivinar un tercio a todo). Si el del pronóstico es menor que el del mercado, el modelo le gana a las casas.{" "}
        <b>ROI</b>: ganancia por unidad apostada a la cuota con la que se señaló (stake plano de 1). <b>CLV</b>: cuota tomada frente a la probabilidad de cierre sin
        margen; un CLV positivo sostenido es la mejor señal de que hay ventaja real, porque el ROI con pocas apuestas es casi todo suerte. Con menos de ~300
        apuestas, ningún número es concluyente.
      </Card>
    </>
  );
}

function ReportView({ r }: { r: Report }) {
  const small = r.settled < 100;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Metric label="Partidos cerrados" value={r.settled} sub={`${r.pending} pendientes`} />
        <Metric label="Acierta el favorito" value={r.favouriteHit !== null ? pct(r.favouriteHit) : "–"} sub="1X2 más probable" />
        <Metric
          label="Brier pronóstico"
          value={r.brierAll ? num(r.brierAll.final, 3) : "–"}
          sub={r.brierAll ? `solo modelo ${num(r.brierAll.model, 3)}` : undefined}
          tone={r.brier && r.brier.final < r.brier.market ? "win" : undefined}
        />
        <Metric label="Señales de valor" value={r.signals.valor.bets} sub={r.signals.valor.roi !== null ? `ROI ${signed(r.signals.valor.roi)}` : "sin apuestas"} tone="accent" />
      </div>
      {small && <p className="text-xs text-away">Muestra chica ({r.settled} partidos): los números todavía se mueven mucho.</p>}

      {r.brier && r.logLoss && (
        <Card>
          <CardHeader title="Modelo vs. mercado" hint={`Sobre ${r.compared} partidos con cuotas. Menos es mejor.`} />
          <table className="w-full text-sm">
            <thead className="text-[11px] text-faint uppercase">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Fuente</th>
                <th className="px-2 py-2 text-right font-medium">Brier</th>
                <th className="px-4 py-2 text-right font-medium">Log loss</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/40">
              {(
                [
                  ["Solo modelo (estadística)", r.brier.model, r.logLoss.model],
                  ["Pronóstico (60% mercado)", r.brier.final, r.logLoss.final],
                  ["Mercado al cierre", r.brier.market, r.logLoss.market],
                ] as const
              ).map(([label, b, l]) => {
                const bestB = Math.min(r.brier!.model, r.brier!.final, r.brier!.market);
                return (
                  <tr key={label} className={cx(b === bestB && "font-semibold")}>
                    <td className="px-4 py-2">{label}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{num(b, 3)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{num(l, 3)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <SignalCard title="Posible valor (modelo)" s={r.signals.valor} hint="Ventaja ≥ 5% según el pronóstico." />
        <SignalCard title="Mejor precio entre casas" s={r.signals.precio} hint="Una casa paga ≥ 2% sobre el consenso sin margen." />
      </div>

      <Card>
        <CardHeader title="Calibración" hint="Cuando el pronóstico dice X%, ¿pasa X% de las veces? (1X2, todas las selecciones)" />
        <div className="space-y-2 p-4">
          {r.calibration.map((b) => (
            <div key={b.bucket} className="grid grid-cols-[72px_1fr_88px] items-center gap-3 text-sm">
              <span className="text-muted tabular-nums">{b.bucket}</span>
              <div className="relative h-2.5 rounded-full bg-surface-2">
                <span className="absolute inset-y-0 left-0 rounded-full bg-accent/40" style={{ width: `${b.predicted * 100}%` }} />
                <span className="absolute -top-0.5 h-3.5 w-0.5 bg-text" style={{ left: `calc(${b.observed * 100}% - 1px)` }} title={`Real ${pct(b.observed)}`} />
              </div>
              <span className="text-right text-xs text-muted tabular-nums">
                {pct(b.observed)} <span className="text-faint">({b.n})</span>
              </span>
            </div>
          ))}
          <p className="pt-1 text-[11px] text-faint">Barra = probabilidad media del pronóstico · línea = frecuencia real.</p>
        </div>
      </Card>

      {r.byLeague.length > 0 && (
        <Card>
          <CardHeader title="Por liga" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[11px] text-faint uppercase">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Liga</th>
                  <th className="px-2 py-2 text-right font-medium">PJ</th>
                  <th className="px-2 py-2 text-right font-medium">Brier</th>
                  <th className="px-2 py-2 text-right font-medium">Mercado</th>
                  <th className="px-4 py-2 text-right font-medium">Valor (ROI)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/40">
                {r.byLeague.map((l) => (
                  <tr key={l.leagueId}>
                    <td className="px-4 py-2">{leagueById(l.leagueId)?.name ?? l.leagueId}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{l.n}</td>
                    <td className={cx("px-2 py-2 text-right tabular-nums", l.brierMarket !== null && l.brierFinal < l.brierMarket && "text-win")}>{num(l.brierFinal, 3)}</td>
                    <td className="px-2 py-2 text-right text-muted tabular-nums">{l.brierMarket !== null ? num(l.brierMarket, 3) : "–"}</td>
                    <td className={cx("px-4 py-2 text-right tabular-nums", tone(l.valueRoi))}>
                      {l.valueRoi !== null ? `${signed(l.valueRoi)} (${l.valueBets})` : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {r.recent.length > 0 && (
        <Card>
          <CardHeader title="Últimas señales cerradas" />
          <ul className="divide-y divide-line/40">
            {r.recent.map((x) => (
              <li key={`${x.fixtureId}-${x.pick.key}-${x.pick.signal}`}>
                <Link href={`/partido/${x.fixtureId}?tab=prediccion`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {x.home} {x.result} {x.away}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {x.pick.market}: {x.pick.label} @ {num(x.pick.odd, 2)} · {x.pick.signal === "valor" ? "valor" : "mejor precio"}
                      {x.clv !== null ? ` · CLV ${signed(x.clv)}` : ""}
                    </p>
                  </div>
                  <span className={cx("font-display text-base font-bold tabular-nums", tone(x.profit))}>
                    {x.profit > 0 ? "+" : ""}
                    {num(x.profit, 2)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function SignalCard({ title, s, hint }: { title: string; s: SignalStats; hint: string }) {
  return (
    <Card>
      <CardHeader title={title} hint={hint} />
      {s.bets ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 p-4 text-sm">
          <dt className="text-muted">Apuestas</dt>
          <dd className="text-right tabular-nums">
            {s.bets} <span className="text-xs text-faint">({s.won}G · {s.lost}P{s.push ? ` · ${s.push} dev.` : ""})</span>
          </dd>
          <dt className="text-muted">Ganancia (stake 1)</dt>
          <dd className={cx("text-right font-semibold tabular-nums", tone(s.profit))}>
            {s.profit > 0 ? "+" : ""}
            {num(s.profit, 2)} u
          </dd>
          <dt className="text-muted">ROI</dt>
          <dd className={cx("text-right tabular-nums", tone(s.roi))}>{s.roi !== null ? signed(s.roi) : "–"}</dd>
          <dt className="text-muted">CLV medio</dt>
          <dd className={cx("text-right tabular-nums", tone(s.clv))}>
            {s.clv !== null ? `${signed(s.clv)}` : "–"}
            {s.clvBeat !== null && <span className="block text-[11px] text-faint">le gana al cierre {pct(s.clvBeat)} de {s.clvN}</span>}
          </dd>
          <dt className="text-muted">Con stake Kelly</dt>
          <dd className={cx("text-right tabular-nums", tone(s.kellyProfit))}>{signed(s.kellyProfit, 2)} de la banca</dd>
        </dl>
      ) : (
        <p className="px-4 py-6 text-center text-sm text-muted">Sin señales cerradas todavía.</p>
      )}
    </Card>
  );
}
