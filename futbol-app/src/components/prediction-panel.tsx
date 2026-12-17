import { CONFIDENCE_TONE } from "@/lib/labels";
import { type Pick, type SelectionKey, isPriceValue, isValue, modelProbability } from "@/lib/markets";
import type { Prediction } from "@/lib/predict";
import { ProbBar } from "./charts";
import { Badge, Card, CardHeader, Meter, cx, num, pct } from "./ui";

export function ConfidenceBadge({ p }: { p: Prediction }) {
  return <Badge tone={CONFIDENCE_TONE[p.confidence]}>Confianza {p.confidence}</Badge>;
}

export type PickKind = "valor" | "precio" | "tendencia";

/** Selección sugerida: la de valor si existe; si no, un mejor precio entre casas; si no, la más probable entre mercados útiles. */
export function headlinePick(picks: Pick[]): { pick: Pick; kind: PickKind } | null {
  const value = picks.find(isValue);
  if (value) return { pick: value, kind: "valor" };
  const price = [...picks].filter(isPriceValue).sort((a, b) => (b.priceEdge ?? 0) - (a.priceEdge ?? 0))[0];
  if (price) return { pick: price, kind: "precio" };
  const useful = picks.filter((p) => p.prob >= 0.55 && p.prob <= 0.88 && !["over15", "under35", "12"].includes(p.key) && !p.key.includes(":"));
  const best = useful.sort((a, b) => b.prob - a.prob)[0];
  return best ? { pick: best, kind: "tendencia" } : null;
}

const KIND_TITLE: Record<PickKind, string> = { valor: "Posible valor", precio: "Mejor precio entre casas", tendencia: "Tendencia del modelo" };

/** De dónde sale el 1X2: estadística sola, mercado sin margen y la combinación final. */
function BlendTable({ p, homeName, awayName }: { p: Prediction; homeName: string; awayName: string }) {
  const b = p.blend!;
  const rows = [
    { label: "Estadística", v: b.model, hint: "resultados de la temporada" },
    { label: "Mercado", v: b.market, hint: `${b.source}, sin margen` },
    { label: "Pronóstico", v: { home: p.home, draw: p.draw, away: p.away }, hint: `${Math.round(b.weight * 100)}% mercado · ${Math.round((1 - b.weight) * 100)}% estadística`, strong: true },
  ];
  return (
    <table className="w-full text-sm">
      <thead className="text-[11px] text-faint uppercase">
        <tr>
          <th className="py-1 text-left font-medium">Fuente</th>
          <th className="max-w-20 truncate px-1 py-1 text-right font-medium">{homeName}</th>
          <th className="px-1 py-1 text-right font-medium">Empate</th>
          <th className="max-w-20 truncate py-1 pl-1 text-right font-medium">{awayName}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line/40">
        {rows.map((r) => (
          <tr key={r.label} className={cx(r.strong && "font-semibold")}>
            <td className="py-1.5">
              {r.label} <span className="block text-[11px] font-normal text-faint">{r.hint}</span>
            </td>
            <td className="px-1 py-1.5 text-right tabular-nums text-home">{pct(r.v.home)}</td>
            <td className="px-1 py-1.5 text-right tabular-nums text-muted">{pct(r.v.draw)}</td>
            <td className="py-1.5 pl-1 text-right tabular-nums text-away">{pct(r.v.away)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function PickChip({ pick, kind }: { pick: Pick; kind: PickKind }) {
  const hot = kind !== "tendencia";
  return (
    <div className={cx("rounded-xl border px-3 py-2", hot ? "border-value/50 bg-value/10" : "border-line bg-surface-2")}>
      <p className={cx("text-[10px] font-semibold tracking-wide uppercase", hot ? "text-value" : "text-muted")}>{KIND_TITLE[kind]}</p>
      <p className="text-sm font-semibold">
        {pick.market}: {pick.label}
      </p>
      <p className="text-xs text-muted">
        Pronóstico {pct(pick.prob)} · cuota justa {num(pick.fairOdd, 2)}
        {pick.odd ? ` · mercado ${num(pick.odd, 2)}${pick.bookmaker ? ` (${pick.bookmaker})` : ""}` : ""}
        {kind === "valor" && pick.edge !== undefined ? ` · ventaja ${pct(pick.edge, 1)}` : ""}
        {kind === "precio" && pick.priceEdge !== undefined ? ` · ${pct(pick.priceEdge, 1)} sobre el consenso de ${pick.books} casas` : ""}
        {hot && pick.stake ? ` · stake ¼ Kelly ${pct(pick.stake, 1)} de la banca` : ""}
      </p>
    </div>
  );
}

/** Cuotas justas del modelo para hándicap asiático (incluye líneas con devolución y de cuarto). */
function HandicapCard({ p, homeName, awayName }: { p: Prediction; homeName: string; awayName: string }) {
  const lines = [-1.5, -1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 1];
  const fair = (k: SelectionKey) => 1 / Math.max(modelProbability(p, k), 0.001);
  const fmt = (l: number) => (l > 0 ? `+${l}` : String(l));
  return (
    <Card>
      <CardHeader title="Hándicap asiático · cuota justa" hint="Lo que debería pagar cada línea según el pronóstico. Si tu casa paga más, hay valor." />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-[11px] text-faint uppercase">
            <tr>
              <th className="px-4 py-2 text-left font-medium">Línea</th>
              <th className="max-w-24 truncate px-2 py-2 text-right font-medium">{homeName}</th>
              <th className="max-w-24 truncate px-4 py-2 text-right font-medium">{awayName}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/40">
            {lines.map((l) => (
              <tr key={l}>
                <td className="px-4 py-1.5 text-muted tabular-nums">{fmt(l)} / {fmt(-l)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{num(fair(`ah:${l}:home`), 2)}</td>
                <td className="px-4 py-1.5 text-right tabular-nums">{num(fair(`ah:${-l}:away`), 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function PredictionPanel({
  p,
  homeName,
  awayName,
  picks,
  notes,
  keys = [],
}: {
  p: Prediction;
  homeName: string;
  awayName: string;
  picks: Pick[];
  notes: string[];
  keys?: string[];
}) {
  const teamGoals = (side: "home" | "away", n: number) => p.scores.reduce((s, x) => s + (x[side] >= n ? x.p : 0), 0);
  const markets: { label: string; v: number }[] = [
    { label: "Más de 1.5 goles", v: p.over["1.5"] },
    { label: "Más de 2.5 goles", v: p.over["2.5"] },
    { label: "Más de 3.5 goles", v: p.over["3.5"] },
    { label: "Ambos marcan", v: p.btts },
    { label: `${homeName} marca 2 o más`, v: teamGoals("home", 2) },
    { label: `${awayName} marca 2 o más`, v: teamGoals("away", 2) },
    { label: `${homeName} no recibe gol`, v: p.homeCleanSheet },
    { label: `${awayName} no recibe gol`, v: p.awayCleanSheet },
  ];
  const head = headlinePick(picks);
  const values = picks.filter((pk) => isValue(pk) || isPriceValue(pk));
  const withModel = picks.some((pk) => pk.modelProb !== undefined) && !!p.blend;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title={p.live ? "Probabilidades con el marcador actual" : "Probabilidad de resultado"} right={<ConfidenceBadge p={p} />} />
        <div className="space-y-4 p-4">
          <ProbBar home={p.home} draw={p.draw} away={p.away} homeName={homeName} awayName={awayName} />
          {p.blend && <BlendTable p={p} homeName={homeName} awayName={awayName} />}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-surface-2 px-3 py-2.5">
              <p className="text-[11px] text-muted uppercase">{p.live ? "Goles finales proyectados" : "Goles esperados"}</p>
              <p className="font-display text-2xl font-bold">
                <span className="text-home">{num(p.lambdaHome, 2)}</span> <span className="text-faint">–</span> <span className="text-away">{num(p.lambdaAway, 2)}</span>
              </p>
            </div>
            <div className="rounded-xl bg-surface-2 px-3 py-2.5">
              <p className="text-[11px] text-muted uppercase">Marcador más probable</p>
              <p className="font-display text-2xl font-bold">
                {p.topScores[0].home}-{p.topScores[0].away} <span className="text-sm font-medium text-muted">{pct(p.topScores[0].p)}</span>
              </p>
            </div>
          </div>
          {head && <PickChip pick={head.pick} kind={head.kind} />}
        </div>
      </Card>

      {keys.length > 0 && (
        <Card>
          <CardHeader title="Claves del pronóstico" hint="Datos de la temporada actual que mueven las probabilidades." />
          <ul className="space-y-2 p-4 text-sm">
            {keys.map((k) => (
              <li key={k} className="flex gap-2">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />
                <span>{k}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="Mercados de goles" />
          <div className="space-y-3 p-4">
            {markets.map((m) => (
              <div key={m.label}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-muted">{m.label}</span>
                  <span className="font-semibold tabular-nums">{pct(m.v)}</span>
                </div>
                <Meter value={m.v} label={m.label} />
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader title="Marcadores exactos" hint="Los 6 más probables" />
          <div className="grid grid-cols-3 gap-2 p-4">
            {p.topScores.map((s) => (
              <div key={`${s.home}-${s.away}`} className="rounded-xl bg-surface-2 py-2 text-center">
                <p className="font-display text-xl font-bold">{s.home}-{s.away}</p>
                <p className="text-xs text-muted">{pct(s.p, 1)}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Modelo vs. casas de apuestas"
          hint={
            p.blend
              ? "Ventaja = pronóstico (60% mercado + 40% estadística) × cuota − 1. «Solo modelo» = la estadística sin el mercado: si solo ella ve valor, suele ser algo que los resultados no muestran. «Precio» = la mejor casa frente al consenso sin margen."
              : "Ventaja = probabilidad del modelo × cuota − 1. Positiva = la cuota paga más de lo que el modelo cree justo."
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] text-faint uppercase">
              <tr>
                <th className="px-4 py-2 font-medium">Selección</th>
                <th className="px-2 py-2 text-right font-medium">Pronóst.</th>
                {withModel && <th className="hidden px-2 py-2 text-right font-medium md:table-cell">Solo modelo</th>}
                <th className="hidden px-2 py-2 text-right font-medium sm:table-cell">Cuota justa</th>
                <th className="px-2 py-2 text-right font-medium">Mejor cuota</th>
                <th className="px-2 py-2 text-right font-medium">Ventaja</th>
                <th className="hidden px-4 py-2 text-right font-medium sm:table-cell">Precio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/50">
              {picks.map((pk) => (
                <tr key={pk.key} className={cx((isValue(pk) || isPriceValue(pk)) && "bg-value/5")}>
                  <td className="px-4 py-2">
                    <span className="text-muted">{pk.market}:</span> <span className="font-medium">{pk.label}</span>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{pct(pk.prob)}</td>
                  {withModel && (
                    <td className="hidden px-2 py-2 text-right text-muted tabular-nums md:table-cell" title="Ventaja del modelo estadístico solo">
                      {pk.modelProb !== undefined ? pct(pk.modelProb) : "–"}
                      {pk.modelEdge !== undefined && <span className={cx("block text-[10px]", pk.modelEdge > 0 ? "text-value" : "text-faint")}>{pk.modelEdge > 0 ? "+" : ""}{pct(pk.modelEdge, 1)}</span>}
                    </td>
                  )}
                  <td className="hidden px-2 py-2 text-right tabular-nums sm:table-cell">{num(pk.fairOdd, 2)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {pk.odd ? (
                      <span title={pk.bookmaker}>{num(pk.odd, 2)}</span>
                    ) : (
                      <span className="text-faint">–</span>
                    )}
                  </td>
                  <td className={cx("px-2 py-2 text-right font-semibold tabular-nums", pk.edge === undefined ? "text-faint" : pk.edge > 0 ? (isValue(pk) ? "text-value" : "text-text") : "text-loss")}>
                    {pk.edge === undefined ? "–" : `${pk.edge > 0 ? "+" : ""}${pct(pk.edge, 1)}`}
                    {isValue(pk) && pk.stake ? <span className="block text-[10px] font-normal text-muted">stake {pct(pk.stake, 1)}</span> : null}
                  </td>
                  <td className={cx("hidden px-4 py-2 text-right tabular-nums sm:table-cell", isPriceValue(pk) ? "font-semibold text-value" : "text-faint")} title={pk.books ? `${pk.books} casas` : undefined}>
                    {pk.priceEdge === undefined ? "–" : `${pk.priceEdge > 0 ? "+" : ""}${pct(pk.priceEdge, 1)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!values.length && (
          <p className="border-t border-line/50 px-4 py-3 text-xs text-muted">
            {picks.some((pk) => pk.distrust)
              ? "El modelo y el mercado difieren demasiado en este partido: no se marcan apuestas de valor (al modelo probablemente le falta información)."
              : "El modelo no encuentra cuotas con ventaja clara en este partido."}
          </p>
        )}
        <p className="border-t border-line/50 px-4 py-3 text-[11px] text-faint">
          Stake = ¼ de Kelly (tope 5% de la banca). Las señales se guardan y se miden contra el resultado y la cuota de cierre en la pestaña Rendimiento.
        </p>
      </Card>

      {!p.live && <HandicapCard p={p} homeName={homeName} awayName={awayName} />}

      {notes.length > 0 && (
        <ul className="space-y-1 text-xs text-faint">
          {notes.map((n) => (
            <li key={n}>• {n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
